import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import {
  MEMBER_GRANT_PURPOSE,
  NODE_AUDIENCE_PURPOSE,
  type DeviceRemoval,
  type LinkAnswer,
  type LinkJoin,
  type NodeAudienceDoc,
  type PublicKeyHex,
  type Roster,
  type SignerProof,
} from '@aleph/shared'
import { sealWith } from './box.js'
import { canonicalJson } from './canonical-json.js'
import { signBytes } from './keys.js'
import { linkKeysOf, linkSecretOf, makeLinkAnswer, makeLinkJoin, nodeLinkOf, type LinkOpensInput } from './node-link.js'
import { digestOf, signingBytes, stampOf } from './shapes.js'
import {
  makeEpoch,
  makeMemberAccept,
  makeMemberGrant,
  makeMemberLeave,
  makeMemberRemoval,
  makeNodeAudience,
  makeRoomOpen,
  makeWrapWith,
  type AudienceInput,
  type Invitation,
} from './shared-node.js'
import { publishedBlock } from './signed-block.js'
import { signAs } from './statements.js'
import { at, broken, bytesOfText, keys, nonceOf, oneTimeOf, proofOf, seeds, type PartyName } from './vector-parties.js'

// What the cases of a shared node's vectors are made of: the bookshops' room, its documents and the
// roster each case expects, shared by the two builders of shared-node-vectors.json. It is exported from
// no index. Every name and text is invented.

/** The texts whose SHA-256 is each content key, invitation secret, one-time key or nonce. */
export const TEXTS = {
  epoch0: 'aleph test epoch 0',
  epoch1: 'aleph test epoch 1',
  invitation: 'aleph test invitation 1',
  other: 'aleph test invitation 2',
} as const

export const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex')

export const ROOM = keys.bookshops
/** N2's shared node's block. */
export const NODE = '019b4f2a-7c00-7000-8000-000000000005'
export const OPENED_AT = '2026-12-23T10:00:00Z'
export const GRANTED_AT = '2026-12-23T10:05:00Z'
export const OPENED = at(OPENED_AT)
export const GRANTED = at(GRANTED_AT)
const LEFT = at('2026-12-23T18:00:00Z')
const ACCEPTED = at('2026-12-23T10:20:00Z')
export const REMOVED = at('2026-12-24T09:00:00Z')
export const JOINED_AT = '2026-12-24T10:00:00Z'
const JOINED = at(JOINED_AT)
export const INVITE = '0f1e2d3c4b5a69788796a5b4c3d2e1f0'
export const CHALLENGE = createHash('sha256').update('aleph test challenge 1', 'utf8').digest('hex')
export const RELAY = 'wss://relay.example'
/** 89 fixed bytes, the size of a keystroke's update in the spike, which stand for Loro's. */
export const UPDATE = new Uint8Array(89).map((_, i) => (i * 7) % 256)
export const PEER = '12345678901234567890'
export const BEA_LAPTOP = 'bea-laptop'
/** Two refusals that documents, answers and owner wraps share. */
export const WRONG_ROOM = 'wrong-room'
export const BAD_SIGNATURE = 'bad-signature'
export const ANA_DESKTOP = 'ana-desktop'
export const ANA_LAPTOP = 'ana-laptop'

export const by = (person: PartyName, device: PartyName): { seed: Uint8Array; proof: SignerProof } => ({ seed: seeds[device], proof: proofOf(person, device) })
export const anaDesktop = by('ana', 'ana-desktop')
export const anaLaptop = by('ana', 'ana-laptop')
export const beaLaptop = by('bea', BEA_LAPTOP)
export const caiLaptop = by('cai', 'cai-laptop')
export const brokenStatement = (signer: SignerProof): SignerProof => ({ ...signer, statement: { ...signer.statement, sig: broken(signer.statement.sig) } })

export const invitation: Invitation = { node: ROOM, invite: INVITE, secret: hex(bytesOfText(TEXTS.invitation)) }

/** A room's control log in the relay's order, and the roster it leaves, null for none. */
export interface RosterVector {
  name: string
  says: string
  room: PublicKeyHex
  controls: object[]
  removals: DeviceRemoval[]
  expect: Roster | null
}
/** The instance the bookshops' public page stands on. */
export const INSTANCE = 'aleph.example'
export const AUDIENCE = NODE_AUDIENCE_PURPOSE
/** An audience's place as the first of its line, which keeps nobody. */
export const FIRST_TURN = { turn: 1, after: 0, keeps: [] }

