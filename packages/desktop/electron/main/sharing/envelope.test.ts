// What this computer does with a record before it applies it
// (docs/plans/shared-node.md, D29): each of the five checks refuses what
// it is there to refuse, whatever the relay let through, and a record that
// passes them all gives its bytes.

import { describe, expect, it } from 'vitest'
import { makeMemberGrant, makeMemberRemoval, makeRemoval, makeRoomOpen, sealChange } from '@aleph/identity'
import type { PublicKeyHex, RoomControl, SignedChange } from '@aleph/shared'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop, cai, caiLaptop, tripPlan, type Device } from '../../../../relay/src/test-support/parties.js'
import { loro } from '../document/loro.js'
import { checkAndOpen, checkpointFrame, headedFrame, openPresence, readCheckpointFrame, Rosters, sealPresence, sealRecord, type RoomKnown } from './envelope.js'
import type { HeardControl } from './node-store.js'
import { testActor } from './test-support.js'

const AT = Date.parse('2026-12-26T10:00:00Z')
const NODE = '019b5a10-0000-7000-8000-00000000d001'
const ROOM = tripPlan.key
const KEY = new Uint8Array(32).fill(7)
const OTHER_KEY = new Uint8Array(32).fill(9)

/** The room's log: Ana opens it, Bea may edit, and Cai may view, the last stored after record 3. */
const CONTROLS: HeardControl[] = (
  [
    [0, makeRoomOpen(tripPlan.seed, { owner: ana.key, node: NODE, at: AT })],
    [0, makeMemberGrant(tripPlan.seed, { person: bea.key, role: 'edit', seq: 1, at: AT + 60_000 })],
    [3, makeMemberGrant(tripPlan.seed, { person: cai.key, role: 'view', seq: 2, at: AT + 120_000 })],
  ] as Array<[number, RoomControl]>
).map(([records, control], at) => ({ n: at + 1, records, control }))

const known = (more: Partial<RoomKnown> = {}): RoomKnown => ({ room: ROOM, controls: CONTROLS, keys: new Map([[0, KEY]]), peers: {}, ...more })
const rosters = new Rosters()
const rosterAt = (n: number, controls: readonly HeardControl[] = CONTROLS) => rosters.at(ROOM, controls, n, [])

/** An update of one Loro peer's making: a word typed into a new text. */
function updateOf(peer: bigint, words = 'Book the ferry'): Uint8Array {
  const doc = new loro.LoroDoc()
  doc.setPeerId(peer)
  doc.getText('text').insert(0, words)
  doc.commit()
  const bytes = doc.export({ mode: 'update' })
  doc.free()
  return bytes
}

interface Sealed {
  envelope: SignedChange
  sealed: Uint8Array
}

function record(
  device: Device,
  bytes: Uint8Array,
  more: { peer?: string; epoch?: number; key?: Uint8Array; kind?: 'update' | 'checkpoint'; room?: PublicKeyHex } = {},
): Sealed {
  const input = {
    room: more.room ?? ROOM,
    author: device.person,
    epoch: more.epoch ?? 0,
    kind: more.kind ?? ('update' as const),
    peer: more.peer ?? '5',
    bytes,
  }
  const { signed, sealed } = sealChange(input, more.key ?? KEY, device.seed, device.proof)
  return { envelope: signed, sealed }
}

const reasonOf = (made: Sealed, at = 4, room = known(), removals: Parameters<typeof checkAndOpen>[3] = []): string => {
  const taken = checkAndOpen(made, room, rosterAt(at, room.controls), removals)
  return taken.ok ? 'taken' : taken.reason
}

describe('a record that passes every check', () => {
  it('gives its bytes, its author, its device and its peer', () => {
    const bytes = updateOf(5n)
    const taken = checkAndOpen(record(beaLaptop, bytes), known(), rosterAt(4), [])
    expect(taken).toEqual({ ok: true, kind: 'update', bytes, author: bea.key, device: beaLaptop.key, peer: '5' })
  })

  it('is what `sealRecord` makes from this computer’s actor', async () => {
    const bytes = updateOf(5n)
    const made = await sealRecord(testActor(ana, anaDesktop, 'Ana Lima'), { room: ROOM, epoch: 0, kind: 'update', peer: '5', bytes }, KEY)
    const sealed = new Uint8Array(Buffer.from(made.bytes, 'base64'))
    expect(made.size).toBe(sealed.length)
    expect(checkAndOpen({ envelope: made.envelope, sealed }, known(), rosterAt(1), [])).toMatchObject({ ok: true, author: ana.key, device: anaDesktop.key })
    // The relay stores what it can't read: the sealed bytes hold none of the words.
    expect(Buffer.from(sealed).includes(Buffer.from('Book the ferry'))).toBe(false)
  })
})

