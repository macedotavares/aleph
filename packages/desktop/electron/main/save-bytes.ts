// The main process's side of the save thread (`save-bytes-worker.ts`, EA15b
// part 2d, docs/plans/ea15-the-budgets.md, decision 9): started at the first
// save that flies, stopped with the session. A save whose thread fails, or
// can't start, makes its bytes on the main process as before (`SaveFlight`).

import { Worker } from 'node:worker_threads'
import type { BytesAnswer, BytesRequest } from './save-bytes-worker.js'

/** A text's bytes as the thread made them: git's header then the file's bytes, its blob id, and the file's size. */
export interface MadeBytes {
  framed: Buffer
  blob: string
  size: number
}

export interface SaveBytes {
  /** Each text's bytes and blob id, by its file's path. Rejects when the thread fails, exits or can't start. */
  encode(texts: ReadonlyArray<readonly [path: string, text: string]>): Promise<Map<string, MadeBytes>>
  stop(): void
}

export function startSaveBytes(workerPath: string): SaveBytes {
  let worker: Worker | null = null
  let next = 0
  const waiting = new Map<number, { resolve: (made: Map<string, MadeBytes>) => void; reject: (err: Error) => void }>()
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
      else wait.resolve(new Map(answer.made.map(([path, blob, framed, size]) => [path, { framed: Buffer.from(framed), blob, size }])))
    })
    made.on('error', err => fail(made, err))
    made.on('exit', code => fail(made, new Error(`the save thread exited (${code})`)))
    made.unref()
    worker = made
    return made
  }
  return {
    encode: texts =>
      new Promise((resolve, reject) => {
        const id = next++
        // A thread that can't start throws here, and the promise rejects.
        const to = start()
        waiting.set(id, { resolve, reject })
        to.postMessage({ id, texts: texts.map(([path, text]) => [path, text]) } satisfies BytesRequest)
      }),
    stop: () => {
      const was = worker
      worker = null
      void was?.terminate()
      for (const wait of waiting.values()) wait.reject(new Error('the session closed'))
      waiting.clear()
    },
  }
}
