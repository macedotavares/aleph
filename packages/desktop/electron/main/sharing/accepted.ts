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
// A member's Aleph signs one only for the stay it holds by its person's word
// (docs/plans/accepted-stay.md, section 6.1): the node is open here, the room's
// log is whole (`LiveNode.caughtUp`), the stay the log names last is the one
// this computer holds (`LiveNode.place` is `holds`), and the roster doesn't
// count this person as having accepted. A computer comes to hold a stay only
// by their word: a yes to a node they were named in, a join by a link, or an
// accept of theirs said on another computer. So a computer that was away
// through a removal and a new share signs nothing for the new one. A node this
// person hasn't answered for, and one they declined, is on no computer of
// theirs either (`inbox-reader.ts`). With the accept goes the person's own
// card, where they may write and the node holds none of theirs: their
// instance may have had no card to give the owner.
//
// Someone who came by the node's private link took it with their join, which
// the roster counts as an accept, so they sign none. The owner never named
// them, and may be away: their card goes into the node from here, once it is
// open.

import type { PublicKeyHex } from '@aleph/shared'
import type { LiveNode } from './node.js'

/** This person's own card written into the node they took, where they may write and it holds none of theirs. Whether it was. */
function nameSelf(node: LiveNode, role: string): boolean {
  const card = node.host.actor.card()
  if (card === null || role !== 'edit' || node.document.members().has(card.profile.author)) return false
  node.writeCard(card)
  return true
}

/** Whether this person came into the node by its private link. */
const cameByLink = (node: LiveNode): boolean => node.log.some(({ control }) => 'join' in control && control.join.person === node.host.actor.person)

/** Whether this person owns the node, named `person` in it and hasn't read in the room's log that they accepted. */
export function waitsFor(node: LiveNode, person: PublicKeyHex): boolean {
  const { owner } = node.state
  if (owner !== node.host.actor.person || person === owner) return false
  return node.roster()?.members.find((member) => member.person === person)?.accepted !== true
}

/**
 * This person's accept of the node, signed and queued for the relay when one is owed. It runs on the node's own line, so
 * two passes sign one between them, and it asks nothing of a node that isn't open here yet.
 */
export async function sayAccepted(node: LiveNode): Promise<void> {
  await node.enqueue(async () => {
    const { state, host } = node
    if (!node.caughtUp || node.place !== 'holds' || state.stage !== 'open' || node.closed) return
    const mine = node.roster()?.members.find((member) => member.person === host.actor.person)
    if (mine?.accepted === true && cameByLink(node) && nameSelf(node, mine.role)) {
      node.save()
      host.pump(node)
    }
    if (mine === undefined || mine.accepted || state.pending.some((control) => 'accept' in control)) return
    state.pending.push(await host.actor.accept({ room: state.room, grant: mine.seq, at: host.clock() }))
    nameSelf(node, mine.role)
    node.save()
    // The pass that asked goes round once more, and sends it with the control documents that wait.
    host.pump(node)
  })
}
