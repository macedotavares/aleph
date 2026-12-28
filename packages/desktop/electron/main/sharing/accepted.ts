// Whether the people a node was shared with took it (docs/plans/network.md,
// rule 22). The owner sees "Hasn't accepted yet" until someone's Aleph says
// the node is theirs, and a person who declined or blocked is never told
// apart from one who hasn't answered.
//
// The word is an empty presence, sealed and proved as a caret is. The relay
// never stores one, so the owner's Aleph asks with one of its own each time
// its line comes up, and a member's answers. A change a member made says the
// same. A stand-in: the finished build needs a signed word the room keeps.

import type { PublicKeyHex } from '@aleph/shared'
import type { LiveNode } from './node.js'
import { sendPresence } from './node-duties.js'

/** Says this person has the node, or asks its members when it is their own. False when it can't be said now. */
export function sayHere(node: LiveNode): boolean {
  const { state } = node
  if (state.waiting === true || state.ended !== undefined) return true
  return sendPresence(node, new Uint8Array(0))
}

/** `person` has the node: kept on the owner's computer. */
export function tookIt(node: LiveNode, person: PublicKeyHex): void {
  const { state, keys } = node
  if (keys.node === null || person === state.owner || state.accepted?.includes(person) === true) return
  ;(state.accepted ??= []).push(person)
  node.saveSoon()
  node.host.emit({ kind: 'changed' })
}

/** An empty presence of `person`'s: a member answers the owner's. */
export function heardHere(node: LiveNode, person: PublicKeyHex): void {
  tookIt(node, person)
  if (person === node.state.owner && person !== node.host.actor.person) sayHere(node)
}

/** Whether the owner still waits for `person`, whom they named. */
export const waitsFor = ({ state, keys }: LiveNode, person: PublicKeyHex): boolean =>
  keys.node !== null && person !== state.owner && state.accepted?.includes(person) !== true && state.byLink?.includes(person) !== true
