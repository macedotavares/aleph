// The thread that runs a search node's query whole, off the main process
// (EA8, docs/plans/ea8-search-kept-current.md, §5): `services/search-runs.ts`
// starts it, one per open workspace. It reads the workspace's index through
// a read-only connection of its own, and answers each run with the blocks
// the query matches by their own rows, in its order, as the main process
// keeps them (`services/search-kept.ts`).

import { parentPort, workerData } from 'node:worker_threads'
import Database from 'better-sqlite3'
import type { FilterNode } from '@aleph/shared'
import { compileQuery, matchBlocks } from './services/search.js'
import type { SearchRunReply, SearchRunsRequest } from './services/search-runs.js'

const { indexPath } = workerData as { indexPath: string }
const open = () => new Database(indexPath, { readonly: true, fileMustExist: true })
let db = open()
const port = parentPort!

port.on('message', (message: SearchRunsRequest) => {
  switch (message.type) {
    case 'run':
      void run(message.id, message.filter, message.limit)
      break
    case 'reopen':
      db.close()
      db = open()
      break
  }
})

async function run(id: number, filter: FilterNode, limit: number): Promise<void> {
  const reply = (answer: SearchRunReply) => port.postMessage(answer)
  try {
    const ctx = { db, requestOrgSync: () => {} }
    const compiled = await compileQuery(ctx, filter)
    reply({ id, matches: compiled === null ? [] : matchBlocks(ctx, compiled, new Set(), limit, { ownRows: true }) })
  } catch (err) {
    reply({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
