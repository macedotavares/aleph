import { hkdfSync, randomBytes } from 'node:crypto'
import type { ChangeCheck, DeviceRemoval, OpenedRecord, PublicKeyHex, RecordCheck, Roster, SignedChange, SignerProof } from '@aleph/shared'
import { BOX_KEY_BYTES, NONCE_BYTES, openWith, sealWith } from './box.js'
import { checkSignedChange, signChange } from './change.js'
import { publicKeyOf } from './keys.js'
import { isPeer, isPublicKey, isRecord } from './shapes.js'
import { placeRefusal, type PlaceRefusal } from './roster-value.js'

// A shared node's record (docs/formats/shared-node.md, D20 and D21): Loro's bytes sealed under
// the room's content key for one epoch, in N2's change envelope, whose digest is of the sealed
// bytes. The relay checks a record without its key (`checkRecord`), and every member checks it
// again and opens it (`openChange`).

/** The bytes of a content key. */
export const EPOCH_KEY_BYTES = BOX_KEY_BYTES
const SEAL_INFO = Buffer.from('aleph-seal-v1', 'utf8')

/** A new content key for an epoch: 32 random bytes from the system's generator. */
export function newEpochKey(): Uint8Array {
  return new Uint8Array(randomBytes(EPOCH_KEY_BYTES))
}

/** Where a seal is made: the epoch's content key, the room, and the device that seals. */
export interface SealPlace {
  epochKey: Uint8Array
  room: PublicKeyHex
  device: PublicKeyHex
}

/**
 * The key one device seals under in one room and epoch (D21): HKDF-SHA256 of the epoch's
 * content key, salted with the room's 32 bytes, for the info `aleph-seal-v1` followed by the
 * device's 32 bytes. A key of each device's own keeps two devices from ever sharing a nonce
 * space, and a record re-signed by another device no longer opens.
 */
function deviceKey({ epochKey, room, device }: SealPlace): Uint8Array {
  if (!(epochKey instanceof Uint8Array) || epochKey.length !== EPOCH_KEY_BYTES) throw new Error(`A content key is ${EPOCH_KEY_BYTES} bytes.`)
  if (!isPublicKey(room) || !isPublicKey(device)) throw new Error('A room and a device are 64 lowercase hex characters.')
  return new Uint8Array(hkdfSync('sha256', epochKey, Buffer.from(room, 'hex'), Buffer.concat([SEAL_INFO, Buffer.from(device, 'hex')]), BOX_KEY_BYTES))
}

/** `sealFor` with its nonce given: `sealChangeWith` gives the vectors' fixed one. */
function sealForWith(place: SealPlace, bytes: Uint8Array, nonce: Uint8Array): Uint8Array {
  const key = deviceKey(place)
  try {
    return sealWith(key, nonce, bytes)
  } finally {
    key.fill(0)
  }
}

/**
 * `bytes` sealed by `place.device` (D21): AES-256-GCM under the device's key, with 12 random
 * bytes of nonce. The result is the nonce, the ciphertext and the tag. A record's bytes and a
 * presence update (D18) are sealed alike.
 */
export function sealFor(place: SealPlace, bytes: Uint8Array): Uint8Array {
  return sealForWith(place, bytes, new Uint8Array(randomBytes(NONCE_BYTES)))
}

/** The bytes `sealFor` sealed at `place`, or null when they don't open there. Throws only for a place that isn't one. */
export function openFrom(place: SealPlace, sealed: unknown): Uint8Array | null {
  const key = deviceKey(place)
  try {
    return openWith(key, sealed)
  } finally {
    key.fill(0)
  }
}

/** What a member's device sends as one record: whose operations, for which room and epoch, of which kind, from which Loro peer. */
export interface RecordInput {
  room: PublicKeyHex
  author: PublicKeyHex
  epoch: number
  kind: 'update' | 'checkpoint'
  peer: string
  bytes: Uint8Array
}

/** `sealChange` with the seal's nonce given, for the vectors. Exported from no index. */
export function sealChangeWith(
  input: RecordInput,
  epochKey: Uint8Array,
  deviceSeed: Uint8Array,
  signer: SignerProof,
  nonce: Uint8Array,
): { signed: SignedChange; sealed: Uint8Array } {
  const { room, author, epoch, kind, peer, bytes } = input
  if (!isPeer(peer)) throw new Error('sealChange: a peer is a 64-bit number in decimal.')
  const sealed = sealForWith({ epochKey, room, device: publicKeyOf(deviceSeed) }, bytes, nonce)
  return { signed: signChange({ room, author, bytes: sealed, epoch, kind, peer }, deviceSeed, signer), sealed }
}

/**
 * One record (D20, D21): `bytes` sealed by the device of `deviceSeed` under its key for the
 * room and `epochKey`, and N2's envelope of the sealed bytes, with `epoch`, `kind` and `peer`.
 * Throws as `signChange` throws, so a seed that isn't the proof's device, or an author who
 * isn't the proof's person, is caught on the author's side.
 */
