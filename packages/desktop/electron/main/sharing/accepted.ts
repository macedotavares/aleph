// Whether the people a node was shared with accepted it
// (docs/plans/network.md, rule 22). Its owner reads "Hasn't accepted yet" of
// someone until that person's Aleph says the node is theirs. A person who
// declined or blocked says nothing, so the owner can't tell a no from silence.
//
// The word is an accept (docs/formats/shared-node.md, Accepting): a small
// document a device of the member's signs, kept in the room's log. Every
// computer of the owner's reads it there, whichever of them was running when
// it was said, and another computer of the member's reads it too and says
// nothing more. It names the grant that held for the member, and counts until
// they are removed or leave: a change of role asks for no new one.
//
// A member's Aleph signs one when the node is open here, the room's log is
// whole (`LiveNode.caughtUp`) and the roster doesn't count this person as
// having accepted: after they say yes to a node they were named in, and after
// a request to join by a link was granted. A node that waits for this
// person's answer, and one they declined, sign nothing.

import type { PublicKeyHex } from '@aleph/shared'
import type { LiveNode } from './node.js'

/** Whether this person owns the node, named `person` in it and hasn't read in the room's log that they accepted. */
export function waitsFor(node: LiveNode, person: PublicKeyHex): boolean {
  const { owner } = node.state
  if (owner !== node.host.actor.person || person === owner) return false
  return node.roster()?.members.find((member) => member.person === person)?.accepted !== true
}

/**
 * This person's accept of the node, signed and queued for the relay when one is owed. It runs on the node's own line, so
 * two passes sign one between them, and it asks nothing of a node that waits for this person or isn't open here yet.
 */
export async function sayAccepted(node: LiveNode): Promise<void> {
  await node.enqueue(async () => {
    const { state, host } = node
    if (!node.caughtUp || state.waiting === true || state.stage !== 'open' || node.closed) return
    const mine = node.roster()?.members.find((member) => member.person === host.actor.person)
    if (mine === undefined || mine.accepted || state.pending.some((control) => 'accept' in control)) return
    state.pending.push(await host.actor.accept({ room: state.room, grant: mine.seq, at: host.clock() }))
    node.save()
    // The pass that asked goes round once more, and sends it with the control documents that wait.
    host.pump(node)
  })
}
