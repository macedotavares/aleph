// How the window draws a link in a row of the person's own by whether its node can be reached (backlog #2436).
//
// A link that reads "private node", to a node the index doesn't hold, names one its author keeps to themselves: a row
// moved out of a shared node keeps such links, and so does the copy kept of a node that ended. It is grey, with no
// line through it, since nothing was deleted. Inside a shared node `SharedMarks` draws the same mark, with the names of
// the people there in its tooltip, so this one leaves a mark it didn't make alone.

import { PRIVATE_NODE_LABEL } from '@aleph/shared'

/** What a link's node is to this workspace: one it opens, one in the Trash or deleted, or one someone else keeps private. */
export type Reach = 'here' | 'gone' | 'private'

/** What a private link's tooltip says outside a shared node, where nothing tells whose it is. */
const PRIVATE_MENTION_WORDS = 'A node someone else hasn’t shared'

/** The mark's value here; `SharedMarks` writes an empty one. */
const OWN = 'own'

/** Whether a link has the words Aleph writes for a node someone else keeps private. */
export const saysPrivate = (pill: HTMLElement): boolean => pill.textContent === PRIVATE_NODE_LABEL

export function drawReach(pill: HTMLElement, reach: Reach): void {
  if (reach === 'gone') pill.dataset['trashed'] = 'true'
  else delete pill.dataset['trashed']
  if (reach === 'private') {
    if (pill.dataset['private'] !== undefined) return
    pill.dataset['private'] = OWN
    pill.title = PRIVATE_MENTION_WORDS
  } else if (pill.dataset['private'] === OWN) {
    delete pill.dataset['private']
    // The tooltip layer moves a title it shows to `data-tip`.
    delete pill.dataset['tip']
    pill.removeAttribute('title')
  }
}
