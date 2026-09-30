// Search by meaning, from the main process's side
// (docs/plans/s2-semantic-index.md). One worker per open workspace keeps the
// vectors and runs the model; this starts it, tells it after each save, and
// asks it to search.

import { utilityProcess, type UtilityProcess } from 'electron'
import { availableParallelism, setPriority } from 'node:os'
import { APP_MODEL } from '@aleph/embeddings'
import type { BlockWithPlacement, SemanticHit, SemanticStatus } from '@aleph/shared'
import type { Ctx } from './context.js'
import { searchRowsFor } from './blocks.js'
import type { WorkerReply, WorkerRequest } from '../semantic/worker-protocol.js'

export interface SemanticIndex {
  search(query: string, limit: number): Promise<SemanticHit[]>
  status(): Promise<SemanticStatus>
  /** The index changed (a save); the worker embeds what did. */
  changed(): void
  stop(): void
}

export interface SemanticIndexOptions {
  workerPath: string
  indexPath: string
  vectorsPath: string
  modelDir: string
  /** The launch goes first: the worker starts this long after the open. */
  startDelayMs: number
}

/** A worker that dies is started again this many times in a session, no more. */
const RESTARTS = 3
/** Low priority (a nice value), so the first index shares the machine. */
const NICE = 10

const idle = (error: string | null = null): SemanticStatus =>
  ({ model: APP_MODEL.id, indexed: 0, total: 0, indexing: false, error })

export function startSemanticIndex(options: SemanticIndexOptions): SemanticIndex {
  let worker: UtilityProcess | null = null
  let stopped = false
  let restarts = 0
  let failure: string | null = null
  let nextId = 1
  const waiting = new Map<number, { resolve: (reply: WorkerReply) => void; reject: (err: Error) => void }>()

  const send = (message: WorkerRequest) => worker?.postMessage(message)

  function start(): UtilityProcess | null {
    if (worker !== null || stopped) return worker
    if (restarts > RESTARTS) return null
    const child = utilityProcess.fork(options.workerPath, [], { serviceName: 'Aleph semantic index' })
    worker = child
    child.once('spawn', () => {
      try {
        if (child.pid !== undefined) setPriority(child.pid, NICE)
      } catch {
        // A priority is a courtesy; the index works without it.
      }
    })
    child.on('message', (reply: WorkerReply) => {
      const w = waiting.get(reply.id)
      if (w === undefined) return
      waiting.delete(reply.id)
      w.resolve(reply)
    })
    child.once('exit', (code) => {
      if (worker === child) worker = null
      for (const w of waiting.values()) w.reject(new Error('The semantic index stopped'))
      waiting.clear()
      if (!stopped) {
        restarts++
        failure = `The semantic index stopped (exit ${code})`
        console.error(`[semantic] the worker exited with ${code}`)
      }
    })
    send({
      type: 'start',
      indexPath: options.indexPath,
      vectorsPath: options.vectorsPath,
      modelDir: options.modelDir,
      threads: Math.max(1, Math.floor(availableParallelism() / 2)),
    })
    return child
  }

  const delay = setTimeout(start, options.startDelayMs)

  function ask(message: { type: 'search'; query: string; limit: number } | { type: 'status' }): Promise<WorkerReply> {
    if (start() === null) return Promise.reject(new Error(failure ?? 'The semantic index is not running'))
    const id = nextId++
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject })
      send({ ...message, id })
    })
  }

  return {
    async search(query, limit) {
      const reply = await ask({ type: 'search', query, limit })
      if (reply.type === 'error') throw new Error(reply.message)
      return reply.type === 'search' ? reply.hits : []
    },
    async status() {
      // Not started yet (the launch goes first): nothing to report, and no
      // reason to start it early for a status.
      if (worker === null && !stopped && restarts === 0) return idle()
      try {
        const reply = await ask({ type: 'status' })
        return reply.type === 'status' ? reply.status : idle(failure)
      } catch (err) {
        return idle(err instanceof Error ? err.message : String(err))
      }
    },
    changed() {
      if (worker !== null) send({ type: 'sync' })
    },
    stop() {
      stopped = true
      clearTimeout(delay)
      send({ type: 'stop' })
      worker = null
    },
  }
}

/**
 * How far below the best score a By meaning result may fall. granite-97m's
 * scores sit close (top scores 0.80 to 0.93 on S1's queries), and a right
 * answer in the top 10 scored within 0.044 of the top (0.032 at the 90th
 * percentile), so a cosine threshold says little and a margin says enough.
 */
const MEANING_MARGIN = 0.05

/**
 * The blocks closest in meaning to `query`, among those indexed so far,
 * closest first, drawn as search rows: Cmd+F's By meaning group
 * (docs/plans/s3-search-box.md). `exclude` is what Matches already lists; a
 * block trashed since the last pass is left out.
 */
export async function semanticSearch(
  ctx: Ctx,
  query: string,
  limit: number,
  exclude: readonly string[] = [],
): Promise<BlockWithPlacement[]> {
  if (ctx.semantic === undefined) return []
  const skip = new Set(exclude)
  // Over-asked: some are listed already, and clones fold into their node.
  const hits: SemanticHit[] = await ctx.semantic.search(query, 2 * limit + skip.size)
  // Close enough to the best, over every block, Matches' included: a result
  // far below it is noise, however many slots are left.
  const floor = (hits[0]?.score ?? 0) - MEANING_MARGIN
  const close = hits.filter((h) => h.score >= floor)
  const rows = searchRowsFor(ctx, close.map((h) => h.blockId).filter((id) => !skip.has(id)))
  return rows.filter((r) => !skip.has(r.block.id)).slice(0, limit)
}

/** How far the index has got; `model` is null when there is no index (no model). */
export async function semanticStatus(ctx: Ctx): Promise<SemanticStatus> {
  return ctx.semantic === undefined ? { ...idle(), model: null } : ctx.semantic.status()
}
