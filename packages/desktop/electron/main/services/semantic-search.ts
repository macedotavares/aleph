// Search by meaning, from the main process's side
// (docs/plans/s2-semantic-index.md). One worker per open workspace keeps the
// vectors and runs the model; this starts it, gathers what each change set
// names for it and sends that once the saves settle (EA9,
// docs/plans/ea9-semantic-index-by-change.md), and asks it to search.

import { utilityProcess, type UtilityProcess } from 'electron'
import { auditSend } from '../audit.js'
import { availableParallelism, setPriority } from 'node:os'
import { APP_MODEL } from '@aleph/embeddings'
import type { SemanticHit, SemanticStatus } from '@aleph/shared'
import type { Ctx } from './context.js'
import type { ChangeSetBody } from '../change-sets.js'
import { GatheredChanges } from '../semantic/changes.js'
import type { RankInput } from '../semantic/related-vector.js'
import type { WorkerReply, WorkerRequest } from '../semantic/worker-protocol.js'

export interface SemanticIndex {
  /** The blocks nearest `query` in meaning; `within` keeps the search to those blocks. */
  search(query: string, limit: number, within?: readonly string[]): Promise<SemanticHit[]>
  /** The blocks nearest a page's rank vector (RB1): its own and its descendants', a level a list. */
  related(blockId: string, levels: string[][], decay: number, limit: number): Promise<SemanticHit[]>
  /**
   * Each row block's cosine with each column block by their rank vectors
   * (TQ2): `scores[r * cols.length + c]`, NaN where either has no vector.
   */
  similarity(rows: RankInput[], cols: RankInput[], decay: number): Promise<Float32Array>
  status(): Promise<SemanticStatus>
  /** A change set went out: what it names that a document reads waits for the next pass. */
  changed(body: ChangeSetBody): void
  /** A save: the next pass follows once the saves settle. */
  saved(): void
  /** The index file was built again (a reload, LR1): the worker reads the new one, and embeds what changed. */
  reopened(): void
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
/**
 * A pass follows the last save by this long, as the phone's snapshot does
 * (`org-sync/snapshot.ts`): a heading renamed over several saves embeds its
 * rows once (your answer, 2026-10-26).
 */
const PASS_QUIET_MS = 10_000
/** And no later than this after the first save it hasn't taken, while you keep writing. */
const PASS_MAX_WAIT_MS = 60_000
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
  const gathered = new GatheredChanges()
  /** The first save the worker hasn't heard of, and the last. */
  let firstSave: number | null = null
  let lastSave = 0
  let passTimer: NodeJS.Timeout | null = null

  const send = (message: WorkerRequest) => {
    auditSend(`semantic:${message.type}`, message)
    worker?.postMessage(message)
  }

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
    // What changed before it started.
    flush()
    return child
  }

  /** Send what was gathered, if the worker runs; otherwise it waits for the start. */
  function flush(): void {
    if (worker === null || gathered.empty) return
    send({ type: 'sync', changes: gathered.take() })
  }

  const delay = setTimeout(start, options.startDelayMs)

  function ask(
    message:
      | { type: 'search'; query: string; limit: number; within?: string[] }
      | { type: 'related'; blockId: string; levels: string[][]; decay: number; limit: number }
      | { type: 'similarity'; rows: RankInput[]; cols: RankInput[]; decay: number }
      | { type: 'status' },
  ): Promise<WorkerReply> {
    if (start() === null) return Promise.reject(new Error(failure ?? 'The semantic index is not running'))
    const id = nextId++
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject })
      send({ ...message, id })
    })
  }

  return {
    async search(query, limit, within) {
      const reply = await ask(within === undefined ? { type: 'search', query, limit } : { type: 'search', query, limit, within: [...within] })
      if (reply.type === 'error') throw new Error(reply.message)
      return reply.type === 'search' ? reply.hits : []
    },
    async related(blockId, levels, decay, limit) {
      const reply = await ask({ type: 'related', blockId, levels, decay, limit })
      if (reply.type === 'error') throw new Error(reply.message)
      return reply.type === 'search' ? reply.hits : []
    },
    async similarity(rows, cols, decay) {
      const reply = await ask({ type: 'similarity', rows, cols, decay })
      if (reply.type === 'error') throw new Error(reply.message)
      return reply.type === 'similarity' ? reply.scores : new Float32Array(rows.length * cols.length).fill(Number.NaN)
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
    changed(body) {
      gathered.add(body)
    },
    saved() {
      const now = Date.now()
      firstSave ??= now
      lastSave = now
      if (passTimer !== null) clearTimeout(passTimer)
      const at = Math.min(lastSave + PASS_QUIET_MS, firstSave + PASS_MAX_WAIT_MS)
      passTimer = setTimeout(() => {
        passTimer = null
        firstSave = null
        flush()
      }, Math.max(0, at - now))
    },
    reopened() {
      if (worker !== null) send({ type: 'reopen' })
    },
    stop() {
      stopped = true
      clearTimeout(delay)
      if (passTimer !== null) clearTimeout(passTimer)
      // The worker keeps what changed for the next launch's pass.
      flush()
      send({ type: 'stop' })
      worker = null
    },
  }
}

/** How far the index has got; `model` is null when there is no index (no model). */
export async function semanticStatus(ctx: Ctx): Promise<SemanticStatus> {
  return ctx.semantic === undefined ? { ...idle(), model: null } : ctx.semantic.status()
}
