// The ids of the copy a member keeps of a shared node that ended for them (docs/plans/kept-copy.md, step 1): which
// stay in the room ended, and the id each of its blocks takes in the copy.
//
// Both are read from what every computer of one person holds alike, the room's signed log and the old ids, so two
// computers that hear the ending apart make the same copy.

import { createHash } from 'node:crypto'
import type { PublicKeyHex, RoomControl } from '@aleph/shared'
import type { HeardControl } from './node-store.js'

/** A grant or an ending of one person, by the number of the node's key it stands at, and for a grant the number it changes. */
interface Turn {
  seq: number
  ends: boolean
  /** An ending that is a leave of their own. */
  left: boolean
  changes: number | null
}

function turnOf(control: RoomControl, me: PublicKeyHex): Turn | null {
  if ('leave' in control) return control.leave.person === me ? { seq: control.leave.grant, ends: true, left: true, changes: null } : null
  if (!('purpose' in control) || (control.purpose !== 'member-grant' && control.purpose !== 'member-removal')) return null
  if (control.subject !== me) return null
  return control.purpose === 'member-grant'
    ? { seq: control.seq, ends: false, left: false, changes: control.changes ?? null }
    : { seq: control.seq, ends: true, left: false, changes: null }
}

/**
 * The number of the grant that began `me`'s stay in the room, the latest one: it names the stay the same way
 * through every change of role, and a person let in again has a higher one. Null for a log that grants them
 * nothing. `holds` says whether a document passes its check; one that doesn't counts for nothing.
 *
 * The documents are read in the order of their numbers, whatever order the relay stored them in, with a removal or
 * a leave after the grant of its number. Only a later grant that adds them starts a new stay: an ending by itself
 * closes nothing, so several in a row (a leave and the removal of an owner who hadn't heard of it, two computers'
 * removals, one document stored twice) end the one stay. A grant that changes a grant of the stay (its `changes`,
 * `rosterOf`) belongs to that stay, and after an ending it leaves the stay ended: the role change Ana signed before
 * she heard Bea's leave starts nothing.
 */
export function stayOf(controls: readonly HeardControl[], me: PublicKeyHex, holds: (control: RoomControl) => boolean): number | null {
  return walk(controls, me, holds).start
}

/**
 * Whether `me`'s stay in `controls` ended, read in `stayOf`'s order: a removal or a leave with no grant that adds them
 * again after it. A found computer ends its node only then, so an old removal handed over with the grant that let them
 * back in ends nothing (backlog #2250 asks more: a relay that holds back the later grant).
 */
export function endsLast(controls: readonly HeardControl[], me: PublicKeyHex, holds: (control: RoomControl) => boolean): boolean {
  return walk(controls, me, holds).ended
}

/**
 * Whether the last stay of `me` in `controls` holds a leave of their own: they chose to go, so none of their computers
 * tells them of the ending. A removal the owner signed before hearing of the leave, or a change of role that crossed
 * it, changes nothing of that.
 */
export function choseToLeave(controls: readonly HeardControl[], me: PublicKeyHex, holds: (control: RoomControl) => boolean): boolean {
  return walk(controls, me, holds).left
}

/**
 * `controls` without the grants that add `me` after their last ending, read in `stayOf`'s order: the log a computer
 * that marked the node `ended` reads when the relay lets it follow the room again. Ana may have shared the node with
 * the person again since the ending, and that share is a share of its own (backlog #2390): it waits for their word,
 * and names nothing of the copy, so `stayOf` over what this returns is the stay that ended. Where nothing ends a stay
 * of theirs, the controls are returned whole, since the ending came from the person's own log.
 */
export function upToEnding(controls: readonly HeardControl[], me: PublicKeyHex, holds: (control: RoomControl) => boolean): HeardControl[] {
  let last: number | null = null
  for (const { control } of controls) {
    const turn = turnOf(control, me)
    if (turn?.ends === true && holds(control)) last = Math.max(last ?? turn.seq, turn.seq)
  }
  if (last === null) return [...controls]
  const end = last
  return controls.filter(({ control }) => {
    const turn = turnOf(control, me)
    return turn === null || turn.ends || turn.seq <= end
  })
}

/** `me`'s turns in `controls` read in order: the number that began the last stay, whether that stay ended, and whether by a leave of theirs. */
function walk(
  controls: readonly HeardControl[],
  me: PublicKeyHex,
  holds: (control: RoomControl) => boolean,
): { start: number | null; ended: boolean; left: boolean } {
  const turns: Turn[] = []
  for (const { control } of controls) {
    const turn = turnOf(control, me)
    if (turn !== null && holds(control)) turns.push(turn)
  }
  turns.sort((a, b) => a.seq - b.seq || Number(a.ends) - Number(b.ends))
  let start: number | null = null
  let ended = false
  let left = false
  // The grants of the stay that runs, by number, which a grant that changes one of them continues.
  let stay = new Set<number>()
  for (const turn of turns) {
    if (turn.ends) {
      ended = true
      left ||= turn.left
    } else if (turn.changes !== null && stay.has(turn.changes)) stay.add(turn.seq)
    else if (start === null || ended) {
      start = turn.seq
      ended = false
      left = false
      stay = new Set([turn.seq])
    } else stay.add(turn.seq)
  }
  return { start, ended, left }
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
