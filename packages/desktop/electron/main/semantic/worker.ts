// The semantic index's worker (docs/plans/s2-semantic-index.md): an Electron
// utility process, one per open workspace. It reads the workspace's index
// read-only, keeps every block's vector in `vectors.db`, runs a pass over
// what the main process says changed (EA9,
// docs/plans/ea9-semantic-index-by-change.md), a whole pass only when it
// has nothing to go on, and answers searches over what it holds.

import { execFile } from 'node:child_process'
import Database from 'better-sqlite3'
import { APP_MODEL, createOnnxEmbedder, type Embedder } from '@aleph/embeddings'
import type { SemanticHit, SemanticStatus } from '@aleph/shared'
import type { Ctx } from '../services/context.js'
import { DOCUMENTS_VERSION } from '../services/semantic-documents.js'
import { runChanges, runWhole, wholeOwed } from './indexer.js'
import { rankOf, scorePairs } from './related-vector.js'
import { VectorIndex, nearest, openVectorStore, type WholePass } from './vector-store.js'
import type { WorkerRequest, WorkerReply } from './worker-protocol.js'

/** Past this long with nothing to embed or search, the model is let go. */
const IDLE_MS = 10 * 60 * 1000
/** A pasted wall of text in one row reads its first 2,048 tokens. */
const MAX_TOKENS = 2048
/**
 * Tokens a batch embeds, padding included: as fast as 8,192 and half the
 * memory, and a query waits behind one small batch (EA9, 2026-10-26).
 */
const BATCH_TOKENS = 1024

const port = process.parentPort
const reply = (message: WorkerReply) => port.postMessage(message)

let ctx: Ctx | null = null
let indexPath: string | null = null
/** Connections to an index a reload replaced, closed once the pass reading one ends. */
const retired: Array<Ctx['db']> = []
let store: ReturnType<typeof openVectorStore> | null = null
const index = new VectorIndex(APP_MODEL.dimensions)
let modelDir = ''
let threads = 1
let model: Promise<Embedder> | null = null
let idle: NodeJS.Timeout | null = null
let running = false
/** A pass was asked for while one ran. */
let again = false
/** The whole pass owed, and a count each ask for one from the first block bumps. */
let whole: WholePass | null = null
let wholeAsked = 0
/** How far a whole pass has got, of how many blocks. */
let progress: { done: number; total: number } | null = null
let error: string | null = null

/** The model, loaded on first need and let go after IDLE_MS of quiet. */
async function embedder(): Promise<Embedder> {
  if (idle !== null) clearTimeout(idle)
  idle = setTimeout(() => {
    const m = model
    model = null
    idle = null
    void m?.then((e) => e.dispose())
  }, IDLE_MS)
  model ??= createOnnxEmbedder(APP_MODEL, modelDir, { threads, maxTokens: MAX_TOKENS, batchTokens: BATCH_TOKENS })
  return model
}

/**
 * macOS's background band, where Spotlight indexes (your answer of
 * 2026-10-26): the worker works on the efficiency cores with its disk
 * throttled, and leaves it while the Mac is on power and has had no input
 * for two minutes (the main process says when), or while a search waits on
 * it.
 */
const band = (() => {
  let lifted = false
  let searches = 0
  let applied: boolean | null = null
  let queue = Promise.resolve()
  const apply = () => {
    const inside = !lifted && searches === 0
    if (inside === applied || process.platform !== 'darwin') return
    applied = inside
    queue = queue.then(
      () =>
        new Promise<void>((resolve) => {
          execFile('/usr/sbin/taskpolicy', [inside ? '-b' : '-B', '-p', String(process.pid)], (err) => {
            if (err !== null) console.error('[semantic] the background band could not be set:', err.message)
            resolve()
          })
        }),
    )
  }
  return {
    enter: apply,
    lift(next: boolean) {
      lifted = next
      apply()
    },
    async serving<T>(work: () => Promise<T>): Promise<T> {
      searches++
      apply()
      try {
        return await work()
      } finally {
        searches--
        apply()
      }
    },
  }
})()

/** Owe a whole pass from the first block: the index was built again. */
function owe(pass: WholePass): void {
  whole = pass
  wholeAsked++
  store?.setWhole(pass)
}

/**
 * One pass at a time; a sync while one runs asks for another after it. A
 * whole pass owed goes first, and takes what was sent before it began, which
 * the index it reads holds; then what is kept, by change.
 */
