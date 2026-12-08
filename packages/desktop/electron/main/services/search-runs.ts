// Whole runs of a search node's query, off the main process (EA8,
// docs/plans/ea8-search-kept-current.md, §5; your answer of 2026-10-26: a
// worker thread). The thread (`../search-worker.ts`) holds a read-only
// connection to the workspace's index, which is in WAL mode, and runs a
// query as the main process keeps it (`search-kept.ts`); the kept results
// then re-test what the writes changed while it ran. It also sorts a long
// list in its view's order whole, which the main process then keeps
// (EA10, `list-kept.ts`), and reads a node's holders whole in References'
// order (EA15b part 9, `holders-kept.ts`), and a page's Unlinked mentions
// (EA15b part 10, `unlinked-kept.ts`), and the Calendar's days by year
// (E110, `days-kept.ts`). A thread that dies starts again a few times a session; past
// that, a run answers null and the main process runs the query itself.

import { Worker } from 'node:worker_threads'
import type { BlockView, CalendarYear, FilterNode } from '@aleph/shared'
import { auditSend } from '../audit.js'
import type { OrderColumns } from './list-kept.js'
import type { HolderColumns } from './holders-kept.js'
import type { UnlinkedColumns } from './unlinked-kept.js'
import type { UnlinkedRule } from './unlinked-mentions.js'
import type { MeaningResolution, SearchMatch } from './search.js'

/**
 * What the main process asks of the thread. A run's `meaning` holds the
 * pools of its clauses by meaning, keyed by the clauses of `filter` itself:
 * sent in one message, they stay the same objects there.
 */
export type SearchRunsRequest =
  | { type: 'run'; id: number; filter: FilterNode; limit: number; meaning: MeaningResolution | null }
  /** A list's rows in its view's order: its parent's, the Library's orphans alone when `only` names them. */
  | { type: 'order'; id: number; parentId: string; view: BlockView; only: readonly string[] | null }
  /** A node's holders, as References lists them, read whole and sorted (EA15b part 9). */
  | { type: 'holders'; id: number; nodeId: string }
  /** A page's Unlinked mentions by its rule, read whole in their order (EA15b part 10). */
  | { type: 'unlinked'; id: number; pageId: string; rule: UnlinkedRule }
  /** The Calendar's days, read whole by year (E110). */
  | { type: 'days'; id: number }
  /** The index was built again, under the same path. */
  | { type: 'reopen' }

/** A run's answer: its matches in the query's order, or a sort's rows, or why there are none. */
export interface SearchRunReply {
  id: number
  matches?: SearchMatch[]
  order?: OrderColumns
  holders?: HolderColumns
  unlinked?: UnlinkedColumns
  days?: CalendarYear[]
  error?: string
}

export interface SearchRuns {
  /** `filter` run whole as the kept results hold it, its nodes already named; null when the thread can't. */
  run(filter: FilterNode, limit: number, meaning: MeaningResolution | null): Promise<SearchMatch[] | null>
  /** The list's rows sorted whole in `view`'s order; null when the thread can't. */
  order(parentId: string, view: BlockView, only: readonly string[] | null): Promise<OrderColumns | null>
  /** A node's holders read whole and sorted in References' order; null when the thread can't. */
  holders(nodeId: string): Promise<HolderColumns | null>
  /** A page's Unlinked mentions read whole by `rule`, in their order; null when the thread can't. */
  unlinked(pageId: string, rule: UnlinkedRule): Promise<UnlinkedColumns | null>
  /** The Calendar's days read whole, by year, in the Calendar's order; null when the thread can't. */
  days(): Promise<CalendarYear[] | null>
  /** The index was built again: the thread opens it again. */
  reopened(): void
  stop(): void
}

/** A thread that dies is started again this many times in a session, no more. */
const RESTARTS = 3

export function startSearchRuns(options: { workerPath: string; indexPath: string }): SearchRuns {
  let worker: Worker | null = null
  let stopped = false
  let restarts = 0
  let nextId = 1
  const waiting = new Map<number, (reply: SearchRunReply | null) => void>()

  function start(): Worker | null {
    if (worker !== null || stopped) return worker
    if (restarts > RESTARTS) return null
    const thread = new Worker(options.workerPath, { workerData: { indexPath: options.indexPath } })
    worker = thread
    thread.on('message', (reply: SearchRunReply) => {
      const answer = waiting.get(reply.id)
      if (answer === undefined) return
      waiting.delete(reply.id)
      answer(reply)
    })
    thread.on('error', (err) => {
      console.error('[search] the search thread failed:', err)
    })
    thread.once('exit', (code) => {
      if (worker === thread) worker = null
      for (const answer of waiting.values()) answer(null)
      waiting.clear()
      if (!stopped) {
        restarts++
        console.error(`[search] the search thread exited with ${code}`)
      }
    })
    return thread
  }

  /** `message` sent with the next id, its reply answered. */
  function ask(make: (id: number) => Exclude<SearchRunsRequest, { type: 'reopen' }>, channel: string): Promise<SearchRunReply | null> {
    const thread = start()
    if (thread === null) return Promise.resolve(null)
    const message = make(nextId++)
    auditSend(channel, message)
    return new Promise((resolve) => {
      waiting.set(message.id, (reply) => {
        if (reply?.error !== undefined) console.error(`[search] a ${message.type} failed in the search thread:`, reply.error)
        resolve(reply)
      })
      thread.postMessage(message)
    })
  }

  return {
    async run(filter, limit, meaning) {
      return (await ask((id) => ({ type: 'run', id, filter, limit, meaning }), 'search:run'))?.matches ?? null
    },
    async order(parentId, view, only) {
      return (await ask((id) => ({ type: 'order', id, parentId, view, only }), 'search:order'))?.order ?? null
    },
    async holders(nodeId) {
      return (await ask((id) => ({ type: 'holders', id, nodeId }), 'search:holders'))?.holders ?? null
    },
    async unlinked(pageId, rule) {
      return (await ask((id) => ({ type: 'unlinked', id, pageId, rule }), 'search:unlinked'))?.unlinked ?? null
    },
    async days() {
      return (await ask((id) => ({ type: 'days', id }), 'search:days'))?.days ?? null
    },
    reopened() {
      worker?.postMessage({ type: 'reopen' } satisfies SearchRunsRequest)
    },
    stop() {
      stopped = true
      const thread = worker
      worker = null
      for (const answer of waiting.values()) answer(null)
      waiting.clear()
      void thread?.terminate()
    },
  }
}
