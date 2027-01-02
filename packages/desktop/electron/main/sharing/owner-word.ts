// What a shared node's owner says of it, in the room's log (docs/plans/network.md): the number and time each statement
// is signed with, how one is queued and sent, and who is in the node as they last said it.

import { nextSeq } from '@aleph/identity'
import type { MemberRole, NodeMember, RoomControl, RosterMember } from '@aleph/shared'
import type { LiveNode } from './node.js'

/**
 * What each person in the node may do, as the owner last said it: the roster of the room's log and of the statements
 * still on their way to the relay, placed by their numbers. Someone whose removal waits is no member here.
 */
export function membersNow(node: LiveNode): MemberNow[] {
  const { state } = node
  const said = node.said()
  return (said?.members ?? [{ person: state.owner, role: 'edit' as const, seq: 0, since: '', accepted: true }]).map((member) => ({
    person: member.person,
    role: namedRole(member),
    ...(member.by_link === true ? { byLink: true as const } : {}),
    ...(member.raised === true ? { raised: true as const } : {}),
  }))
}

/** Someone in the node, with what their owner named them to do, and whether the link gives them more or brought them in. */
export type MemberNow = Pick<NodeMember, 'person' | 'role' | 'byLink' | 'raised'>

/** What the owner named `member` to do: someone named to view may edit only while anyone with the link may. */
export const namedRole = (member: RosterMember): MemberRole => (member.raised === true ? 'view' : member.role)

/**
 * The number and the time the node's key signs its next statement with. The number is above every one this computer
 * knows for the room, in the log it heard and among the statements it signed that still wait: of two statements about
 * one person the higher number holds, so two changes of one second have an order, and a clock that runs ahead on
 * another of the owner's computers changes nothing (docs/formats/shared-node.md, The numbers of the node's key).
 */
export const signedNext = (node: LiveNode): { seq: number; at: number } => ({ seq: nextSeq(node.roster(), node.state.pending), at: node.host.clock() })

/** Queues what the owner says about the node, in one write, and sends it. */
export function say(node: LiveNode, ...controls: RoomControl[]): void {
  node.state.pending.push(...controls)
  node.save()
  node.host.emit({ kind: 'changed' })
  node.host.pump(node)
}
