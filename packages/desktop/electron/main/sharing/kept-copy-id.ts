// The ids that rows of a shared node take when they become the person's own: those of the copy a member keeps of a
// node that ended for them (docs/plans/kept-copy.md, step 1), with the stay that ended, and those of a row moved out
// of a node (docs/plans/moved-out-row.md, section 6.2).
//
// Each is read from what every computer of one person holds alike, the room's signed log and the old ids, so two
// computers that act apart give the same ids.

import { createHash } from 'node:crypto'
import { staysByLink } from '@aleph/identity'
import type { PublicKeyHex, RoomControl } from '@aleph/shared'
import type { HeardControl } from './node-store.js'

/** What begins, changes or ends one person's stay, by the number of the node's key it stands at, and for a grant the number it changes. */
interface Turn {
  seq: number
  ends: boolean
  /** An ending that is a leave of their own. */
  left: boolean
  changes: number | null
  /** The turn's place among those of one number: the audience that closes a link comes before a join by the one it opens, and a removal or a leave comes after the grant it ends. */
  rank: 0 | 1 | 2
}

const begins = (seq: number, changes: number | null): Turn => ({ seq, ends: false, left: false, changes, rank: 1 })

function turnOf(control: RoomControl, me: PublicKeyHex): Turn | null {
  if ('leave' in control) return control.leave.person === me ? { seq: control.leave.grant, ends: true, left: true, changes: null, rank: 2 } : null
  if (!('purpose' in control) || (control.purpose !== 'member-grant' && control.purpose !== 'member-removal')) return null
  if (control.subject !== me) return null
  return control.purpose === 'member-grant'
    ? begins(control.seq, control.changes ?? null)
    : { seq: control.seq, ends: true, left: false, changes: null, rank: 2 }
}

/**
 * `me`'s turns in `controls`, in order. A join by the link begins a stay as a grant does, numbered as the audience it
 * came by is (`staysByLink`), and the first audience that doesn't keep its person ends it where no grant names them
 * since. The audiences are read only for someone who joined by the link.
 */
function turnsOf(controls: readonly HeardControl[], me: PublicKeyHex, holds: (control: RoomControl) => boolean): Turn[] {
  const turns: Turn[] = []
  let joined = false
  for (const { control } of controls) {
    joined ||= 'join' in control && control.join.person === me
    const turn = turnOf(control, me)
    if (turn !== null && holds(control)) turns.push(turn)
  }
  if (joined) {
    const opens = (control: RoomControl): boolean =>
      'join' in control ? control.join.person === me : 'purpose' in control && control.purpose === 'node-audience'
    const docs = controls.map(({ control }) => control).filter((control) => opens(control) && holds(control))
    for (const { number, dropped } of staysByLink(docs, me)) {
      // The owner named them since with a grant that changes the join: no audience ends their stay after that.
      const named = turns.some((turn) => turn.changes === number)
      turns.push(begins(number, null))
      if (dropped !== null && !named) turns.push({ seq: dropped, ends: true, left: false, changes: null, rank: 0 })
    }
  }
  return turns.sort((a, b) => a.seq - b.seq || a.rank - b.rank)
}

/**
 * The number of the grant that began `me`'s stay in the room, the latest one, or of the audience whose link they
 * joined by: it names the stay the same way through every change of role, and a person let in again has a higher
 * one. Null for a log that grants them nothing. `holds` says whether a document passes its check; one that doesn't counts for nothing.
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
 * The last stay of `me` in `controls` and whether it ended, read in `stayOf`'s order: what a computer holds its own stay
 * against (`place.ts`, docs/plans/accepted-stay.md, R2). A stay of null is a log that grants them nothing.
 */
export function lastStay(
  controls: readonly HeardControl[],
  me: PublicKeyHex,
  holds: (control: RoomControl) => boolean,
): { stay: number | null; ended: boolean } {
  const { start, ended } = walk(controls, me, holds)
  return { stay: start, ended }
}

