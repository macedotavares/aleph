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
// A member's computer judges against the stay it holds, the one its person said yes to (`shared_rooms.stay`,
// docs/plans/accepted-stay.md, R1 and R2), and never moves to a later stay because the log shows its grant. A later
// stay it moves to only where an accept of theirs names it, said on another computer of theirs; any other later stay
// ends the stay it holds, and the new share waits for their word as a request. On a refusal it acts only on an ending.
//
// On the owner's computers the same moment is where a key the log holds for this computer is opened, and where a
// new epoch is started after someone left (`removal.ts`).

import type { RoomControl } from '@aleph/shared'
import { heldStay } from '../db/shared-rows.js'
import { controlOf } from './envelope.js'
import { lastStay } from './kept-copy-id.js'
import type { LiveNode } from './node.js'
import { placeOf, type Place } from './place.js'
import { recoverKeys, rekeyIfOwed } from './removal.js'

/** What `stand` asks of the service when the log says where this person stands (`endings.ts`). */
export interface Stands {
  /** The node ended for this person: it is taken off this computer, and they keep a copy of their own where they kept it (`endings.ts`). */
  ended: (node: LiveNode) => void
  /** The person accepted the later stay `stay` on another computer: this one ends the stay it held and holds that one, in the same document. */
  moved: (node: LiveNode, stay: number) => Promise<void>
}

/**
 * Where this person stands in `node` against the stay this computer holds (docs/plans/accepted-stay.md, R2), with the
 * stay the log names last; null where nothing is judged: an open node the index holds no room's row of.
 */
function placeHere(node: LiveNode): { place: Place; stay: number | null } | null {
  const { state, host } = node
  const roster = node.roster()
  if (roster === null) return null
  // No document takes the owner out: their computers always hold.
  if (roster.owner === host.actor.person) return { place: 'holds', stay: 0 }
  const held = heldStay(host.ctx().db, state.node, state.room)
  // A node still joining with no row has no held stay yet: its landing records the stay the log names.
  if (held === null && state.stage === 'open') return null
  const holds = (control: RoomControl): boolean => controlOf(control, state.room, host.removals()).ok
  const now = lastStay(state.controls, host.actor.person, holds)
  const accepted = roster.members.find((member) => member.person === host.actor.person)?.accepted === true
  return { place: placeOf(held, now, accepted), stay: now.stay }
}

/** `NodeHost.stand`, with what the service does when the node ended for this person, or moved to a later stay of theirs. */
export const standing =
  (stands: Stands) =>
  async (node: LiveNode, refused: boolean): Promise<void> => {
    await recoverKeys(node)
    if (!node.caughtUp && !refused) return
    const judged = placeHere(node)
    if (judged === null) return
    // A refusal holds a part of the log: it ends a stay the log shows ended, and decides nothing else.
    if (refused) {
      if (judged.place === 'ended') stands.ended(node)
      return
    }
    node.place = judged.place
    if (judged.place === 'ended') stands.ended(node)
    else if (judged.place === 'moved' && judged.stay !== null) {
      await stands.moved(node, judged.stay)
      node.place = 'holds'
    }
    if (node.place === 'holds') await rekeyIfOwed(node)
  }
