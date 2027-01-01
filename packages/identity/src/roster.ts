import {
  EPOCH_PURPOSE,
  MEMBER_GRANT_PURPOSE,
  MEMBER_REMOVAL_PURPOSE,
  NODE_AUDIENCE_PURPOSE,
  NODE_AUDIENCES,
  ROOM_OPEN_PURPOSE,
  type LinkJoin,
  type MemberRole,
  type NodeAudience,
  type NodeAudienceDoc,
  type NodeLink,
  type PublicKeyHex,
  type RoomControl,
  type RoomOpen,
  type Roster,
  type RosterAudience,
  type RosterMember,
} from '@aleph/shared'
import { canonicalJson } from './canonical-json.js'
import { joinHasLink } from './node-link.js'
import { digestOf, isRecord } from './shapes.js'
import { checkControl, type Known } from './shared-node.js'

// Who a shared node's room holds (docs/formats/shared-node.md, The roster): its members and who can
// open the node beside them, read from the control documents the relay keeps. Every document is read
// before any is weighed, so the answer is the same in every order, and no time is compared.

/** Where a person's membership stands after the documents read so far: the number and time of the claim that holds, and the role it gives, null for none. */
interface Standing {
  seq: number
  stamp: string
  role: MemberRole | null
}

/** What a grant, a removal or a leave says about a person: at which number, and the role it gives, null for none. */
interface Claim extends Standing {
  person: PublicKeyHex
}

/** Of two claims of one number about one person, the one that holds ranks lower: a removal or a leave, then `view`, then `edit`. */
const rankOf = (role: MemberRole | null): number => (role === null ? 0 : role === 'view' ? 1 : 2)

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** One claim about a person: it holds over a lower number, and at one number by its rank. */
function stand(standings: Map<PublicKeyHex, Standing>, { person, seq, stamp, role }: Claim): void {
  const held = standings.get(person)
  if (held !== undefined && (held.seq > seq || (held.seq === seq && rankOf(held.role) <= rankOf(role)))) return
  standings.set(person, { seq, stamp, role })
}

/**
 * What a room's log says of one person: their grants by number, with the number each one changes, null for one that adds
 * them, the grants their accepts name, and the highest number a removal or a leave of theirs gave up, -1 for none.
 * `joins` holds the joins of theirs that are valid, by number, with the turn each came in by.
 */
interface Taking {
  grants: Map<number, number | null>
  accepts: number[]
  joins: Map<number, { turn: number; stamp: string }>
  ended: number
}

/** The claim a grant, a removal or a leave makes, or null for a document that makes none. */
function claimOf(doc: RoomControl): Claim | null {
  if ('leave' in doc) return { person: doc.leave.person, seq: doc.leave.grant, stamp: doc.leave.left_at, role: null }
  if (!('purpose' in doc)) return null
  if (doc.purpose === MEMBER_GRANT_PURPOSE) return { person: doc.subject, seq: doc.seq, stamp: doc.issued_at, role: doc.role }
  return doc.purpose === MEMBER_REMOVAL_PURPOSE ? { person: doc.subject, seq: doc.seq, stamp: doc.issued_at, role: null } : null
}

/**
 * The numbers `grant` leads to through `changes`, itself first: the grant it changes, the one that one changes, and so
 * on, down to one that adds the person, a join by the link, or a number that is neither.
 */
function changedBy(taking: Taking, grant: number): number[] {
  const chain = [grant]
  for (let at = taking.grants.get(grant); at !== undefined && at !== null && !chain.includes(at); at = taking.grants.get(at)) chain.push(at)
  return chain
}

/**
 * The number a leave of the membership `stay` holds at: the highest of `stay` and of every grant of the same person whose
 * chain of `changes` reaches it, at any depth, through grants of theirs. `stay` is a grant of theirs or a join by the
 * link. A link to a number that is neither breaks the chain, so the grant past it counts as one that added them.
 */
