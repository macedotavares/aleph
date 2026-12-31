// The window's half of the owner's stop held while its Undo notice shows (macedotavares/aleph-backlog#2361;
// `electron/main/sharing/held-stop.ts`). The main process holds the stop back from everyone else until the window says
// the notice closed. An Undo while it shows takes the stop back, and the node is shared again in its own room.
//
// Each stop the window holds is named by a mark of its own, so the notice of an earlier stop of the same node, closing
// after an Undo and a Redo, lets nothing go: only the notice of the stop that is held now speaks for it.

import type { NetworkAnswer } from '@aleph/shared'
import { shareIpc } from './shared-ipc.js'

/** The stops this window holds, each node with the mark of its latest. */
const held = new Map<string, symbol>()

/** The stop of `node` is held now; what its notice calls once it closes, which lets the stop go to the others. */
export function holdStop(node: string): () => void {
  const mark = Symbol(node)
  held.set(node, mark)
  return () => {
    if (held.get(node) !== mark) return
    held.delete(node)
    void shareIpc.network({ do: 'release-stop', node }).catch(() => {
      // why: the main process lets a held stop go by itself once its time has passed.
    })
  }
}

/**
 * The stop of `node` taken back, as an Undo inside its notice: true once the node is shared again as it was. False
 * where this window holds no stop of it, or the main process had let it go, and the Undo then shares the node anew.
 */
export async function takeBackStop(node: string): Promise<boolean> {
  if (!held.delete(node)) return false
  const answer = await shareIpc.network({ do: 'take-back-stop', node }).catch((): NetworkAnswer => {
    // why: a call the main process threw at reads as one it refused, and the Undo shares the node anew.
    return { ok: false, reason: 'failed' }
  })
  return answer.ok
}