describe('check 1: the signature and the device’s statement', () => {
  it('refuses an envelope whose signature was changed', () => {
    const made = record(beaLaptop, updateOf(5n))
    const flipped = made.envelope.sig.startsWith('0') ? `1${made.envelope.sig.slice(1)}` : `0${made.envelope.sig.slice(1)}`
    expect(reasonOf({ ...made, envelope: { ...made.envelope, sig: flipped } })).toBe('bad-signature')
  })

  it('refuses a device that signs with a statement for another device', () => {
    const made = record(beaLaptop, updateOf(5n))
    expect(reasonOf({ ...made, envelope: { ...made.envelope, signer: { ...made.envelope.signer, statement: caiLaptop.proof.statement } } })).toBe(
      'wrong-device',
    )
  })

  it('refuses a record that names an author its device doesn’t sign for', () => {
    const made = record(beaLaptop, updateOf(5n))
    expect(reasonOf({ ...made, envelope: { ...made.envelope, change: { ...made.envelope.change, author: ana.key } } })).not.toBe('taken')
  })

  it('refuses what is no envelope at all', () => {
    expect(reasonOf({ envelope: {} as SignedChange, sealed: new Uint8Array(8) })).toBe('malformed')
  })
})

describe('check 2: a removed device', () => {
  it('refuses every record of a device this computer knows was removed', () => {
    const removal = makeRemoval(bea.seed, beaLaptop.key, AT + 30_000)
    expect(reasonOf(record(beaLaptop, updateOf(5n)), 4, known(), [removal])).toBe('removed')
    // A removal of another device changes nothing.
    expect(reasonOf(record(beaLaptop, updateOf(5n)), 4, known(), [makeRemoval(ana.seed, anaLaptop.key, AT)])).toBe('taken')
  })
})

describe('check 3: a grant with edit at the record’s place, and the room’s epoch', () => {
  it('refuses a person who is no member', () => {
    expect(reasonOf(record(caiLaptop, updateOf(5n)), 2)).toBe('not-member')
  })

  it('refuses a member who can only view', () => {
    expect(reasonOf(record(caiLaptop, updateOf(5n)), 4)).toBe('not-editor')
  })

  it('reads the roster where the record stands: a grant the relay stored later doesn’t reach back', () => {
    // Cai's grant was stored after record 3: record 3 is a stranger's, record 4 a viewer's.
    expect(reasonOf(record(caiLaptop, updateOf(5n)), 3)).toBe('not-member')
    expect(reasonOf(record(caiLaptop, updateOf(5n)), 4)).toBe('not-editor')
  })

  it('refuses a member the node’s key removed before the record’s place', () => {
    const controls = [...CONTROLS, { n: 4, records: 5, control: makeMemberRemoval(tripPlan.seed, { person: bea.key, seq: 3, at: AT + 180_000 }) }]
    expect(reasonOf(record(beaLaptop, updateOf(5n)), 5, known({ controls }))).toBe('taken')
    expect(reasonOf(record(beaLaptop, updateOf(5n)), 6, known({ controls }))).toBe('not-member')
  })

  it('refuses a record sealed for another epoch than the room’s', () => {
    expect(reasonOf(record(beaLaptop, updateOf(5n), { epoch: 1 }))).toBe('unknown-epoch')
  })

  it('refuses a record of another room', () => {
    expect(reasonOf(record(beaLaptop, updateOf(5n), { room: ana.key }))).toBe('wrong-room')
  })

  it('refuses every record while the room’s open is not known', () => {
    expect(reasonOf(record(beaLaptop, updateOf(5n)), 4, known({ controls: [] }))).toBe('no-roster')
  })
})

describe('check 4: the digest of the sealed bytes', () => {
  it('refuses sealed bytes that are not the ones the envelope was signed over', () => {
    const made = record(beaLaptop, updateOf(5n))
    const changed = new Uint8Array(made.sealed)
    changed[changed.length - 1] = (changed[changed.length - 1] ?? 0) ^ 1
    expect(reasonOf({ ...made, sealed: changed })).toBe('bad-digest')
    expect(reasonOf({ ...made, sealed: record(beaLaptop, updateOf(6n)).sealed })).toBe('bad-digest')
  })

  it('refuses bytes sealed under another key, and keeps a record whose key hasn’t come yet', () => {
    expect(reasonOf(record(beaLaptop, updateOf(5n), { key: OTHER_KEY }))).toBe('bad-seal')
    expect(reasonOf(record(beaLaptop, updateOf(5n)), 4, known({ keys: new Map() }))).toBe('no-key')
    // A record that fails an earlier check is never kept for a key.
    expect(reasonOf(record(caiLaptop, updateOf(5n)), 4, known({ keys: new Map() }))).toBe('not-editor')
  })
})

