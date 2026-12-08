// The main process's side of the map's cutting thread (`tile-cut-worker.ts`,
// docs/plans/map-section.md, part 5): started at the first cut, stopped with
// the map's pieces.

import { rejectingThread } from '../threads.js'
import type { CutAnswer, CutRequest } from './tile-cut-worker.js'

/** A piece cut from its built-in parent (gzipped), answered unzipped. */
export type CutPiece = (parent: Buffer, parentZ: number, parentX: number, parentY: number, z: number, x: number, y: number) => Promise<Buffer>

export function startTileCuts(workerPath: string): { cut: CutPiece; stop: () => void } {
  const thread = rejectingThread<CutRequest, CutAnswer>({ name: 'map cutting', workerPath, closed: 'the map closed' })
  return {
    cut: async (parent, parentZ, parentX, parentY, z, x, y) => {
      const answer = await thread.ask((id) => ({ id, parent: new Uint8Array(parent), parentZ, parentX, parentY, z, x, y }))
      if ('error' in answer) throw new Error(answer.error)
      return Buffer.from(answer.data)
    },
    stop: () => {
      thread.stop()
    },
  }
}
