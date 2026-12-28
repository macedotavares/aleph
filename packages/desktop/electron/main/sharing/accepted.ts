// Whether the people a node was shared with accepted it
// (docs/plans/network.md, rule 22). Its owner reads "Hasn't accepted yet" of
// someone until that person's Aleph says the node is theirs. A person who
// declined or blocked says nothing, so the owner can't tell a no from silence.
//
// The word is an empty presence: sealed and proved as a caret is, by any
// member, one who can only view among them. The relay never keeps one, so a
// member's Aleph says it as it accepts and at each welcome, and the owner's
// asks with an empty presence of its own at each welcome while someone it
// named hasn't said it. A change a member made says the same.
//
// This stands in for a word the room keeps, which waits for the numbered
// controls of docs/plans/network-1-people.md (step 1a.2, finding 11). What
// reads it asks `waitsFor` alone.

import type { PublicKeyHex } from '@aleph/shared'
import type { LiveNode } from './node.js'

/** The bytes of the word: a caret's are never empty. */
const HERE = new Uint8Array(0)

/** Whether the owner named `person` and hasn't heard that they accepted, on a computer that holds the node's key. */
export const waitsFor = ({ state, keys }: LiveNode, person: PublicKeyHex): boolean =>
  keys.node !== null && person !== state.owner && state.accepted?.includes(person) !== true

/** How the word goes out: `sendPresence` of `node-duties.ts`, false while this computer holds no key to seal it with. */
type Send = (node: LiveNode, bytes: Uint8Array) => boolean

/** Says that this person has the node, or asks its members when it is this person's own and one of them hasn't said so. False when it couldn't be said now. */
export function sayHere(node: LiveNode, send: Send): boolean {
  const { state, host } = node
  if (state.waiting === true) return true
  const speaks = state.owner !== host.actor.person || (node.roster()?.members ?? []).some((member) => waitsFor(node, member.person))
  return !speaks || send(node, HERE)
}

/** `person` has the node: kept on the owner's computer that heard it. */
export function tookIt(node: LiveNode, person: PublicKeyHex): void {
  if (!waitsFor(node, person)) return
  ;(node.state.accepted ??= []).push(person)
  node.saveSoon()
  node.host.emit({ kind: 'changed' })
}

/** An empty presence of `person`'s arrived: the word of a member, or the owner asking for this person's. */
export function heardHere(node: LiveNode, person: PublicKeyHex, send: Send): void {
  tookIt(node, person)
  if (person === node.state.owner && person !== node.host.actor.person) sayHere(node, send)
}