/** An audience of turn `turn`, after the one before it. */
export const audienceOf = (opens: AudienceInput, turn: number, seq: number, keeps: PublicKeyHex[] = []): NodeAudienceDoc =>
  makeNodeAudience(seeds.bookshops, { opens, turn, after: turn - 1, keeps, seq, at: REMOVED })

/** The documents of a room the cases are made of. */
export function roomDocuments() {
  const node = seeds.bookshops
  return {
    open: makeRoomOpen(node, { owner: keys.ana, node: NODE, at: OPENED }),
    beaEdits: makeMemberGrant(node, { person: keys.bea, role: 'edit', seq: 1, at: GRANTED }),
    caiViews: makeMemberGrant(node, { person: keys.cai, role: 'view', seq: 2, at: GRANTED }),
    beaRemoved: makeMemberRemoval(node, { person: keys.bea, seq: 3, at: REMOVED }),
    epoch1: makeEpoch(node, { epoch: 1, seq: 4, at: REMOVED }),
    everyone: audienceOf({ audience: 'everyone', domain: INSTANCE }, 1, 6),
    peopleAlone: audienceOf({ audience: 'people' }, 2, 7),
    beaLeaves: makeMemberLeave({ room: ROOM, grant: 1, at: LEFT }, beaLaptop.seed, beaLaptop.proof),
    beaAccepts: makeMemberAccept({ room: ROOM, grant: 1, at: ACCEPTED }, beaLaptop.seed, beaLaptop.proof),
    wrapForBea: makeWrapWith({ room: ROOM, to: keys.bea, kind: 'person', epoch: 0, epochKey: bytesOfText(TEXTS.epoch0) }, anaDesktop.seed, anaDesktop.proof, {
      oneTime: oneTimeOf('bea'),
      nonce: nonceOf('wrap bea'),
    }),
    wrapForBeaLaptop: makeWrapWith(
      { room: ROOM, to: keys[BEA_LAPTOP], kind: 'device', epoch: 0, epochKey: bytesOfText(TEXTS.epoch0) },
      anaDesktop.seed,
      anaDesktop.proof,
      { oneTime: oneTimeOf(BEA_LAPTOP), nonce: nonceOf('wrap bea-laptop') },
    ),
  }
}

export const digestOfDoc = (doc: object): string => digestOf(canonicalJson(doc))
export const linkSeed = (number: number): Uint8Array => linkKeysOf(linkSecretOf(seeds.bookshops, number), ROOM).seed
/** The bytes `text` stands for, sealed for link 1 as its answer carries them. */
export const boxFor = (kind: 'live' | 'release', text: string): string =>
  Buffer.from(sealWith(linkKeysOf(linkSecretOf(seeds.bookshops, 1), ROOM)[kind], nonceOf(`link ${kind}`), bytesOfText(text))).toString('base64')
/** An answer to `audience`, as the node's key's statement number `seq`. */
export const answerTo = (audience: NodeAudienceDoc, opens: LinkOpensInput, seq: number): LinkAnswer =>
  makeLinkAnswer(seeds.bookshops, { to: { turn: audience.turn, digest: digestOfDoc(audience) }, opens, seq, at: REMOVED })
export const joinBy = (who: ReturnType<typeof by>, turn: number, link: number): LinkJoin =>
  makeLinkJoin({ room: ROOM, turn, at: JOINED }, linkSeed(link), who.seed, who.proof)

/** A room whose link 1 may edit, which Cai joins by, and what Ana may say next. */
export function linkDocuments() {
  const link = nodeLinkOf(seeds.bookshops, 1)
  const edits = audienceOf({ audience: 'link-edit', link }, 1, 3)
  const views = audienceOf({ audience: 'link-view', link }, 1, 3)
  return {
    edits,
    views,
    reset: audienceOf({ audience: 'link-edit', link: nodeLinkOf(seeds.bookshops, 2) }, 2, 5, [keys.cai]),
    resetAlone: audienceOf({ audience: 'link-edit', link: nodeLinkOf(seeds.bookshops, 2) }, 2, 5),
    closed: audienceOf({ audience: 'people' }, 2, 5),
    live: answerTo(edits, { opens: 'live', link, relay: RELAY, epoch: 0, box: boxFor('live', TEXTS.epoch0) }, 4),
    release: answerTo(views, { opens: 'release', link, release: 1, digest: digestOf(UPDATE), box: boxFor('release', TEXTS.epoch1) }, 4),
    caiJoins: joinBy(caiLaptop, 1, 1),
  }
}

