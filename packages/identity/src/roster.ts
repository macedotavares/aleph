import { ROOM_OPEN_PURPOSE, type LinkJoin, type PublicKeyHex, type RoomControl, type RoomOpen, type Roster } from '@aleph/shared'
import { canonicalJson } from './canonical-json.js'
import { joinHasLink } from './node-link.js'
import { PassedChecks } from './passed-checks.js'
import { joinStands, joinStays, rosterFrom, type JoinStay } from './roster-value.js'
import { digestOf, isRecord } from './shapes.js'
import { checkControl, type Known } from './shared-node.js'

// The roster as the app and the relay read it: each control document checked, then weighed by `roster-value.ts`.

/** Whether `join` is valid by the audiences among `docs`, documents that passed their check: whether it gives its person a stay, which may have ended. */
export const joinIsValid = (docs: readonly RoomControl[], join: LinkJoin): boolean => joinStands(docs, join, joinHasLink)

/** The stays the joins of `person` by the link gave, from the documents among `docs` (`joinStays`), which passed their check. */
export const staysByLink = (docs: readonly RoomControl[], person: PublicKeyHex): JoinStay[] => joinStays(docs, person, joinHasLink)

/** Whether the roster reads `doc`, which it does once its check passes. */
function counts(doc: unknown, room: PublicKeyHex, known: Known, passed: PassedChecks): doc is RoomControl {
  // A wrap says nothing of who is a member, and a key made anew brings one for each of them.
  if (!isRecord(doc) || doc.wrap !== undefined) return false
  // why: a join stays valid when the computer that signed it is removed later. Its person would otherwise lose the node
  // with an old computer, and couldn't sign again once the link was reset. The relay refuses a new one from such a device.
  const removals = doc.join !== undefined ? [] : known.removals
  return passed.passes(['control', room, JSON.stringify(removals), JSON.stringify(doc)], () => {
    const check = checkControl(doc, room, { removals })
    return check.ok && check.purpose !== ROOM_OPEN_PURPOSE
  })
}

/**
 * Who `room`'s members are after `controls`, in the relay's order (D24), or null when the first
 * document is not an open of `room` that passes `checkControl`. The open makes its `subject` the
 * owner and a member with `edit`, at number 0. Then, for each person, of the grants, the
 * removals and the leaves that pass `checkControl` with `known.removals`, the highest number
 * holds: a grant's and a removal's `seq`, and for a leave the highest number of the membership it
 * gives up: the `grant` it names and every grant of the same person that changes that grant
 * through `changes`, at any depth, following grants of theirs that pass their check (a grant past
 * a missing link counts as one that added them, which a late leave never ends). At one number a
 * removal or a leave holds over a grant, and of two grants `view` holds over `edit`. A member has
 * accepted when an accept of theirs that passes its check names a grant of theirs, above every
 * removal and every leave of theirs; the owner needs none. A document that fails its check, and a
 * second open, change nothing. The epoch is the highest an epoch document started, 0 for none, and
 * `seq` the highest number a statement of the node's key carries.
 *
 * The audiences stand by their turns (`openingsOf`), and the highest turn's says who can open the
 * node beside the members. Someone with no grant that stands is a member with `edit` by a join that
 * counts (`countedJoin`), at the number of the audience they came by. Such a join stands in the
 * chain of `changes` as a grant does, and as its person's accept. While whoever has the link may
 * edit, a member named with `view` may too, at the number they had.
 *
 * Members come owner first, then by the number of what makes them one, then by key.
 *
 * Whoever reads the same log again as it grows hands in `passed`, and each signature is then checked once.
 */
export function rosterOf(room: PublicKeyHex, controls: readonly unknown[], known: Known, passed = new PassedChecks()): Roster | null {
  const [first, ...rest] = controls
  const opened = checkControl(first, room, known)
  if (!opened.ok || opened.purpose !== ROOM_OPEN_PURPOSE) return null
  const docs = rest.filter((doc): doc is RoomControl => counts(doc, room, known, passed))
  return rosterFrom(first as RoomOpen, docs, {
    hasLink: (join, link) => passed.passes(['link', link, JSON.stringify(join)], () => joinHasLink(join, link)),
    digestOf: (doc) => digestOf(canonicalJson(doc)),
  })
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/**
 * The number the node's key gives its next statement in a room: one above the roster's, and
 * above every number among `pending`, the statements this computer signed that the relay hasn't
 * taken yet. `roster` is null before the relay took the room's open, which is number 0.
 */
export function nextSeq(roster: Roster | null, pending: readonly unknown[]): number {
  const waiting = pending.flatMap((doc) => (isRecord(doc) && isNumber(doc.seq) ? [doc.seq] : []))
  return Math.max(roster?.seq ?? 0, ...waiting) + 1
}

/** The turn the next audience takes, with the one it comes after: the roster's audience's, 0 for none. */
export function nextTurn(roster: Roster | null): { turn: number; after: number } {
  const after = roster?.audience?.turn ?? 0
  return { turn: after + 1, after }
}
