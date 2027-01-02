// A room's control log read in a browser: each document checked with the browser's cryptography, as `checkControl` checks
// it in the app, and the roster of those that pass, by the app's own rules (`roster-value.ts`).

import {
  LINK_JOIN_KEY_PURPOSE,
  NODE_AUDIENCE_PURPOSE,
  roomControlProblems,
  ROOM_OPEN_PURPOSE,
  type LinkJoin,
  type NodeAudienceDoc,
  type PublicKeyHex,
  type RoomControl,
  type RoomOpen,
  type Roster,
  type SignerProof,
} from '@aleph/shared'
import { canonicalJson } from '../canonical-json.js'
import { deviceSigned, roomNamed } from '../control-parts.js'
import { rosterFrom } from '../roster-value.js'
import { isRecord } from '../signing-bytes.js'
import { toHex } from './bytes.js'
import { sha256 } from './seals.js'
import { personWhoSigned, signedByIssuer, verifies, type Removed } from './signatures.js'

const isJoin = (doc: RoomControl): doc is LinkJoin => 'join' in doc
const isAudience = (doc: RoomControl): doc is NodeAudienceDoc => 'purpose' in doc && doc.purpose === NODE_AUDIENCE_PURPOSE

/** Whether `doc` is one of `room`'s control documents, signed by whoever may sign it. */
async function passes(doc: unknown, room: PublicKeyHex, removed: Removed): Promise<boolean> {
  if (!isRecord(doc) || roomNamed(doc) !== room || roomControlProblems(doc, room).length > 0) return false
  const byDevice = deviceSigned(doc)
  if (byDevice === null) return signedByIssuer(doc as object as RoomOpen)
  const { body, purpose, forPerson } = byDevice
  // why: a join stays valid when the computer that signed it is removed later, as the app's roster reads it.
  const known = doc['join'] === undefined ? removed : new Set<string>()
  const person = await personWhoSigned({ purpose, body, sig: String(doc['sig']), signer: doc['signer'] as SignerProof }, known)
  return person !== null && (!forPerson || body['person'] === person)
}

/** The joins that carry the signature of the link of an audience with their turn, each with that link. */
async function linksOfJoins(docs: readonly RoomControl[]): Promise<ReadonlySet<string>> {
  const audiences = docs.filter(isAudience)
  const pairs = docs
    .filter(isJoin)
    .flatMap((join) => audiences.flatMap(({ turn, link }) => (link !== undefined && turn === join.join.turn ? [{ join, link: link.public }] : [])))
  const held = await Promise.all(
    pairs.map(async ({ join, link }) => ((await verifies(link, LINK_JOIN_KEY_PURPOSE, join.join, join.link_sig)) ? [`${join.link_sig} ${link}`] : [])),
  )
  return new Set(held.flat())
}

/** The roster `controls`, a room's log in its order, gives: null where its first document is no open of `room`. */
export async function rosterIn(room: PublicKeyHex, controls: readonly unknown[], removed: Removed): Promise<Roster | null> {
  const passed = await Promise.all(controls.map((doc) => passes(doc, room, removed)))
  const isOpen = (doc: unknown): boolean => isRecord(doc) && doc['purpose'] === ROOM_OPEN_PURPOSE
  const [first] = controls
  if (passed[0] !== true || !isOpen(first)) return null
  const docs = controls.filter((doc, i): doc is RoomControl => i > 0 && passed[i] === true && !isOpen(doc))
  const [links, digests] = await Promise.all([
    linksOfJoins(docs),
    Promise.all(docs.filter(isAudience).map(async (doc) => [doc, toHex(await sha256(new TextEncoder().encode(canonicalJson(doc))))] as const)),
  ])
  const digestOf = new Map<NodeAudienceDoc, string>(digests)
  return rosterFrom(first as RoomOpen, docs, {
    hasLink: (join, link) => links.has(`${join.link_sig} ${link}`),
    digestOf: (doc) => digestOf.get(doc) ?? '',
  })
}