describe('check 5: every operation belongs to the peer the record names', () => {
  it('refuses an update that holds another peer’s operations', () => {
    expect(reasonOf(record(beaLaptop, updateOf(6n), { peer: '5' }))).toBe('wrong-peer')
  })

  it('refuses an update that holds two peers’ operations, one of them the peer it names', () => {
    const doc = new loro.LoroDoc()
    doc.import(updateOf(5n))
    doc.import(updateOf(6n, 'Pack the maps'))
    const both = doc.export({ mode: 'update' })
    doc.free()
    expect(reasonOf(record(beaLaptop, both, { peer: '5' }))).toBe('wrong-peer')
  })

  it('refuses a peer that another device’s record named first', () => {
    const peers = { '5': anaDesktop.key }
    expect(reasonOf(record(beaLaptop, updateOf(5n)), 4, known({ peers }))).toBe('wrong-peer')
    expect(reasonOf(record(anaDesktop, updateOf(5n)), 4, known({ peers }))).toBe('taken')
  })

  it('refuses bytes that are no update of Loro’s', () => {
    expect(reasonOf(record(beaLaptop, new Uint8Array([1, 2, 3, 4])))).toBe('wrong-peer')
  })
})

describe('a checkpoint', () => {
  const peers = { '5': beaLaptop.key, '6': anaDesktop.key }

  const persons = { [beaLaptop.key]: bea.key, [anaDesktop.key]: ana.key }

  it('carries the device of each Loro peer in its snapshot and the person of each device, and gives all back', () => {
    const snapshot = updateOf(5n)
    const taken = checkAndOpen(record(beaLaptop, checkpointFrame(snapshot, peers, persons), { kind: 'checkpoint' }), known(), rosterAt(4), [])
    expect(taken).toEqual({ ok: true, kind: 'checkpoint', bytes: snapshot, author: bea.key, device: beaLaptop.key, peers, persons })
  })

  it('names no person where the one who wrote it named none', () => {
    expect(readCheckpointFrame(headedFrame({ v: 1, peers }, new Uint8Array()))).toMatchObject({ peers, persons: {} })
  })

  it('is refused when its bytes are no frame', () => {
    expect(reasonOf(record(beaLaptop, new Uint8Array([0, 0]), { kind: 'checkpoint' }))).toBe('bad-checkpoint')
    expect(reasonOf(record(beaLaptop, new Uint8Array([0, 0, 0, 9, 1]), { kind: 'checkpoint' }))).toBe('bad-checkpoint')
    expect(readCheckpointFrame(checkpointFrame(new Uint8Array(), { 'not a peer': beaLaptop.key }))).toBeNull()
    expect(readCheckpointFrame(checkpointFrame(new Uint8Array(), { '5': 'not a key' }))).toBeNull()
    expect(readCheckpointFrame(checkpointFrame(new Uint8Array(), peers, { [beaLaptop.key]: 'not a key' }))).toBeNull()
  })

  it('is held to the first four checks as an update is', () => {
    expect(reasonOf(record(caiLaptop, checkpointFrame(updateOf(5n), peers), { kind: 'checkpoint' }), 4)).toBe('not-editor')
  })
})

describe('presence', () => {
  it('opens under the sending device’s key for the room and the epoch, and under no other', () => {
    const bytes = new Uint8Array([1, 2, 3])
    const sealed = sealPresence({ room: ROOM, device: beaLaptop.key, epochKey: KEY }, bytes)
    expect(openPresence({ room: ROOM, device: beaLaptop.key, epochKey: KEY }, sealed)).toEqual(bytes)
    expect(openPresence({ room: ROOM, device: anaDesktop.key, epochKey: KEY }, sealed)).toBeNull()
    expect(openPresence({ room: ROOM, device: beaLaptop.key, epochKey: OTHER_KEY }, sealed)).toBeNull()
    expect(openPresence({ room: ROOM, device: beaLaptop.key, epochKey: KEY }, 'not sealed')).toBeNull()
  })
})