async function pass(): Promise<void> {
  if (ctx === null || store === null) return
  if (running) {
    again = true
    return
  }
  running = true
  const kept = store
  try {
    const embed = async (texts: string[]) => (await embedder()).embed(texts, 'document')
    if (whole !== null) {
      const asked = wholeAsked
      const { kind } = whole
      const { upTo } = kept.pending()
      reply({ type: 'whole', running: true })
      try {
        await runWhole(ctx, kept, index, embed, {
          from: whole.from,
          onSlice: (to, done, total) => {
            // Asked again from the first block meanwhile: that pass follows.
            if (asked !== wholeAsked) return
            whole = { kind, from: to }
            kept.setWhole(whole)
            progress = { done, total }
          },
        })
      } finally {
        reply({ type: 'whole', running: false })
      }
      if (asked === wholeAsked) {
        whole = null
        progress = null
        kept.setWhole(null)
        kept.donePending(upTo)
      } else {
        again = true
      }
    }
    const { upTo, changes } = kept.pending()
    if (upTo > 0) {
      await runChanges(ctx, kept, index, embed, changes)
      kept.donePending(upTo)
    }
    error = null
  } catch (err) {
    error = err instanceof Error ? err.message : String(err)
    console.error('[semantic] a pass failed:', err)
  } finally {
    running = false
    for (const db of retired.splice(0)) db.close()
    if (again) {
      again = false
      void pass()
    }
  }
}

function status(): SemanticStatus {
  return progress === null
    ? { model: APP_MODEL.id, indexed: index.size, total: index.size, indexing: running || whole !== null, error }
    : { model: APP_MODEL.id, indexed: progress.done, total: progress.total, indexing: true, error }
}

async function search(query: string, limit: number, within?: string[]): Promise<SemanticHit[]> {
  if (store === null || index.size === 0 || query.trim() === '') return []
  const kept = store
  const [vector] = await band.serving(async () => (await embedder()).embed([query], 'query'))
  return nearest(index, kept, vector!, limit, within === undefined ? undefined : new Set(within))
}

/** The blocks nearest a page by its rank vector; none while it has no vector of its own. */
function related(blockId: string, levels: string[][], decay: number, limit: number): SemanticHit[] {
  const rank = rankOf((id) => index.get(id), { blockId, levels }, decay)
  return rank === undefined || store === null ? [] : nearest(index, store, rank, limit)
}

port.on('message', (event) => {
  const message = event.data as WorkerRequest
  switch (message.type) {
    case 'start': {
      modelDir = message.modelDir
      threads = message.threads
      indexPath = message.indexPath
      band.enter()
      const db = new Database(message.indexPath, { readonly: true, fileMustExist: true })
      ctx = { db, requestOrgSync: () => {} }
      const opened = openVectorStore(message.vectorsPath, APP_MODEL)
      store = opened
      whole = wholeOwed({
        fresh: opened.fresh,
        left: opened.whole(),
        documentsChanged: opened.documents() !== DOCUMENTS_VERSION,
        rebuilt: message.rebuilt,
        crashed: opened.crashed(),
      })
      opened.setWhole(whole)
      opened.setDocuments(DOCUMENTS_VERSION)
      opened.begin()
      opened.loadInto(index)
      void pass()
      return
    }
    case 'sync':
      // Kept before anything is read, so a quit or a crash loses none of it.
      store?.addPending(message.changes)
      void pass()
      return
    case 'band':
      band.lift(message.lifted)
      return
    case 'reopen':
      // The old file was replaced by a rebuild: this connection still reads
      // it. A pass running on it finishes there, and the next reads the new.
      if (ctx !== null && indexPath !== null) {
        retired.push(ctx.db)
        ctx = { db: new Database(indexPath, { readonly: true, fileMustExist: true }), requestOrgSync: () => {} }
        if (!running) for (const db of retired.splice(0)) db.close()
      }
      // Built whole from the file: what changed is unnamed until EA11 reloads by heading.
      owe({ kind: whole?.kind ?? 'check', from: 0 })
      void pass()
      return
    case 'search':
      search(message.query, message.limit, message.within).then(
        (hits) => reply({ type: 'search', id: message.id, hits }),
        (err: unknown) => reply({ type: 'error', id: message.id, message: String(err) }),
      )
      return
    case 'related':
      try {
        reply({ type: 'search', id: message.id, hits: related(message.blockId, message.levels, message.decay, message.limit) })
      } catch (err) {
        reply({ type: 'error', id: message.id, message: String(err) })
      }
      return
    case 'similarity':
      try {
        reply({ type: 'similarity', id: message.id, scores: scorePairs((id) => index.get(id), message.rows, message.cols, message.decay) })
      } catch (err) {
        reply({ type: 'error', id: message.id, message: String(err) })
      }
      return
    case 'status':
      reply({ type: 'status', id: message.id, status: status() })
      return
    case 'stop':
      // What changed is kept for the next launch; the stop says this one ended as it should.
      store?.stop()
      store?.close()
      ctx?.db.close()
      process.exit(0)
  }
})
