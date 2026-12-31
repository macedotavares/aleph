// Where this person stands in a shared node after what its relay sent (docs/plans/shared-node.md, SN4 step 3),
// read on the node's own line: when the relay says `caught-up`, after each control document heard or sent from then
// on, and when the relay refuses this computer's follow.
//
// A computer reads whether its person is still a member only once the relay said it sent every control document it
// holds (`caught-up`, docs/formats/shared-node.md, The line to a relay), or refused the follow after handing over
// what ended the membership. Before that it holds a part of the log, in the order the relay stored it, and the
// numbers of the node's key decide only over the whole: a removal may stand before the grant numbered above it. The
// roster is read from documents the node's key or the member's own device signed, so a relay that refuses with
// nothing signed ends nothing here. A leave holds over the role changes the owner signed before hearing it, since
// each names the grant it changes (`rosterOf`): it is never said twice.
//
// On the owner's computers the same moment is where a key the log holds for this computer is opened, and where a
// new epoch is started after someone left (`removal.ts`).

import { roleOf } from '@aleph/identity'
import type { LiveNode } from './node.js'
import { recoverKeys, rekeyIfOwed } from './removal.js'

/** Whether the documents heard say this person is no longer in the room. Never for its owner, whom no document takes out. */
function isOut(node: LiveNode): boolean {
  const roster = node.roster()
  const me = node.host.actor.person
  return roster !== null && roster.owner !== me && roleOf(roster, me) === null
}

/** What `stand` asks of the service when the log says where this person stands (`endings.ts`). */
export interface Stands {
  /** The node ended for this person: it is taken off this computer, and they keep a copy of their own where they kept it (`endings.ts`). */
  ended: (node: LiveNode) => void
}

/** `NodeHost.stand`, with what the service does when the node ended for this person. */
export const standing =
  (stands: Stands) =>
  async (node: LiveNode, refused: boolean): Promise<void> => {
    await recoverKeys(node)
    if (!node.caughtUp && !refused) return
    if (isOut(node)) {
      stands.ended(node)
      return
    }
    if (node.caughtUp) await rekeyIfOwed(node)
  }
