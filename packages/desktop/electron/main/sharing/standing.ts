// Where this person stands in a shared node after what its relay sent (docs/plans/shared-node.md, SN4 step 3),
// read on the node's own line: when the relay says `caught-up`, after each control document heard or sent from then
// on, and when the relay refuses this computer's follow.
//
// A computer reads whether its person is still a member only once the relay said it sent every control document it
// holds (`caught-up`, docs/formats/shared-node.md, The line to a relay), or refused the follow after handing over
// what ended the membership. Before that it holds a part of the log, in the order the relay stored it, and the
// numbers of the node's key decide only over the whole: a removal may stand before the grant numbered above it. The
// roster is read from documents the node's key or the member's own device signed, so a relay that refuses with
// nothing signed ends nothing here.
//
// On the owner's computers the same moment is where a key the log holds for this computer is opened, and where a
// new epoch is started after someone left (`removal.ts`).

import { roleOf } from '@aleph/identity'
import { controlOf } from './envelope.js'
import type { LiveNode } from './node.js'
import { recoverKeys, rekeyIfOwed } from './removal.js'

/** Whether the documents heard say this person is no longer in the room. Never for its owner, whom no document takes out. */
function isOut(node: LiveNode): boolean {
  const roster = node.roster()
  const me = node.host.actor.person
  return roster !== null && roster.owner !== me && roleOf(roster, me) === null
}

/**
 * The number of the grant that stands for this person when a leave of theirs is stored after it, null otherwise. A
 * leave gives up the grant it names. One signed before its computer heard that the owner changed what the person
 * may do names the grant before, so by the numbers the person is in the room still, by a grant the owner signed
 * without knowing they left: the relay stored it first. A grant stored after the leave is the owner naming them
 * again, and gives no number here.
 */
function leftSince(node: LiveNode): number | null {
  const { controls, room } = node.state
  const me = node.host.actor.person
  const mine = node.roster()?.members.find((member) => member.person === me)
  if (mine === undefined || mine.seq === 0) return null
  let granted = 0
  let left = 0
  for (const { n, control } of controls) {
    if ('leave' in control) {
      if (control.leave.person === me && controlOf(control, room, node.host.removals()).ok) left = Math.max(left, n)
    } else if ('purpose' in control && control.purpose === 'member-grant' && control.subject === me && control.seq === mine.seq) granted = Math.max(granted, n)
  }
  return left > granted ? mine.seq : null
}

/** What `stand` asks of the service when the log says where this person stands (`endings.ts`). */
export interface Stands {
  /** The node ended for this person: it is taken off this computer, or kept as a copy. */
  ended: (node: LiveNode) => void
  /** This person left, and a grant the owner signed before hearing it keeps them in: the leave is said again for the grant numbered `grant`. */
  left: (node: LiveNode, grant: number) => void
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
    if (!node.caughtUp) return
    const grant = leftSince(node)
    if (grant === null) await rekeyIfOwed(node)
    else stands.left(node, grant)
  }