export function sealChange(
  input: RecordInput,
  epochKey: Uint8Array,
  deviceSeed: Uint8Array,
  signer: SignerProof,
): { signed: SignedChange; sealed: Uint8Array } {
  return sealChangeWith(input, epochKey, deviceSeed, signer, new Uint8Array(randomBytes(NONCE_BYTES)))
}

/** What a member knows when it checks a record: the removals of the authors' devices, and the room's roster at the record's place. */
export interface RecordKnown {
  removals: readonly DeviceRemoval[]
  roster: Roster
}

/**
 * Whether `signed` is a record of `sealed` that the room takes at the place `known.roster`
 * describes (D29). It needs no key, so the relay asks it before it stores a record. The checks
 * run in this order, and the first that fails gives the answer:
 * 1. N2's `checkSignedChange` of the sealed bytes, with `known.removals`, and its reason as it is;
 * 2. the body carries `epoch`, `kind` and `peer` (`malformed`);
 * 3. its room is the roster's (`wrong-room`);
 * 4. its author is on the roster (`not-member`) with `edit` (`not-editor`);
 * 5. its epoch is the roster's: older is `stale-epoch` (D27), newer is `unknown-epoch`.
 * The fifth of D29's checks, that every operation belongs to the peer the record names, reads
 * Loro's bytes and is the member's app's. Never throws for any `signed`.
 */
export function checkRecord(signed: unknown, sealed: Uint8Array, known: RecordKnown): RecordCheck {
  const check = checkSignedChange(signed, sealed, known)
  if (!check.ok) return check
  // The check has held the envelope to its shape, and the three fields to their forms where they are given.
  const change = isRecord(signed) && isRecord(signed.change) ? signed.change : {}
  const { room, epoch, kind, peer } = change
  if (typeof epoch !== 'number' || (kind !== 'update' && kind !== 'checkpoint') || typeof peer !== 'string') return { ok: false, reason: 'malformed' }
  const reason = placeRefusal({ room, epoch, author: check.author }, known.roster)
  return reason === null ? { ok: true, author: check.author, device: check.device, epoch, kind, peer } : { ok: false, reason }
}

/** What a device seals as a reading copy: whose it is, for which room and epoch, and its bytes. */
export type ReadingInput = Pick<RecordInput, 'room' | 'author' | 'epoch' | 'bytes'>

/** The bytes of a reading copy sealed by the device of `deviceSeed`, and their envelope: a record's, with the kind `reading` and no peer. `nonce` is given for the vectors alone. */
export function sealReading(
  input: ReadingInput,
  epochKey: Uint8Array,
  deviceSeed: Uint8Array,
  signer: SignerProof,
  nonce: Uint8Array = new Uint8Array(randomBytes(NONCE_BYTES)),
): { signed: SignedChange; sealed: Uint8Array } {
  const { room, author, epoch, bytes } = input
  const sealed = sealForWith({ epochKey, room, device: publicKeyOf(deviceSeed) }, bytes, nonce)
  return { signed: signChange({ room, author, bytes: sealed, epoch, kind: 'reading' }, deviceSeed, signer), sealed }
}

/**
 * Whether `signed` is the envelope of a reading copy, `sealed`, that the room takes now (docs/formats/shared-node.md,
 * The reading copy). The checks are a record's, in its order, with the kind `reading` and no peer: so a copy is never
 * taken for a record, nor a record for a copy. Never throws for any `signed`.
 */
export function checkReading(signed: unknown, sealed: Uint8Array, known: RecordKnown): ChangeCheck | { ok: false; reason: PlaceRefusal } {
  const check = checkSignedChange(signed, sealed, known)
  if (!check.ok) return check
  const change = isRecord(signed) && isRecord(signed.change) ? signed.change : {}
  if (change.kind !== 'reading' || change.peer !== undefined || typeof change.epoch !== 'number') return { ok: false, reason: 'malformed' }
  const reason = placeRefusal({ room: change.room, epoch: change.epoch, author: check.author }, known.roster)
  return reason === null ? check : { ok: false, reason }
}

/**
 * The bytes of a record, after every check of `checkRecord`, opened with `epochKey`, the
 * content key of the record's epoch, under the key of the device that signed it. A seal that
 * doesn't open (another epoch's key, a byte changed, bytes another device sealed) answers
 * `bad-seal`. Never throws for any `signed` or `sealed`.
 */
export function openChange(signed: unknown, sealed: Uint8Array, epochKey: Uint8Array, known: RecordKnown): OpenedRecord {
  const check = checkRecord(signed, sealed, known)
  if (!check.ok) return check
  let bytes: Uint8Array | null
  try {
    bytes = openFrom({ epochKey, room: known.roster.room, device: check.device }, sealed)
  } catch {
    // why: a content key of another length opens nothing, and the caller's store may hold one.
    bytes = null
  }
  if (bytes === null) return { ok: false, reason: 'bad-seal' }
  return { ...check, bytes }
}