function leaveReach(taking: Taking, stay: number): number {
  if (!taking.grants.has(stay) && !taking.joins.has(stay)) return stay
  return Math.max(stay, ...[...taking.grants.keys()].filter((grant) => changedBy(taking, grant).includes(stay)))
}

/**
 * Whether the log says the person took the membership that grant `grant` gives: an accept of theirs names a grant of
 * theirs, above every removal and every leave of theirs, or the grant changes, at any depth, a join of theirs by the link.
 */
function tookIt(taking: Taking, grant: number): boolean {
  if (taking.accepts.some((named) => taking.grants.has(named) && named > taking.ended)) return true
  return changedBy(taking, grant).some((number) => number > taking.ended && taking.joins.has(number))
}

// The audiences.

const width = (doc: NodeAudienceDoc): number => NODE_AUDIENCES.indexOf(doc.audience)
const linkNumber = (doc: NodeAudienceDoc): number => doc.link?.number ?? 0

/**
 * Of two audiences with one turn, which only a relay that lies or went back to an older copy leaves, the one that holds:
 * the narrower, then the higher link number's, then the one whose signature comes first as text.
 */
function holdsAtTurn(held: NodeAudienceDoc, doc: NodeAudienceDoc): NodeAudienceDoc {
  if (width(doc) !== width(held)) return width(doc) < width(held) ? doc : held
  if (linkNumber(doc) !== linkNumber(held)) return linkNumber(doc) > linkNumber(held) ? doc : held
  return doc.sig < held.sig ? doc : held
}

/** An audience that holds at its turn: what it opens, `people` for one whose link a reset had ended, whatever it says. */
interface Opening {
  doc: NodeAudienceDoc
  audience: NodeAudience
}

/** The audiences that hold, each at its turn, lowest first, and the highest link number among them all. */
function openingsOf(docs: readonly NodeAudienceDoc[]): { openings: Opening[]; lastLink: number } {
  const turns = new Map<number, NodeAudienceDoc>()
  // The highest link number at each turn, of the audiences that don't hold there too: a reset stays done.
  const numbers = new Map<number, number>()
  for (const doc of docs) {
    const held = turns.get(doc.turn)
    turns.set(doc.turn, held === undefined ? doc : holdsAtTurn(held, doc))
    numbers.set(doc.turn, Math.max(numbers.get(doc.turn) ?? 0, linkNumber(doc)))
  }
  let lastLink = 0
  const openings = [...turns.values()]
    .sort((a, b) => a.turn - b.turn)
    .map((doc): Opening => {
      lastLink = Math.max(lastLink, numbers.get(doc.turn) ?? 0)
      return { doc, audience: doc.link !== undefined && doc.link.number < lastLink ? 'people' : doc.audience }
    })
  return { openings, lastLink }
}

/** A join that is valid: signed with the link of an opening that let whoever has it edit. Its number, and the stay it gives, is that audience's. */
function validJoin(openings: readonly Opening[], join: LinkJoin): { number: number; turn: number } | null {
  const opening = openings.find(({ doc }) => doc.turn === join.join.turn)
  const link: NodeLink | undefined = opening?.audience === 'link-edit' ? opening.doc.link : undefined
  return link === undefined || opening === undefined || !joinHasLink(join, link.public) ? null : { number: opening.doc.seq, turn: opening.doc.turn }
}

/**
 * The join that makes the person a member, where no grant does: of their valid joins above every removal and every leave
 * of theirs, and kept by every audience after the one they came by, the one of the lowest turn.
 */
function countedJoin(openings: readonly Opening[], person: PublicKeyHex, taking: Taking): { number: number; stamp: string } | null {
  const counted = [...taking.joins]
    .filter(([number, { turn }]) => number > taking.ended && openings.every(({ doc }) => doc.turn <= turn || doc.keeps.includes(person)))
    .sort(([, a], [, b]) => a.turn - b.turn)
  const [first] = counted
  return first === undefined ? null : { number: first[0], stamp: first[1].stamp }
}

