// The semantic index's worker (docs/plans/s2-semantic-index.md): an Electron
// utility process, one per open workspace. It reads the workspace's index
// read-only, keeps every block's vector in `vectors.db`, runs a pass over
// what the main process says changed (EA9,
// docs/plans/ea9-semantic-index-by-change.md), and answers searches over
// what it holds.

import Database from 'better-sqlite3'
import { APP_MODEL, createOnnxEmbedder, type Embedder } from '@aleph/embeddings'
import type { SemanticHit, SemanticStatus } from '@aleph/shared'
import type { Ctx } from '../services/context.js'
import { runChanges, runPass } from './indexer.js'
import { rankOf, scorePairs } from './related-vector.js'
import { VectorIndex, nearest, openVectorStore } from './vector-store.js'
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
let total = 0
let running = false
/** A pass was asked for while one ran. */
let again = false
/** A whole pass is owed: at the start, and once the index was built again. */
let whole = true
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
  try {
    const embed = async (texts: string[]) => (await embedder()).embed(texts, 'document')
    if (whole) {
      whole = false
      const { upTo } = store.pending()
      const result = await runPass(ctx, store, index, embed, (_indexed, all) => { total = all })
      total = result.total
      store.donePending(upTo)
    }
    const { upTo, changes } = store.pending()
    if (upTo > 0) {
      await runChanges(ctx, store, index, embed, changes)
      store.donePending(upTo)
      total = index.size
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
  return { model: APP_MODEL.id, indexed: index.size, total, indexing: running, error }
}

async function search(query: string, limit: number, within?: string[]): Promise<SemanticHit[]> {
  if (store === null || index.size === 0 || query.trim() === '') return []
  const [vector] = await (await embedder()).embed([query], 'query')
  return nearest(index, store, vector!, limit, within === undefined ? undefined : new Set(within))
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
      const db = new Database(message.indexPath, { readonly: true, fileMustExist: true })
      ctx = { db, requestOrgSync: () => {} }
      store = openVectorStore(message.vectorsPath, APP_MODEL)
      store.loadInto(index)
      void pass()
      return
    }
    case 'sync':
      // Kept before anything is read, so a quit or a crash loses none of it.
      store?.addPending(message.changes)
      void pass()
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
      whole = true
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
      store?.close()
      ctx?.db.close()
      process.exit(0)
  }
})
