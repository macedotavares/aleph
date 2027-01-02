// Where the index of another person's node is made (`node-index.ts`): on a
// thread of its own (`index-worker.ts`), since the load runs whole and a node
// of 5,000 rows would hold the app for a third of a second, again with every
// newer copy. The thread starts with the first node looked at. It is given the
// checked blocks and hands back the index as its bytes, which open in a few
// milliseconds.
//
// A thread that dies is started again a few times a session. Past that, and in
// the tests, the index is made on the main process.

import { restartingThread } from '../threads.js'
import { buildIndex, type IndexBuilt, type NodeCopy } from './node-index.js'

export interface IndexBuilds {
  build(copy: NodeCopy): Promise<IndexBuilt>
  stop(): void
}

/** What the thread is asked, and its answer: the index, or the name of the error that stopped it, whose message could hold the author's text. */
export interface IndexRequest {
  id: number
  copy: NodeCopy
}
export type IndexReply = { id: number } & ({ built: IndexBuilt } | { error: string })

/** The indexes made on the process that asks. */
export const indexesHere: IndexBuilds = { build: buildIndex, stop: () => {} }

export function startIndexThread(workerPath: string): IndexBuilds {
  const thread = restartingThread<IndexRequest, IndexReply>({ name: 'remote index', workerPath, workerData: {} })
  let stopped = false
  return {
    async build({ reference, domain, blocks, unshown, ends }) {
      const copy = { reference, domain, blocks, unshown, ends }
      const reply = await thread.ask((id) => ({ id, copy }))
      if (reply === null) {
        if (stopped) throw new Error('The workspace closed.')
        return buildIndex(copy)
      }
      if ('error' in reply) throw new Error(reply.error)
      return reply.built
    },
    stop() {
      stopped = true
      thread.stop()
    },
  }
}