// The room.

/** The audiences among a room's documents, each of which passed its check. */
const audiencesOf = (docs: readonly RoomControl[]): NodeAudienceDoc[] =>
  docs.filter((doc): doc is NodeAudienceDoc => 'purpose' in doc && doc.purpose === NODE_AUDIENCE_PURPOSE)

/** Whether `join` is valid by the audiences among `docs`, documents that passed their check: whether it gives its person a stay, which may have ended. */
export const joinIsValid = (docs: readonly RoomControl[], join: LinkJoin): boolean => validJoin(openingsOf(audiencesOf(docs)).openings, join) !== null

/** What the documents of a room's log say before any is weighed. */
interface Log {
  takings: Map<PublicKeyHex, Taking>
  openings: Opening[]
  lastLink: number
  epoch: number
  seq: number
}

function takingOf(takings: Map<PublicKeyHex, Taking>, person: PublicKeyHex): Taking {
  const held = takings.get(person)
  if (held !== undefined) return held
  const made: Taking = { grants: new Map(), accepts: [], joins: new Map(), ended: -1 }
  takings.set(person, made)
  return made
}

const isJoin = (doc: RoomControl): doc is LinkJoin => 'join' in doc

/** Notes a person's own document, or one about them, in what the log says of them. */
function noteTaking(takings: Map<PublicKeyHex, Taking>, openings: readonly Opening[], doc: RoomControl): void {
  if ('accept' in doc) takingOf(takings, doc.accept.person).accepts.push(doc.accept.grant)
  else if (isJoin(doc)) {
    const valid = validJoin(openings, doc)
    if (valid === null) return
    const { joins } = takingOf(takings, doc.join.person)
    const held = joins.get(valid.number)
    // Two of their computers may each have sent one: the earlier time shows, in every order of the two.
    if (held === undefined || doc.join.joined_at < held.stamp) joins.set(valid.number, { turn: valid.turn, stamp: doc.join.joined_at })
  } else if ('purpose' in doc && doc.purpose === MEMBER_GRANT_PURPOSE) {
    const { grants } = takingOf(takings, doc.subject)
    // Of two with one number, as two of the owner's computers may sign, the one that changes the later grant is read, in every order.
    const changes = Math.max(grants.get(doc.seq) ?? -1, doc.changes ?? -1)
    grants.set(doc.seq, changes === -1 ? null : changes)
  }
}

function readLog(docs: readonly RoomControl[]): Log {
  const { openings, lastLink } = openingsOf(audiencesOf(docs))
  const log: Log = { takings: new Map(), openings, lastLink, epoch: 0, seq: 0 }
  for (const doc of docs) {
    noteTaking(log.takings, openings, doc)
    if (!('purpose' in doc)) continue
    log.seq = Math.max(log.seq, doc.seq)
    if (doc.purpose === EPOCH_PURPOSE) log.epoch = Math.max(log.epoch, doc.epoch)
  }
  return log
}

/** Where each person stands by the grants, the removals and the leaves, from the owner's open on, and the number each one's membership last ended at. */
function standingsOf(open: RoomOpen, docs: readonly RoomControl[], log: Log): Map<PublicKeyHex, Standing> {
  const standings = new Map<PublicKeyHex, Standing>()
  stand(standings, { person: open.subject, seq: open.seq, stamp: open.issued_at, role: 'edit' })
  for (const doc of docs) {
    const read = claimOf(doc)
    if (read === null) continue
    const taking = takingOf(log.takings, read.person)
    // A leave gives up the membership it was signed in: the one it names and every grant that changes it.
    const claim = 'leave' in doc ? { ...read, seq: leaveReach(taking, read.seq) } : read
    stand(standings, claim)
    if (claim.role === null) taking.ended = Math.max(taking.ended, claim.seq)
  }
  return standings
}