/** A statement of the room signed by `signerSeed` as it stands, whatever a maker would refuse in it. A field given as undefined is left out. */
export function signedAsItStands(signerSeed: Uint8Array, purpose: string, fields: Record<string, unknown>): object {
  const all: Record<string, unknown> = { v: 1, purpose, issuer: ROOM, issued_at: GRANTED_AT, ...fields }
  const body = Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined))
  return { ...body, sig: signBytes(signerSeed, signingBytes(purpose, body)) }
}

/** A grant of edit to Bea, numbered 1, signed by `signerSeed` as it stands, whatever its issuer says. */
export function grantSignedBy(signerSeed: Uint8Array, fields: Record<string, unknown>): object {
  return signedAsItStands(signerSeed, MEMBER_GRANT_PURPOSE, { seq: 1, subject: keys.bea, role: 'edit', ...fields })
}

/** An accept of the room signed by `device` as it stands, for Bea's grant number 1 unless `fields` says otherwise. A field given as undefined is left out. */
export function acceptBy(device: { seed: Uint8Array; proof: SignerProof }, fields: Record<string, unknown>): object {
  const all: Record<string, unknown> = { v: 1, room: ROOM, person: keys.bea, grant: 1, accepted_at: stampOf(ACCEPTED), ...fields }
  const body = Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined))
  return { accept: body, sig: signAs('member-accept', body, device.seed), signer: device.proof }
}

/** A leave whose body has no `grant`, signed by Bea's laptop as it stands. */
export function leaveNamingNothing(leaveBody: { grant: number }): object {
  const { grant: _grant, ...body } = leaveBody
  return { leave: body, sig: signAs('member-leave', body, beaLaptop.seed), signer: beaLaptop.proof }
}

/** A roster's member, with the number of the grant that holds for them, and whether the log says they took the node. */
export const member = (person: PublicKeyHex, role: 'edit' | 'view', seq: number, since: string, accepted = false) => ({ person, role, seq, since, accepted })
/** Ana in a roster of her room: its owner, who needs no accept. */
export const ANA_OWNS = member(keys.ana, 'edit', 0, OPENED_AT, true)
/** The roster a case expects of the bookshops room. */
export const rosterWith = (epoch: number, seq: number, ...members: Roster['members']): Roster => ({
  room: ROOM,
  node: NODE,
  owner: keys.ana,
  epoch,
  seq,
  members,
})
export const rosterCase = (name: string, says: string, controls: object[], expect: Roster | null, removals: DeviceRemoval[] = []): RosterVector => ({
  name,
  says,
  room: ROOM,
  controls,
  removals,
  expect,
})
export const AGAIN_AT = '2026-12-25T09:00:00Z'
/** Bea named again with view, as the node's key's statement number 5. */
export const beaNamedAgain = () => makeMemberGrant(seeds.bookshops, { person: keys.bea, role: 'view', seq: 5, at: at(AGAIN_AT) })

// What a link opens: the node with two rows.

export const SHELF = '019b4f2a-7c00-7000-8000-0000000000a1'
export const MAPS = '019b4f2a-7c00-7000-8000-0000000000a2'
const RELEASED = at('2026-12-27T10:00:00Z')
/** A block as a public release by `author` would sign it, without its signature. */
export const blockBy = (author: PublicKeyHex, id: string, content: string, children: string[] = []) =>
  publishedBlock({ id, author, content, children, createdAt: RELEASED, updatedAt: RELEASED, publishedAt: RELEASED })

/**
 * `value`'s canonical JSON compressed, the same bytes at every run: nothing is squeezed (level 0), and the tenth byte,
 * which names the system that compressed it, is 255 for none.
 */
export function packedAs(value: unknown): Uint8Array {
  const packed = gzipSync(typeof value === 'string' ? value : canonicalJson(value), { level: 0 })
  packed[9] = 255
  return packed
}
