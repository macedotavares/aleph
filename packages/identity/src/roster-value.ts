import {
  EPOCH_PURPOSE,
  MEMBER_GRANT_PURPOSE,
  MEMBER_REMOVAL_PURPOSE,
  NODE_AUDIENCE_PURPOSE,
  NODE_AUDIENCES,
  type DigestHex,
  type LinkAnswer,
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

// Who a shared node's room holds (docs/formats/shared-node.md, The roster): its members and who can
// open the node beside them, read from control documents that passed their check. Every document is read
// before any is weighed, so the answer is the same in every order, and no time is compared. Kept free of
// Node, because the page of a link that lets people edit reads a roster too (`browser/`).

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

type HasLink = RosterFacts['hasLink']

/** A join that is valid: signed with the link of an opening that let whoever has it edit. Its number, and the stay it gives, is that audience's. */
function validJoin(openings: readonly Opening[], join: LinkJoin, hasLink: HasLink): { number: number; turn: number } | null {
  const opening = openings.find(({ doc }) => doc.turn === join.join.turn)
  const link: NodeLink | undefined = opening?.audience === 'link-edit' ? opening.doc.link : undefined
  return link === undefined || opening === undefined || !hasLink(join, link.public) ? null : { number: opening.doc.seq, turn: opening.doc.turn }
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
export const joinStands = (docs: readonly RoomControl[], join: LinkJoin, hasLink: HasLink): boolean =>
  validJoin(openingsOf(audiencesOf(docs)).openings, join, hasLink) !== null

/** A stay a join by the link gave: its number, and the number of the first audience after it that didn't keep its person, null while each one did. */
export interface JoinStay {
  number: number
  dropped: number | null
}

/** The stays the joins of `person` gave, read from `docs`, documents that passed their check. What a removal, a leave or a grant says of them since is the caller's to weigh. */
export function joinStays(docs: readonly RoomControl[], person: PublicKeyHex, hasLink: HasLink): JoinStay[] {
  const { openings } = openingsOf(audiencesOf(docs))
  const stays = new Map<number, JoinStay>()
  for (const doc of docs) {
    const valid = isJoin(doc) && doc.join.person === person ? validJoin(openings, doc, hasLink) : null
    if (valid === null) continue
    const left = openings.find((opening) => opening.doc.turn > valid.turn && !opening.doc.keeps.includes(person))
    stays.set(valid.number, { number: valid.number, dropped: left?.doc.seq ?? null })
  }
  return [...stays.values()]
}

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
function noteTaking(takings: Map<PublicKeyHex, Taking>, openings: readonly Opening[], doc: RoomControl, hasLink: HasLink): void {
  if ('accept' in doc) takingOf(takings, doc.accept.person).accepts.push(doc.accept.grant)
  else if (isJoin(doc)) {
    const valid = validJoin(openings, doc, hasLink)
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

function readLog(docs: readonly RoomControl[], hasLink: HasLink): Log {
  const { openings, lastLink } = openingsOf(audiencesOf(docs))
  const log: Log = { takings: new Map(), openings, lastLink, epoch: 0, seq: 0 }
  for (const doc of docs) {
    noteTaking(log.takings, openings, doc, hasLink)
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
function audienceOf({ openings, lastLink }: Log, digestOf: RosterFacts['digestOf']): RosterAudience | null {
  const last = openings.at(-1)
  if (last === undefined) return null
  const { doc, audience } = last
  return {
    turn: doc.turn,
    seq: doc.seq,
    audience,
    digest: digestOf(doc),
    keeps: doc.keeps,
    ...(doc.link === undefined || audience === 'people' ? {} : { link: doc.link }),
    last_link: lastLink,
  }
}

/** What the roster asks of the cryptography around it, which the app answers at once and a browser works out first. */
export interface RosterFacts {
  /** Whether the link whose public key is `link` signed `join`. */
  hasLink: (join: LinkJoin, link: PublicKeyHex) => boolean
  /** The SHA-256 of an audience's canonical JSON. */
  digestOf: (doc: NodeAudienceDoc) => DigestHex
}

/** The roster of the room that `open` opened after `docs`, in the log's order. Each document passed its check (`rosterOf` says how they are read). */
export function rosterFrom(open: RoomOpen, docs: readonly RoomControl[], facts: RosterFacts): Roster {
  const owner = open.subject
  const log = readLog(docs, facts.hasLink)
  const standings = standingsOf(open, docs, log)
  const members = [...new Set([owner, ...log.takings.keys()])].flatMap((person) => memberOf(person, owner, standings.get(person), log) ?? [])
  members.sort((a, b) => Number(b.person === owner) - Number(a.person === owner) || a.seq - b.seq || (a.person < b.person ? -1 : 1))
  const audience = audienceOf(log, facts.digestOf)
  const domain = log.openings.at(-1)?.doc.domain
  return {
    room: open.issuer,
    node: open.node,
    owner,
    epoch: log.epoch,
    seq: log.seq,
    members,
    ...(domain === undefined ? {} : { everyone: { domain } }),
    ...(audience === null ? {} : { audience }),
  }
}

/** Whether `answer` opens what the audience that holds lets a link open, by that audience's own link. */
export function answerFits(answer: LinkAnswer, { epoch, audience }: Roster): boolean {
  if (answer.turn !== audience?.turn || answer.audience !== audience.digest) return false
  if (answer.opens === 'nothing') return true
  if (answer.link.number !== audience.link?.number || answer.link.public !== audience.link.public) return false
  return answer.opens === 'live' ? audience.audience === 'link-edit' && answer.epoch === epoch : audience.audience === 'link-view'
}

/** What `person` may do in the room the roster describes, or null when they are no member. */
export function roleOf(roster: Roster, person: PublicKeyHex): MemberRole | null {
  return roster.members.find((member) => member.person === person)?.role ?? null
}

/** Why a change has no place in a room: it names another, its author may not edit there, or its epoch isn't the room's. */
export type PlaceRefusal = 'wrong-room' | 'not-member' | 'not-editor' | 'stale-epoch' | 'unknown-epoch'

/** Why the room the roster describes takes no change of `author`'s for `room` under `epoch`, by the first rule it breaks; null where it takes one. */
export function placeRefusal({ room, epoch, author }: { room: unknown; epoch: number; author: PublicKeyHex }, roster: Roster): PlaceRefusal | null {
  if (room !== roster.room) return 'wrong-room'
  const role = roleOf(roster, author)
  if (role === null) return 'not-member'
  if (role !== 'edit') return 'not-editor'
  if (epoch === roster.epoch) return null
  return epoch < roster.epoch ? 'stale-epoch' : 'unknown-epoch'
}
