// What a person does with the people of a shared node
// (docs/plans/network.md, rules 1 to 5, 13, 14, 18 to 20, 22): names someone
// by their handle, changes what they may do, removes them, stops sharing, and
// on the other side accepts a node, leaves it, or lets it go.
//
// Naming someone needs nobody's Aleph but the owner's: the node's key grants
// them their role and the content key is wrapped for their own key at once.
// Their Aleph hears of the room from the relay (`granted`).
//
// A prototype of the flows (board note 2152). What it leaves to the finished
// build is listed in the stage's plan.

import { makeEpoch, makeMemberGrant, makeMemberRemoval, newEpochKey } from '@aleph/identity'
import type { MemberRole, PublicKeyHex, RoomControl, SignedProfile } from '@aleph/shared'
import type { LiveNode } from './node.js'
import { writeNodeKeys } from './node-store.js'

/** The time a new word on `person` is signed at: after every earlier one, since the latest holds and the times are whole seconds. */
function after(node: LiveNode, person: PublicKeyHex): number {
  const said = [...node.state.controls.map((held) => held.control), ...node.state.pending]
    .map((control) => control as { subject?: string; issued_at?: string })
    .filter((control) => control.subject === person && control.issued_at !== undefined)
    .map((control) => Date.parse(control.issued_at ?? ''))
  return Math.max(node.host.clock(), ...said.map((at) => at + 1000))
}

function queue(node: LiveNode, ...controls: RoomControl[]): void {
  node.state.pending.push(...controls)
  node.save()
  node.host.emit({ kind: 'changed' })
  node.host.pump(node)
}

/** `person` named in the node with `role`, and the content key wrapped for them. */
export async function grant(node: LiveNode, person: PublicKeyHex, role: MemberRole, card: SignedProfile | null): Promise<boolean> {
  const { keys, state, host, document } = node
  const epoch = node.roster()?.epoch ?? 0
  const epochKey = keys.epochs.get(epoch)
  if (keys.node === null || epochKey === undefined) return false
  const wrap = await host.actor.wrap({ room: state.room, epoch, epochKey, to: person, kind: 'person' })
  if (card !== null && !document.members().has(person)) {
    const before = document.version()
    document.setMember(card)
    document.save()
    node.show(document.updatesSince(before), null)
  }
  queue(node, makeMemberGrant(keys.node, { person, role, at: after(node, person) }), wrap)
  return true
}

/** `person`'s role changed. */
export function setRole(node: LiveNode, person: PublicKeyHex, role: MemberRole): boolean {
  if (node.keys.node === null) return false
  queue(node, makeMemberGrant(node.keys.node, { person, role, at: after(node, person) }))
  return true
}

/** `gone` removed, and the node given a new content key, wrapped for everyone who stays: a key kept from before opens nothing written after. */
export async function remove(node: LiveNode, gone: readonly PublicKeyHex[]): Promise<boolean> {
  const { keys, state, host, dir } = node
  const roster = node.roster()
  if (keys.node === null || roster === null || gone.length === 0) return false
  const epoch = roster.epoch + 1
  const epochKey = newEpochKey()
  keys.epochs.set(epoch, epochKey)
  if (!(await writeNodeKeys(dir, host.actor, keys))) return false
  const seed = keys.node
  const stay = roster.members.map((member) => member.person).filter((person) => !gone.includes(person))
  const wraps = await Promise.all(stay.map((to) => host.actor.wrap({ room: state.room, epoch, epochKey, to, kind: 'person' })))
  const mine = await host.actor.wrap({ room: state.room, epoch, epochKey, to: host.actor.device, kind: 'device' })
  queue(
    node,
    ...gone.map((person) => makeMemberRemoval(seed, { person, at: after(node, person) })),
    makeEpoch(seed, { epoch, at: host.clock() }),
    ...wraps,
    mine,
  )
  return true
}

/** This person's own word that they leave the node, sent like any document of theirs. */
export async function leave(node: LiveNode): Promise<boolean> {
  const { state, host } = node
  const doc = await host.actor.leave({ room: state.room, at: after(node, host.actor.person) })
  const answer = await host.client(state.relay).request({ type: 'put-control', room: state.room, control: doc })
  if (!answer.ok) {
    host.note('leave', answer.code)
    return false
  }
  // The relay sends a document to the room's other devices alone: this computer keeps its own copy at its place in the log.
  node.addControl(answer.n, state.heard.record, doc)
  return true
}