/** One person's place in the room, or null for none. */
function memberOf(person: PublicKeyHex, owner: PublicKeyHex, standing: Standing | undefined, log: Log): RosterMember | null {
  const taking = takingOf(log.takings, person)
  if (standing !== undefined && standing.role !== null) {
    const { seq, role, stamp } = standing
    const member: RosterMember = { person, role, seq, since: stamp, accepted: person === owner || tookIt(taking, seq) }
    // The wider permission wins: whoever has the link may edit, so someone named to view may too.
    return role === 'view' && log.openings.at(-1)?.audience === 'link-edit' ? { ...member, role: 'edit', raised: true } : member
  }
  const join = countedJoin(log.openings, person, taking)
  return join === null ? null : { person, role: 'edit', seq: join.number, since: join.stamp, accepted: true, by_link: true }
}

/** Who can open the room's node beside its members, null while the log says nothing of it. */
function audienceOf({ openings, lastLink }: Log): RosterAudience | null {
  const last = openings.at(-1)
  if (last === undefined) return null
  const { doc, audience } = last
  return {
    turn: doc.turn,
    seq: doc.seq,
    audience,
    digest: digestOf(canonicalJson(doc)),
    keeps: doc.keeps,
    ...(doc.link === undefined || audience === 'people' ? {} : { link: doc.link }),
    last_link: lastLink,
  }
}

/** Whether the roster reads `doc`, which it does once its check passes. */
function counts(doc: unknown, room: PublicKeyHex, known: Known): doc is RoomControl {
  // why: a join stays valid when the computer that signed it is removed later. Its person would otherwise lose the node
  // with an old computer, and couldn't sign again once the link was reset. The relay refuses a new one from such a device.
  const check = checkControl(doc, room, isRecord(doc) && doc.join !== undefined ? { removals: [] } : known)
  return check.ok && check.purpose !== ROOM_OPEN_PURPOSE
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
 */
export function rosterOf(room: PublicKeyHex, controls: readonly unknown[], known: Known): Roster | null {
  const [first, ...rest] = controls
  const opened = checkControl(first, room, known)
  if (!opened.ok || opened.purpose !== ROOM_OPEN_PURPOSE) return null
  const open = first as RoomOpen
  const owner = open.subject
  const docs = rest.filter((doc): doc is RoomControl => counts(doc, room, known))
  const log = readLog(docs)
  const standings = standingsOf(open, docs, log)
  const members = [...new Set([owner, ...log.takings.keys()])].flatMap((person) => memberOf(person, owner, standings.get(person), log) ?? [])
  members.sort((a, b) => Number(b.person === owner) - Number(a.person === owner) || a.seq - b.seq || (a.person < b.person ? -1 : 1))
  const audience = audienceOf(log)
  const domain = log.openings.at(-1)?.doc.domain
  return {
    room,
    node: open.node,
    owner,
    epoch: log.epoch,
    seq: log.seq,
    members,
    ...(domain === undefined ? {} : { everyone: { domain } }),
    ...(audience === null ? {} : { audience }),
  }
}

/**
 * The number the node's key gives its next statement in a room: one above the roster's, and
 * above every number among `pending`, the statements this computer signed that the relay hasn't
 * taken yet. `roster` is null before the relay took the room's open, which is number 0.
 */
export function nextSeq(roster: Roster | null, pending: readonly unknown[]): number {
  const waiting = pending.flatMap((doc) => (isRecord(doc) && isNumber(doc.seq) ? [doc.seq] : []))
  return Math.max(roster?.seq ?? 0, ...waiting) + 1
}

/** What `person` may do in the room the roster describes, or null when they are no member. */
export function roleOf(roster: Roster, person: PublicKeyHex): MemberRole | null {
  return roster.members.find((member) => member.person === person)?.role ?? null
}

/** The turn the next audience takes, with the one it comes after: the roster's audience's, 0 for none. */
export function nextTurn(roster: Roster | null): { turn: number; after: number } {
  const after = roster?.audience?.turn ?? 0
  return { turn: after + 1, after }
}
