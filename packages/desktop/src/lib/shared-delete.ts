// A delete of a shared node itself that goes on after the main process refused it (docs/plans/network.md, rule 20;
// backlog #2229). The main process refuses every plain delete of a shared node, since one delete can't say who loses
// what. The window then takes the two cases it can: the node's owner is asked first, since deleting it stops sharing
// it (`components/EndSharingDialog.tsx`), and a copy this person keeps of a node no longer shared with them goes to
// the Trash as a node of their own. Any other refusal is the caller's to show: someone the node is shared with leaves
// it, and a selection that holds a shared node among other rows stays.

import { SHARED_REFUSALS } from '@aleph/shared'
import { historyStore } from '../services/history/index.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { endingFailure } from './network-words.js'
import { shareIpc } from './shared-ipc.js'
import { ringIfRefused } from './shared-lock.js'
import { openEnding } from './sharing-dialogs.js'
import { showToast } from './toast.js'

/**
 * Whether the delete of the node `blockId`, refused with `err`, goes on here. False for any other failure, and for a
 * refusal this window can't take further. `done` runs once the node is deleted, as after any delete.
 */
export function deleteGoesOn(err: unknown, blockId: string, done?: () => void): boolean {
  if (!(err instanceof Error) || !SHARED_REFUSALS.some((words) => err.message.includes(words))) return false
  const store = windowSharedNodes()
  const details = store.detailsOf(blockId)
  if (details !== undefined && details.owner === details.you && details.keyed) {
    openEnding({ how: 'delete', node: blockId, ...(done === undefined ? {} : { done }) })
    return true
  }
  if (store.endedOf(blockId) === undefined) return false
  void shareIpc.network({ do: 'stop', node: blockId, trash: true }).then((answer) => {
    // The copy is this person's own node from here: Undo brings it back from the Trash as one.
    if (answer.ok) {
      historyStore.run({ kind: 'trashBlock', blockId }, blockId)
      done?.()
    } else showToast(endingFailure(answer.reason), [], { failed: true })
  })
  return true
}

/**
 * A selection's delete, `work`, with what a shared node's refusal of it leads to: one selected row that is a shared
 * node goes on as the row's own delete does, and any other refusal shows its toast and rings the row `from` gives
 * (`ringIfRefused`). Any other failure is thrown on.
 */
export function ringOrGoOn(work: Promise<unknown>, rows: ReadonlyArray<{ blockId?: string | null }>, from: () => Element | null | undefined): Promise<void> {
  const only = rows.length === 1 ? rows[0]?.blockId : undefined
  if (only == null) return ringIfRefused(work, from)
  return ringIfRefused(
    work.catch((err: unknown) => {
      if (!deleteGoesOn(err, only)) throw err
    }),
    from,
  )
}
