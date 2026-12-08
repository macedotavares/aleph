// The main process's side of the save thread (`save-bytes-worker.ts`, EA15b
// part 2d, docs/plans/ea15-the-budgets.md, decision 9): started at the first
// save that flies, stopped with the session. A save whose thread fails, or
// can't start, makes its bytes on the main process as before (`SaveFlight`).

import { Worker } from 'node:worker_threads'
import type { BytesAnswer, BytesRequest } from './save-bytes-worker.js'
import type { WrittenParts } from './parts-file.js'
import type { TextParts } from './org-sync/text-parts.js'

/** A text's bytes as the thread made them: git's header then the file's bytes, its blob id, and the file's size. */
export interface MadeBytes {
  framed: Buffer
  blob: string
  size: number
}

export interface SaveBytes {
  /** Each text's bytes and blob id, by its file's path. Rejects when the thread fails, exits or can't start. */
  encode(texts: ReadonlyArray<readonly [path: string, text: string]>): Promise<Map<string, MadeBytes>>
  /** The index at `indexPath`'s WAL checkpointed on the thread (EA15b part 16): its frames, and those copied. Rejects as `encode` does. */
  checkpoint(indexPath: string): Promise<{ log: number; copied: number }>
  /**
   * `text` written from its parts to `file` and `copy` on the thread (E107):
   * a chunk a message, each sent once the one before is written, so neither
   * side holds more than a chunk. Its blob id and size; null once `going`
   * says to stop, its files removed. Rejects as `encode` does.
   */
  writeParts(text: TextParts, file: string, copy: string, going: () => boolean): Promise<WrittenParts | null>
  stop(): void
}

export function startSaveBytes(workerPath: string): SaveBytes {
  let worker: Worker | null = null
  let next = 0
  const waiting = new Map<number, { resolve: (answer: BytesAnswer) => void; reject: (err: Error) => void }>()
  const fail = (of: Worker, err: Error) => {
    // A thread stopped or replaced since: its answers were settled then.
    if (worker !== of) return
    worker = null
    for (const wait of waiting.values()) wait.reject(err)
    waiting.clear()
  }
  const start = (): Worker => {
    if (worker !== null) return worker
    const made = new Worker(workerPath)
    made.on('message', (answer: BytesAnswer) => {
      const wait = waiting.get(answer.id)
      if (wait === undefined) return
      waiting.delete(answer.id)
      if ('error' in answer) wait.reject(new Error(answer.error))
      else wait.resolve(answer)
    })
    made.on('error', err => { fail(made, err) })
    made.on('exit', code => { fail(made, new Error(`the save thread exited (${code})`)) })
    made.unref()
    worker = made
    return made
  }
  /** `make(id)` sent, its answer resolved; a thread that can't start throws in the promise, which rejects. */
  const ask = (make: (id: number) => BytesRequest): Promise<BytesAnswer> =>
    new Promise((resolve, reject) => {
      const id = next++
      const to = start()
      waiting.set(id, { resolve, reject })
      to.postMessage(make(id))
    })
  return {
    encode: async texts => {
      const answer = await ask(id => ({ id, texts: texts.map(([path, text]) => [path, text]) }))
      if (!('made' in answer)) throw new Error('the save thread answered no bytes')
      return new Map(answer.made.map(([path, blob, framed, size]) => [path, { framed: Buffer.from(framed), blob, size }]))
    },
    checkpoint: async indexPath => {
      const answer = await ask(id => ({ id, checkpoint: indexPath }))
      if (!('checkpointed' in answer)) throw new Error('the save thread answered no checkpoint')
      return answer.checkpointed
    },
    writeParts: async (text, file, copy, going) => {
      const chunks = text.chunks()
      let chunk = chunks.next()
      for (;;) {
        if (!going()) {
          await ask(id => ({ id, dropParts: file }))
          return null
        }
        const next = chunks.next()
        const end = next.done === true
        const answer = await ask(id => ({ id, parts: { file, copy }, chunk: chunk.done === true ? '' : chunk.value, end }))
        if (!('wrote' in answer)) throw new Error('the save thread answered no write')
        if (end) return answer.wrote
        chunk = next
      }
    },
    stop: () => {
      const was = worker
      worker = null
      void was?.terminate()
      for (const wait of waiting.values()) wait.reject(new Error('the session closed'))
      waiting.clear()
    },
  }
}
