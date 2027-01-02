// A record as this computer seals it and as it takes one
// (docs/plans/shared-node.md, D20, D21, D28, D29; docs/formats/shared-node.md).
// Sealing and signing are the identity's (`Actor`); the checks are
// `@aleph/identity`'s, run again here for every record whatever the relay
// checked, since the relay is never the authority.
//
// A member's Aleph applies a record only after five checks (D29):
//
//   1. the envelope's signature and its device's statement;
//   2. no removal of that device this computer knows;
//   3. a grant with `edit` for the author that stands at the record's place,
//      and the room's epoch there;
//   4. the digest of the sealed bytes;
//   5. every operation in an update belongs to the one Loro peer the record
//      names, and that peer belongs to the device that signed: the device
//      whose record first named it, in the relay's order.
//
// The first four are `checkRecord`'s, in its own order. The roster a record
// is held to is the one its room's control log gives at the record's place:
// the control documents the relay stored before it.
//
// A checkpoint's sealed bytes are a frame: four bytes, the length of a JSON
// head, big-endian; the head, `{ "v": 1, "peers": { "<peer>": "<device>" } }`,
// the device each Loro peer in the snapshot belongs to; then Loro's snapshot.
// A checkpoint is its maker's word for who wrote what before it, so a member
// who starts from one starts from its table.

import { checkControl, checkRecord, openFrom, rosterOf, sealFor, PassedChecks } from '@aleph/identity'
import type { DeviceRemoval, PublicKeyHex, RecordRefusal, RoomControl, Roster, SignedChange } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import type { HeardControl } from './node-store.js'
import { peersIn } from './shared-document.js'

/** Why this computer didn't apply a record: the record's own refusals, a peer that isn't the signer's, a checkpoint that doesn't read, or a content key it doesn't hold yet. */
type TakeRefusal = RecordRefusal | 'wrong-peer' | 'bad-checkpoint' | 'no-roster' | 'no-key'

/** A record that passed its checks: its bytes, and for a checkpoint the tables it carries, of peers and of the devices' persons. */
export type TakenRecord =
  | { ok: true; kind: 'update'; bytes: Uint8Array; author: PublicKeyHex; device: PublicKeyHex; peer: string }
  | {
      ok: true
      kind: 'checkpoint'
      bytes: Uint8Array
      author: PublicKeyHex
      device: PublicKeyHex
      peers: Record<string, PublicKeyHex>
      persons: Record<PublicKeyHex, PublicKeyHex>
    }
  | { ok: false; reason: TakeRefusal }

/** What a check of a record reads of its room on this computer. */
export interface RoomKnown {
  room: PublicKeyHex
  /** The control log as heard, in the relay's order. */
  controls: readonly HeardControl[]
  /** The content key of each epoch this computer holds. */
  keys: ReadonlyMap<number, Uint8Array>
  /** The device each Loro peer belongs to. */
  peers: Readonly<Record<string, PublicKeyHex>>
}

/**
 * The room's rosters, each worked out once: a roster at a record's place
 * reads a prefix of the control log, and most records share the last one.
 */
export class Rosters {
  private readonly held = new Map<string, Roster | null>()
  /** The signatures of the log that passed, so that a document more is checked alone. */
  private readonly passed = new PassedChecks()

  /** Forgets what was worked out: the log was set aside, and another takes its place. */
  clear(): void {
    this.held.clear()
  }

  /** The roster the first `count` documents of `controls` give, with the removals `known`. */
  private of(room: PublicKeyHex, controls: readonly HeardControl[], count: number, known: readonly DeviceRemoval[]): Roster | null {
    const key = `${count}:${known.map((removal) => removal.subject).join(',')}`
    const hit = this.held.get(key)
    if (hit !== undefined) return hit
    const roster = rosterOf(
      room,
      controls.slice(0, count).map((heard) => heard.control),
      { removals: known },
      this.passed,
    )
    if (this.held.size > 64) this.held.clear()
    this.held.set(key, roster)
    return roster
  }

  /** The roster at the place of record `n`: from the documents the relay stored before it (D24). */
  at(room: PublicKeyHex, controls: readonly HeardControl[], n: number, known: readonly DeviceRemoval[]): Roster | null {
    let count = 0
    while (count < controls.length && (controls[count]?.records ?? Infinity) < n) count++
    return this.of(room, controls, count, known)
  }