/**
 * Whether `controls` end the stay `stay` of `me`: a removal of theirs numbered above it, an audience above it that closes
 * the link they came by, or a leave of theirs that names a grant numbered at or above it, each passing its check. A
 * computer the relay refused ends the stay it holds only then (docs/plans/accepted-stay.md, R5), so an old removal a
 * relay replays alone, from before the grant that began the stay, ends nothing (backlog #2250).
 */
export function endedSince(controls: readonly HeardControl[], me: PublicKeyHex, stay: number, holds: (control: RoomControl) => boolean): boolean {
  return turnsOf(controls, me, holds).some((turn) => turn.ends && (turn.left ? turn.seq >= stay : turn.seq > stay))
}

/**
 * Whether the last stay of `me` in `controls` holds a leave of their own: they chose to go, so none of their computers
 * tells them of the ending. A removal the owner signed before hearing of the leave, or a change of role that crossed
 * it, changes nothing of that.
 */
export function choseToLeave(controls: readonly HeardControl[], me: PublicKeyHex, holds: (control: RoomControl) => boolean): boolean {
  return walk(controls, me, holds).left
}

/** `me`'s turns in `controls` read in order: the number that began the last stay, whether that stay ended, and whether by a leave of theirs. */
function walk(
  controls: readonly HeardControl[],
  me: PublicKeyHex,
  holds: (control: RoomControl) => boolean,
): { start: number | null; ended: boolean; left: boolean } {
  const turns = turnsOf(controls, me, holds)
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
 * The id the block `id` takes in the copy of the stay `stay` in `room`. Changing what is hashed, or how the hash
 * fills the id (`derivedId`), gives a second copy to a person whose computers run different versions.
 */
export function copyIdOf(room: PublicKeyHex, stay: number, id: string): string {
  return derivedId(`aleph-kept-copy\n${room}\n${String(stay)}\n${id}`, id)
}

/** The range of ids, its end left out, that holds every id `laterIdOf` can give the block `id`: a UUIDv7's keep its time. Null for any other id, whose copies can be anywhere. */
export function copyIdRange(id: string): [from: string, to: string] | null {
  const time = id.slice(0, 13).toLowerCase()
  return V7.test(id) ? [time, `${time}~`] : null
}

/**
 * The id the block `id` takes when its row leaves the shared node of `room`, moved by a person in the stay `stay`
 * (docs/plans/moved-out-row.md, section 6.2). `n` counts the take-outs of that row before this one, so a row that
 * came back into the node and leaves again takes another id. Every computer of the person gives the same one.
 */
export function takenOutIdOf(room: string, stay: number, id: string, n: number): string {
  return derivedId(`aleph-taken-out\n${room}\n${String(stay)}\n${String(n)}\n${id}`, id)
}

/**
 * The id the block `id` has now for a person who held it in the stay `stay` of `room`, among those `held` finds: its
 * copy, made as the stay ended, or else its row moved out of the node, the last move where it left more than once.
 * Undefined where the person holds neither.
 */
export function laterIdOf(room: PublicKeyHex, stay: number, id: string, held: (id: string) => boolean): string | undefined {
  const copy = copyIdOf(room, stay, id)
  if (held(copy)) return copy
  let last: string | undefined
  for (let n = 0; ; n++) {
    const out = takenOutIdOf(room, stay, id, n)
    if (!held(out)) return last
    last = out
  }
}

/** `seed`'s hash shaped as an id in place of `id`: a UUIDv7 keeps its time (`timeOfId`), and any other id gives a v4-shaped one. */
function derivedId(seed: string, id: string): string {
  const h = createHash('sha256').update(seed).digest('hex')
  const variant = (at: number): string => '89ab'.charAt(parseInt(h.charAt(at), 16) % 4)
  if (V7.test(id)) return `${id.slice(0, 13).toLowerCase()}-7${h.slice(0, 3)}-${variant(3)}${h.slice(4, 7)}-${h.slice(7, 19)}`
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(12, 15)}-${variant(15)}${h.slice(16, 19)}-${h.slice(19, 31)}`
}
