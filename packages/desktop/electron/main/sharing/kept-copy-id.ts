// The ids of the copy a member keeps of a shared node that ended for them (docs/plans/kept-copy.md, step 1): which
// stay in the room ended, and the id each of its blocks takes in the copy.
//
// Both are read from what every computer of one person holds alike, the room's signed log and the old ids, so two
// computers that hear the ending apart make the same copy.

import { createHash } from 'node:crypto'
import type { PublicKeyHex, RoomControl } from '@aleph/shared'
import type { HeardControl } from './node-store.js'

/** A grant or an ending of one person, by the number of the node's key it stands at. */
interface Turn {
  seq: number
  ends: boolean
}

function turnOf(control: RoomControl, me: PublicKeyHex): Turn | null {
  if ('leave' in control) return control.leave.person === me ? { seq: control.leave.grant, ends: true } : null
  if (!('purpose' in control) || (control.purpose !== 'member-grant' && control.purpose !== 'member-removal')) return null
  return control.subject === me ? { seq: control.seq, ends: control.purpose === 'member-removal' } : null
}

/**
 * The number of the grant that began `me`'s stay in the room, the latest one: it names the stay the same way
 * through every change of role, and a person let in again has a higher one. Null for a log that grants them
 * nothing. `holds` says whether a document passes its check; one that doesn't counts for nothing.
 *
 * The documents are read in the order of their numbers, whatever order the relay stored them in, with a removal or
 * a leave after the grant of its number. Only a later grant starts a new stay: an ending by itself closes nothing,
 * so several in a row (a leave and the removal of an owner who hadn't heard of it, two computers' removals, one
 * document stored twice) end the one stay.
 */
export function stayOf(controls: readonly HeardControl[], me: PublicKeyHex, holds: (control: RoomControl) => boolean): number | null {
  const turns: Turn[] = []
  for (const { control } of controls) {
    const turn = turnOf(control, me)
    if (turn !== null && holds(control)) turns.push(turn)
  }
  turns.sort((a, b) => a.seq - b.seq || Number(a.ends) - Number(b.ends))
  let start: number | null = null
  let ended = false
  for (const turn of turns) {
    if (turn.ends) ended = true
    else if (start === null || ended) {
      start = turn.seq
      ended = false
    }
  }
  return start
}

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/iu

/**
 * The id the block `id` takes in the copy of the stay `stay` in `room`. A UUIDv7 keeps its time (`timeOfId`), so a
 * row of the copy still says when it was made; any other id gives a v4-shaped one. Changing what is hashed, or how
 * the hash fills the id, gives a second copy to a person whose computers run different versions.
 */
export function copyIdOf(room: PublicKeyHex, stay: number, id: string): string {
  const h = createHash('sha256')
    .update(`aleph-kept-copy\n${room}\n${String(stay)}\n${id}`)
    .digest('hex')
  const variant = (at: number): string => '89ab'.charAt(parseInt(h.charAt(at), 16) % 4)
  if (V7.test(id)) return `${id.slice(0, 13).toLowerCase()}-7${h.slice(0, 3)}-${variant(3)}${h.slice(4, 7)}-${h.slice(7, 19)}`
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(12, 15)}-${variant(15)}${h.slice(16, 19)}-${h.slice(19, 31)}`
}