  /** The roster after every document heard. */
  now(room: PublicKeyHex, controls: readonly HeardControl[], known: readonly DeviceRemoval[]): Roster | null {
    return this.of(room, controls, controls.length, known)
  }

  /**
   * The roster after every document heard and the ones this computer signed that still wait for the relay: what its
   * person last said. The numbers of the node's key place a waiting statement among the others, so a removal that
   * waits holds over the grant the log gave.
   */
  said(room: PublicKeyHex, controls: readonly HeardControl[], waiting: readonly RoomControl[], known: readonly DeviceRemoval[]): Roster | null {
    if (waiting.length === 0) return this.now(room, controls, known)
    const key = `${controls.length}+${waiting.length}:${waiting.at(-1)?.sig ?? ''}:${known.map((removal) => removal.subject).join(',')}`
    const hit = this.held.get(key)
    if (hit !== undefined) return hit
    const roster = rosterOf(room, [...controls.map((heard) => heard.control), ...waiting], { removals: known }, this.passed)
    if (this.held.size > 64) this.held.clear()
    this.held.set(key, roster)
    return roster
  }
}

const HEAD_BYTES = 4
const PEER = /^(?:0|[1-9][0-9]{0,19})$/u
const KEY = /^[0-9a-f]{64}$/u

/**
 * A frame, as a checkpoint and a presence update travel inside their seal:
 * four bytes, the length of a head, big-endian; the head, JSON in UTF-8; then
 * the rest.
 */
export function headedFrame(head: unknown, rest: Uint8Array): Uint8Array {
  const text = Buffer.from(JSON.stringify(head), 'utf8')
  const frame = new Uint8Array(HEAD_BYTES + text.length + rest.length)
  new DataView(frame.buffer).setUint32(0, text.length, false)
  frame.set(text, HEAD_BYTES)
  frame.set(rest, HEAD_BYTES + text.length)
  return frame
}

/** A frame read: its head as parsed and the rest, or null for bytes that are no frame. Never throws. */
export function readHeadedFrame(frame: Uint8Array): { head: unknown; rest: Uint8Array } | null {
  if (frame.length < HEAD_BYTES) return null
  const length = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(0, false)
  if (length > frame.length - HEAD_BYTES) return null
  try {
    const head: unknown = JSON.parse(Buffer.from(frame.buffer, frame.byteOffset + HEAD_BYTES, length).toString('utf8'))
    return { head, rest: frame.subarray(HEAD_BYTES + length) }
  } catch {
    // why: a head that is no JSON is no frame's, and the bytes arrive from any member.
    return null
  }
}

/** A checkpoint's bytes before they are sealed: the device of each peer and the person of each device, then the snapshot. */
export function checkpointFrame(
  snapshot: Uint8Array,
  peers: Readonly<Record<string, PublicKeyHex>>,
  persons: Readonly<Record<PublicKeyHex, PublicKeyHex>> = {},
): Uint8Array {
  return headedFrame({ v: 1, peers, persons }, snapshot)
}

/** A table of a checkpoint's head, each name of the form `name` and each value a key; null for anything else. */
function tableOf(table: unknown, name: RegExp): Record<string, PublicKeyHex> | null {
  if (typeof table !== 'object' || table === null || Array.isArray(table)) return null
  const out: Record<string, PublicKeyHex> = {}
  for (const [key, value] of Object.entries(table)) {
    if (!name.test(key) || typeof value !== 'string' || !KEY.test(value)) return null
    out[key] = value
  }
  return out
}

/** A checkpoint's frame read: its snapshot and its tables, or null for bytes that are no frame. One written before the persons were kept names none. Never throws. */
export function readCheckpointFrame(
  frame: Uint8Array,
): { snapshot: Uint8Array; peers: Record<string, PublicKeyHex>; persons: Record<PublicKeyHex, PublicKeyHex> } | null {
  const read = readHeadedFrame(frame)
  if (read === null) return null
  const { head } = read
  if (typeof head !== 'object' || head === null || (head as { v?: unknown }).v !== 1) return null
  const { peers, persons = {} } = head as { peers?: unknown; persons?: unknown }
  const [devices, owners] = [tableOf(peers, PEER), tableOf(persons, KEY)]
  return devices === null || owners === null ? null : { snapshot: read.rest, peers: devices, persons: owners }
}

