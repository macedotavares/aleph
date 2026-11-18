// The main process's side of the map's cutting thread (`tile-cut-worker.ts`,
// docs/plans/map-section.md, part 5): started at the first cut, stopped with
// the map's pieces.

import { Worker } from 'node:worker_threads'
import type { CutAnswer, CutRequest } from './tile-cut-worker.js'

/** A piece cut from its built-in parent (gzipped), answered unzipped. */
export type CutPiece = (parent: Buffer, parentZ: number, parentX: number, parentY: number, z: number, x: number, y: number) => Promise<Buffer>

export function startTileCuts(workerPath: string): { cut: CutPiece; stop: () => void } {
  let worker: Worker | null = null
  let next = 0
  const waiting = new Map<number, { resolve: (data: Buffer) => void; reject: (err: Error) => void }>()
  const start = (): Worker => {
    if (worker !== null) return worker
    const made = new Worker(workerPath)
    made.on('message', (answer: CutAnswer) => {
      const wait = waiting.get(answer.id)
      if (wait === undefined) return
      waiting.delete(answer.id)
      if ('error' in answer) wait.reject(new Error(answer.error))
      else wait.resolve(Buffer.from(answer.data))
    })
    made.on('error', (err) => {
      for (const wait of waiting.values()) wait.reject(err)
      waiting.clear()
      worker = null
    })
    made.unref()
    worker = made
    return made
  }
  return {
    cut: (parent, parentZ, parentX, parentY, z, x, y) =>
      new Promise((resolve, reject) => {
        const id = next++
        waiting.set(id, { resolve, reject })
        start().postMessage({ id, parent: new Uint8Array(parent), parentZ, parentX, parentY, z, x, y } satisfies CutRequest)
      }),
    stop: () => {
      void worker?.terminate()
      worker = null
      for (const wait of waiting.values()) wait.reject(new Error('the map closed'))
      waiting.clear()
    },
  }
}
