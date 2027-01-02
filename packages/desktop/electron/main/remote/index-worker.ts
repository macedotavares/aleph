// The thread that makes the indexes of other people's nodes
// (`index-builds.ts`), one at a time as they are asked for. It reads no file
// and no network: what it is given was read and checked by the main process.

// The app's clock, set before any module below reads the time (../clock-start.ts).
import '../clock-start.js'
import { parentPort } from 'node:worker_threads'
import { present } from '@aleph/shared'
import type { IndexReply, IndexRequest } from './index-builds.js'
import { buildIndex } from './node-index.js'

const port = present(parentPort)

async function answer({ id, copy }: IndexRequest): Promise<void> {
  let reply: IndexReply
  try {
    const built = await buildIndex(copy)
    // Bytes of their own, which cross without a copy.
    const image = new Uint8Array(built.image)
    port.postMessage({ id, built: { ...built, image } } satisfies IndexReply, [image.buffer])
    return
  } catch (err) {
    // why: the error's name goes back in the reply, and the main process throws it there.
    reply = { id, error: err instanceof Error ? err.name : 'unknown' }
  }
  port.postMessage(reply)
}

let last = Promise.resolve()
port.on('message', (request: IndexRequest) => {
  last = last.then(() => answer(request))
})