/**
 * Runs D29's checks on the record `n` of `known.room` and opens it. `roster`
 * is the room's at the record's place and `removals` what this computer knows
 * of the signer's devices. A record whose epoch's key this computer doesn't
 * hold yet answers `no-key`, once its other checks passed: it is kept for the
 * wrap that brings the key. Never throws.
 */
export function checkAndOpen(
  record: { envelope: unknown; sealed: Uint8Array },
  known: RoomKnown,
  roster: Roster | null,
  removals: readonly DeviceRemoval[],
): TakenRecord {
  if (roster === null) return { ok: false, reason: 'no-roster' }
  // The first four checks need no key, so a record that fails one is never kept waiting for a key.
  const opened = checkRecord(record.envelope, record.sealed, { removals, roster })
  if (!opened.ok) return opened
  const key = known.keys.get(opened.epoch)
  if (key === undefined) return { ok: false, reason: 'no-key' }
  let bytes: Uint8Array | null
  try {
    bytes = openFrom({ epochKey: key, room: roster.room, device: opened.device }, record.sealed)
  } catch {
    // why: a content key of another length opens nothing, and the key came from another member's wrap.
    bytes = null
  }
  if (bytes === null) return { ok: false, reason: 'bad-seal' }
  const { author, device } = opened
  if (opened.kind === 'checkpoint') {
    const frame = readCheckpointFrame(bytes)
    return frame === null
      ? { ok: false, reason: 'bad-checkpoint' }
      : { ok: true, kind: 'checkpoint', bytes: frame.snapshot, author, device, peers: frame.peers, persons: frame.persons }
  }
  const owner = known.peers[opened.peer]
  if (owner !== undefined && owner !== device) return { ok: false, reason: 'wrong-peer' }
  const peers = peersIn(bytes)
  if (peers === null || peers.some((peer) => peer !== opened.peer)) return { ok: false, reason: 'wrong-peer' }
  return { ok: true, kind: 'update', bytes, author, device, peer: opened.peer }
}

/** What a record is sealed from: the room, its epoch, whose operations, and the bytes. */
export interface Outgoing {
  room: PublicKeyHex
  epoch: number
  kind: 'update' | 'checkpoint'
  peer: string
  bytes: Uint8Array
}

/** One record of this computer's, sealed under `epochKey` and signed by its device, as a `put-record` carries it. */
export async function sealRecord(actor: Actor, out: Outgoing, epochKey: Uint8Array): Promise<{ envelope: SignedChange; bytes: string; size: number }> {
  const { signed, sealed } = await actor.sealChange(
    { room: out.room, author: actor.person, epoch: out.epoch, kind: out.kind, peer: out.peer, bytes: out.bytes },
    epochKey,
  )
  return { envelope: signed, bytes: Buffer.from(sealed).toString('base64'), size: sealed.length }
}

/** Presence sealed by this device as a record's bytes are (D18), as base64. */
export function sealPresence(place: { room: PublicKeyHex; device: PublicKeyHex; epochKey: Uint8Array }, bytes: Uint8Array): string {
  return Buffer.from(sealFor(place, bytes)).toString('base64')
}

/** Presence another device sealed, opened under that device's key for the room and epoch; null when it doesn't open. Never throws. */
export function openPresence(place: { room: PublicKeyHex; device: PublicKeyHex; epochKey: Uint8Array }, sealed: string): Uint8Array | null {
  try {
    return openFrom(place, new Uint8Array(Buffer.from(sealed, 'base64')))
  } catch {
    // why: a device or a key out of form opens nothing, and the message arrives from the relay.
    return null
  }
}

/**
 * Whether `control` is one of `room`'s control documents, as `checkControl` answers it, for a document the relay handed
 * over. A join by the link counts after the computer that signed it was removed, as the roster counts it (`rosterOf`).
 */
export function controlOf(control: unknown, room: PublicKeyHex, removals: readonly DeviceRemoval[]): ReturnType<typeof checkControl> {
  const joins = typeof control === 'object' && control !== null && 'join' in control
  return checkControl(control, room, { removals: joins ? [] : removals })
}
