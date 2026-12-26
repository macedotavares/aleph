// The Loro port's conformance (M6, docs/plans/m6-phone-peer.md, step 5): one
// script that makes documents, writes records and lists as the document's own
// writers shape them (`document/translator.ts`), moves list entries, exports
// and imports between peers, diffs versions, and returns every answer as
// JSON. It reaches Loro as the engine does, through `document/loro.ts`: in
// Node that is loro-crdt 1.17.1, and in the phone's bundle the port
// (`ports/loro.ts`) over the host's loro-swift 1.17.1. `pnpm phone:host-test`
// runs it both ways and fails on the first answer that differs.
//
// Exported bytes are not compared as bytes: each side reads the other's
// (`conformanceImport`), and the values read are compared. An object's keys
// are compared in order of their names: loro-crdt gives them in its hash
// map's order, which differs even between a document and its own snapshot,
// so no reader relies on it (`recordHash` and `same` sort them).

import type { DocumentEntry, DocumentField } from '@aleph/shared'
import { nameChanges, noNames } from '../document/applier.js'
import { listIn, recordIn, rowsIn } from '../document/doc-read.js'
import { loro, type Loro } from '../document/loro.js'
import { SETTINGS, type BlockRecord, type SettingsTable } from '../document/reader.js'
import { listOf, setList, writeRecord, writeSettings } from '../document/translator.js'

/** One answer: what was asked, and what came back in a form JSON holds, a throw among them. */
export interface Case {
  name: string
  value: unknown
}

/** The blob of numbers alone, which the host test compares byte for byte. */
export const NUMBERS = 'numbers'

/** A run's answers, and the bytes it exported for the other side to read, as hex. */
export interface Run {
  cases: Case[]
  blobs: Record<string, string>
}

const HEX = '0123456789abcdef'

function hex(bytes: Uint8Array): string {
  let out = ''
  for (const b of bytes) out += (HEX[b >> 4] ?? '') + (HEX[b & 15] ?? '')
  return out
}

function unhex(text: string): Uint8Array {
  const out = new Uint8Array(text.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16)
  return out
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** A container's handle, told by its shape on both sides: an id and `free`. */
function containerId(v: object): string | null {
  const id: unknown = Reflect.get(v, 'id')
  return typeof id === 'string' && id.startsWith('cid:') && typeof Reflect.get(v, 'free') === 'function' ? id : null
}

/** A value that is no object, in a form JSON holds: a number JSON can't hold marked. */
function describedScalar(v: unknown): unknown {
  if (v === undefined) return { $: 'undefined' }
  if (typeof v === 'number') return Object.is(v, -0) ? { $: '-0' } : Number.isFinite(v) ? v : { $: String(v) }
  if (typeof v === 'bigint') return { $: 'bigint', value: String(v) }
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v
  return { $: typeof v }
}

/** An operation's id, as frontiers list them. */
const isOpId = (v: unknown): boolean => isObject(v) && typeof v['peer'] === 'string' && typeof v['counter'] === 'number' && Object.keys(v).length === 2

/** One container's change of a diff, `[id, diff]`. */
const isChange = (v: unknown): boolean => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && v[0].startsWith('cid:')

/**
 * Frontiers and a diff's changes, which Loro lists in its hash maps' order:
 * loro-crdt and loro-swift build those maps apart, so they list one set in
 * two orders. The engine reads both as sets (`versionKey` sorts frontiers,
 * `nameChanges` gathers names into sets), so they are compared as sets.
 */
function isSet(v: unknown[]): boolean {
  return v.length > 1 && (v.every(isOpId) || v.every(isChange))
}

/** A value in a form JSON holds and both sides write alike: numbers JSON can't hold, bytes, Maps, Sets and handles marked. */
function described(v: unknown): unknown {
  if (typeof v !== 'object' || v === null) return describedScalar(v)
  if (v instanceof Uint8Array) return { $: 'bytes', hex: hex(v) }
  if (Array.isArray(v)) return isSet(v) ? { $: 'unordered', of: sorted(Array.from(v as unknown[], described)) } : Array.from(v as unknown[], described)
  if (v instanceof Map) return { $: 'Map', entries: sorted([...v].map(([k, x]) => [described(k), described(x)])) }
  if (v instanceof Set) return { $: 'Set', values: sorted([...v].map(described)) }
  const id = containerId(v)
  if (id !== null) return { $: 'container', id }
  const toJSON: unknown = Reflect.get(v, 'toJSON')
  if (typeof toJSON === 'function' && typeof Reflect.get(v, 'get') === 'function') return { $: 'version', of: described(toJSON.call(v)) }
  const o = v as Record<string, unknown>
  return Object.fromEntries(
    Object.keys(o)
      .sort()
      .map((k) => [k, described(o[k])]),
  )
}

const sorted = <T>(xs: T[]): T[] => xs.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0))

/** A throw as loro-crdt makes it: a string for Loro's own errors, an Error for the library's. */
function thrown(e: unknown): unknown {
  if (typeof e === 'string') return { $: 'throws', kind: 'string', message: e }
  if (e instanceof Error) return { $: 'throws', kind: e.name, message: e.message }
  return { $: 'throws', kind: typeof e, value: described(e) }
}

/** The cases of one run, each asked once and answered or thrown. */
class Cases {
  readonly list: Case[] = []
  readonly blobs: Record<string, string> = {}

  ask(name: string, fn: () => unknown): void {
    let value: unknown
    try {
      value = described(fn())
    } catch (e) {
      // why: a throw is an answer too, compared as the others are.
      value = thrown(e)
    }
    this.list.push({ name, value })
  }

  /** Exported bytes: kept for the other side to read, and answered by their length alone. */
  blob(name: string, fn: () => Uint8Array): Uint8Array | null {
    try {
      const bytes = fn()
      this.blobs[name] = hex(bytes)
      this.list.push({ name: `${name} (bytes)`, value: { $: 'blob', made: bytes instanceof Uint8Array } })
      return bytes
    } catch (e) {
      // why: a throw is an answer too, compared as the others are.
      this.list.push({ name: `${name} (bytes)`, value: thrown(e) })
      return null
    }
  }
}

/** Values to write, of every kind loro-crdt takes and some it turns into others. */
function values(): Array<[string, unknown]> {
  return [
    ['text', 'a row'],
    ['empty text', ''],
    ['text beyond Latin', 'Ω ünïcode 🤝 中文'],
    ['text with a NUL', 'before\u0000after'],
    ['a whole number', 42],
    ['a negative number', -7],
    ['zero', 0],
    ['negative zero', -0],
    ['a fraction', 1.5],
    ['the smallest double', 5e-324],
    ['past 2^53', 2 ** 53 + 2],
    ['past 2^63', 2 ** 64],
    ['below -2^63', -(2 ** 64)],
    ['a huge double', 1e300],
    ['NaN', NaN],
    ['infinity', Infinity],
    ['negative infinity', -Infinity],
    ['true', true],
    ['false', false],
    ['null', null],
    ['undefined', undefined],
    ['bytes', new Uint8Array([0, 1, 127, 128, 254, 255])],
    ['no bytes', new Uint8Array(0)],
    ['a view of bytes', new Uint8Array([9, 8, 7, 6]).subarray(1, 3)],
    ['a list', [1, 'two', null, [3, [4]], { five: 5 }]],
    ['a list with a hole', [1, , 3]], // eslint-disable-line no-sparse-arrays -- a hole is a value loro-crdt writes, as null
    ['an entry', { b: 'row', r: 1, from: 'parent', o: 'origin', t: 1767225600000, p: 'device' }],
    ['a field', { v: ['text', { ref: 'node', label: 'Label' }], o: 2 }],
    ['an object of many keys', Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${String((i * 7) % 20)}`, i]))],
    ['an empty object', {}],
    ['other typed arrays', new Int8Array([1, -1])],
    ['clamped bytes', new Uint8ClampedArray([5])],
    ['a date', new Date(0)],
    ['an inherited key', Object.create({ inherited: 1 }) as unknown],
  ]
}

const block = (text: string, extra: Record<string, string | number | string[]> = {}): BlockRecord => ({
  own: { text, updated: 1767225600000, ...extra },
  tags: [],
  fields: new Map(),
})

const field = (v: DocumentField['v'], o: number): DocumentField => ({ v, o })

const entries = (...ids: string[]): DocumentEntry[] => ids.map((b) => ({ b }))

const settingsTable = (name: string): SettingsTable => {
  const t = SETTINGS.find((s) => s.table === name)
  if (t === undefined) throw new Error(`no settings table ${name}`)
  return t
}

/** Answers in one list: a call's several values, typed as values whatever loro-crdt's declarations say. */
const all = (...xs: unknown[]): unknown[] => xs

/** Values written to a map and read back, and those loro-crdt refuses. */
function valuesCases(c: Cases): void {
  const a = new loro.LoroDoc()
  c.ask('setPeerId from a BigInt', () => {
    a.setPeerId(1n)
    return a.peerIdStr
  })
  const m = a.getMap('values')
  for (const [name, v] of values()) {
    c.ask(`map.set then get: ${name}`, () => {
      m.set(name, v as Loro.Value)
      return m.get(name)
    })
  }
  const refused: Array<[string, unknown]> = [
    ['a function', () => 1],
    ['a BigInt', 5n],
    ['a symbol', Symbol('s')],
    ['a function in a list', [1, () => 2]],
  ]
  for (const [name, v] of refused) {
    c.ask(`map.set refuses ${name}`, () => {
      m.set('refused', v as Loro.Value)
    })
  }
  c.ask('map.get of a key never set', () => m.get('never'))
  c.ask('map.keys', () => {
    const keys: unknown[] = m.keys()
    return keys
  })
  c.ask('map.values', () => {
    const got: unknown[] = m.values()
    return got
  })
  c.ask('map.toJSON', () => m.toJSON() as unknown)
  c.ask('map.delete, then get and keys', () => {
    m.delete('text')
    return all(m.get('text'), m.keys().length)
  })
  c.ask('map.delete of a key never set', () => {
    m.delete('never')
  })
  c.ask('map.id of a root', () => m.id)
  c.ask('getMap refuses an empty name', () => a.getMap(''))
  c.ask('getMap refuses a name with a slash', () => a.getMap('a/b'))
  a.commit()
  c.ask('doc.toJSON of values', () => a.toJSON() as unknown)
  numbersCase(c)
  c.ask('frontiers after values', () => a.frontiers())
  m.free()
  a.free()
}

/**
 * Numbers alone, exported: compared byte for byte by the host test, since a
 * whole number written as an integer on one side and a double on the other
 * reads back as the same number and differs only in the bytes.
 */
function numbersCase(c: Cases): void {
  const n = new loro.LoroDoc()
  n.setPeerId(3)
  const m = n.getMap('numbers')
  for (const [name, v] of values()) if (typeof v === 'number') m.set(name, v)
  for (const [name, v] of [
    ['2^63', 2 ** 63],
    ['-2^63', -(2 ** 63)],
    ['2^63 less 1024', 2 ** 63 - 1024],
  ] as const)
    m.set(name, v)
  n.commit()
  c.blob(NUMBERS, () => n.export({ mode: 'update' }))
  m.free()
  n.free()
}

/** The document the record, list and version cases share, on peer 2, with the versions they compare. */
interface Shared {
  b: Loro.LoroDoc
  f0: Loro.OpId[]
  f1: Loro.OpId[]
  f2: Loro.OpId[]
  v0: Loro.VersionVector
  v1: Loro.VersionVector
}

/** Records, lists and settings as the document's own writers shape them: first written, then edited. */
function recordCases(c: Cases): Shared {
  const b = new loro.LoroDoc()
  c.ask('setPeerId from decimal text', () => {
    b.setPeerId('2')
    return all(b.peerIdStr, b.peerId)
  })
  c.ask('frontiers of an empty document', () => all(b.frontiers(), b.oplogFrontiers(), b.oplogVersion().toJSON()))
  const f0 = b.frontiers()
  const v0 = b.oplogVersion()
  c.ask('writeRecord: a new record', () => writeRecord(b, 'id1', { ...block('First row', { type: 'task' }), tags: ['tagB', 'tagA'] }))
  c.ask('writeRecord: a record with fields', () =>
    writeRecord(b, 'id2', {
      ...block('Second row'),
      fields: new Map([
        ['def1', field(['plain', { ref: 'id1' }], 0)],
        ['key:Name', field([{ ref: 'id3', label: 'Third' }], 1)],
      ]),
    }),
  )
  c.ask('writeRecord: a record to delete', () => writeRecord(b, 'id9', block('Doomed')))
  c.ask('writeSettings', () => {
    writeSettings(b, settingsTable('tag_colors'), 'tagA', [{ key: 'tagA', value: { color: 'blue' } }])
  })
  const parent = listOf(b, 'parent', true)
  c.ask('setList: a new list', () => (parent === undefined ? 'none' : setList(parent, entries('id1', 'id2', 'id3', 'id4', 'id5'), () => null)))
  c.ask('listOf: a list never made, not made', () => listOf(b, 'nothing', false))
  b.commit()
  const f1 = b.frontiers()
  const v1 = b.oplogVersion()
  c.ask('recordIn: a new record', () => recordIn(b, 'id1'))
  c.ask('recordIn: fields', () => recordIn(b, 'id2'))
  c.ask('recordIn: none', () => recordIn(b, 'missing'))
  c.ask('listIn', () => listIn(b, 'parent'))
  c.ask('rowsIn', () => rowsIn(b, settingsTable('tag_colors'), 'tagA'))
  c.ask('version after the first commit', () => all(b.frontiers(), b.oplogFrontiers(), v1.toJSON(), v1.get('2'), v1.get(2n), v1.get('99')))
  c.ask('cmpFrontiers: before, after, the same', () => all(b.cmpFrontiers(f0, f1), b.cmpFrontiers(f1, f0), b.cmpFrontiers(f1, f1), b.cmpFrontiers(f0, f0)))
  c.ask('cmpFrontiers: a frontier not in the history', () => b.cmpFrontiers([{ peer: '99', counter: 0 }], f1))
  c.ask('writeRecord: text and tags changed', () => writeRecord(b, 'id1', { ...block('First row, edited'), tags: ['tagA', 'tagC'] }))
  c.ask('writeRecord: fields changed', () => writeRecord(b, 'id2', { ...block('Second row'), fields: new Map([['def1', field(['other'], 0)]]) }))
  c.ask('writeRecord: null takes a record away', () => writeRecord(b, 'id9', null))
  const moved = (id: string): Partial<DocumentEntry> | null => (id === 'id6' ? { from: 'elsewhere', t: 5, p: 'dev' } : null)
  c.ask('setList: moved, cut, marked and grown', () =>
    parent === undefined ? 'none' : setList(parent, [{ b: 'id3' }, { b: 'id1', r: 1 }, { b: 'id5' }, { b: 'id6' }, { b: 'id2' }], moved),
  )
  parent?.free()
  b.commit()
  const f2 = b.frontiers()
  c.ask('recordIn after edits', () => all(recordIn(b, 'id1'), recordIn(b, 'id2'), recordIn(b, 'id9')))
  c.ask('listIn after edits', () => listIn(b, 'parent'))
  return { b, f0, f1, f2, v0, v1 }
}

/** Diffs between the versions, and the names a take reads from them. */
function diffCases(c: Cases, { b, f0, f1, f2 }: Shared): void {
  c.ask('doc.diff, first commit to second', () => b.diff(f1, f2, false))
  c.ask('doc.diff, nothing to first commit', () => b.diff(f0, f1, false))
  c.ask('doc.diff, backwards', () => b.diff(f2, f1, false))
  c.ask('doc.diff, a version not in the history', () => b.diff([{ peer: '99', counter: 0 }], f2, false))
  c.ask('nameChanges, nothing to second commit', () => {
    const names = noNames()
    nameChanges(b, f0, f2, names)
    return names
  })
  c.ask('a container a diff handed back, read', () => {
    const diff = b.diff(f0, f1, false)
    const blocks = diff.find(([id]) => id === 'cid:root-blocks:Map')?.[1]
    if (blocks?.type !== 'map') return 'no blocks'
    const rec: unknown = blocks.updated['id1']
    if (!isObject(rec) || typeof rec['toJSON'] !== 'function') return rec
    const json = (rec as { toJSON(): unknown }).toJSON()
    ;(rec as { free(): void }).free()
    return json
  })
}

/** The movable list itself: every call, and each one past its end. */
function listCases(c: Cases, { b, f2 }: Shared): void {
  const list = listOf(b, 'parent', false)
  if (list === undefined) {
    c.ask('the list', () => 'none')
    return
  }
  c.ask('list.length and toArray', () => all(list.length, list.toArray()))
  c.ask('list.toJSON', () => list.toJSON() as unknown)
  c.ask('list.id', () => list.id)
  c.ask('list.insert at the front and the end', () => {
    list.insert(0, { b: 'first' })
    list.insert(list.length, { b: 'last' })
    return list.toArray()
  })
  c.ask('list.push', () => {
    list.push({ b: 'pushed' })
    return list.toArray()
  })
  c.ask('list.move down and up', () => {
    list.move(0, 3)
    list.move(4, 1)
    return list.toArray()
  })
  c.ask('list.set', () => {
    list.set(2, { b: 'set', r: 1 })
    return list.toArray()
  })
  c.ask('list.delete', () => {
    list.delete(1, 2)
    return list.toArray()
  })
  const refused: Array<[string, () => void]> = [
    [
      'list.insert past the end',
      () => {
        list.insert(99, 1)
      },
    ],
    [
      'list.insert at a negative index',
      () => {
        list.insert(-1, 1)
      },
    ],
    [
      'list.delete past the end',
      () => {
        list.delete(0, 99)
      },
    ],
    [
      'list.move past the end',
      () => {
        list.move(0, 99)
      },
    ],
    [
      'list.set past the end',
      () => {
        list.set(99, 1)
      },
    ],
    [
      'list.insert refuses a function',
      () => {
        const fn: unknown = () => 1
        list.insert(0, fn as Loro.Value)
      },
    ],
  ]
  for (const [name, fn] of refused) c.ask(name, fn)
  list.free()
  b.commit()
  c.ask('doc.diff of the list edits', () => b.diff(f2, b.frontiers(), false))
}

/** Containers read from a map, their paths, keys and last editors. */
function containerCases(c: Cases, { b }: Shared): void {
  const blocks = b.getMap('blocks')
  const rec = blocks.get('id1') as Loro.LoroMap | undefined
  const tags = rec?.get('tags') as Loro.LoroMap | undefined
  c.ask('map.get of a record: a container', () => rec)
  c.ask('map.get of tags: a container', () => tags)
  c.ask('getPathToContainer: a root', () => b.getPathToContainer(blocks.id))
  c.ask('getPathToContainer: a record', () => (rec === undefined ? 'none' : b.getPathToContainer(rec.id)))
  c.ask('getPathToContainer: its tags', () => (tags === undefined ? 'none' : b.getPathToContainer(tags.id)))
  c.ask('getPathToContainer: a list', () => b.getPathToContainer('cid:root-🤝:$lists>parent:MovableList'))
  c.ask('getPathToContainer: a root never made', () => b.getPathToContainer('cid:root-nothing:Map'))
  c.ask('getPathToContainer: a container never made', () => b.getPathToContainer('cid:5@9:Map'))
  c.ask('map.keys and values of a record', () => (rec === undefined ? 'none' : all(rec.keys(), rec.values())))
  c.ask('map.toJSON of a record', () => rec?.toJSON() as unknown)
  c.ask('getLastEditor', () => all(rec?.getLastEditor('text'), rec?.getLastEditor('never'), blocks.getLastEditor('id9'), blocks.getLastEditor('nobody')))
  c.ask('ensureMergeableMap of a record held', () => {
    const again = blocks.ensureMergeableMap('id1')
    const out = all(again.id, again.get('text'))
    again.free()
    return out
  })
  tags?.free()
  rec?.free()
  blocks.free()
}

/** Imports: an update without its base, then the base; a batch; a snapshot; nonsense. */
function importCases(c: Cases, snapshot: Uint8Array, update: Uint8Array): Loro.LoroDoc {
  c.ask('decodeImportBlobMeta of a snapshot', () => {
    const meta = loro.decodeImportBlobMeta(snapshot, false)
    return all(meta, meta.partialStartVersionVector.toJSON(), meta.partialEndVersionVector.toJSON(), meta.partialEndVersionVector.get('2'))
  })
  c.ask('decodeImportBlobMeta of an update, checked', () => loro.decodeImportBlobMeta(update, true))
  c.ask('decodeImportBlobMeta of nonsense', () => loro.decodeImportBlobMeta(new Uint8Array([1, 2, 3]), false))
  const d = new loro.LoroDoc()
  d.setPeerId(4)
  c.ask('import of an update without its base: pending', () => d.import(update))
  c.ask('doc.toJSON with operations pending', () => d.toJSON() as unknown)
  c.blob('pending operations', () => d.exportPendingUpdates() ?? new Uint8Array(0))
  c.ask('import of the base after: applied', () => d.import(snapshot))
  c.ask('import again: nothing new', () => d.import(snapshot))
  c.ask('exportPendingUpdates after', () => d.exportPendingUpdates())
  c.ask('the joined document', () => all(d.toJSON(), d.frontiers(), d.oplogVersion().toJSON()))
  c.ask('import of nonsense', () => d.import(new Uint8Array([1, 2, 3])))
  d.free()
  const e = new loro.LoroDoc()
  e.setPeerId(5)
  c.ask('importBatch of an update and its base', () => e.importBatch([update, snapshot]))
  c.ask('importBatch of nonsense', () => e.importBatch([new Uint8Array([1])]))
  c.ask('importBatch of nothing', () => e.importBatch([]))
  c.ask('LoroDoc.fromSnapshot', () => {
    const s = loro.LoroDoc.fromSnapshot(snapshot)
    const out = all(s.toJSON(), s.frontiers(), s.oplogVersion().toJSON(), s.cmpFrontiers(s.frontiers(), e.frontiers()))
    s.free()
    return out
  })
  c.ask('LoroDoc.fromSnapshot of nonsense', () => loro.LoroDoc.fromSnapshot(new Uint8Array([1, 2])))
  return e
}

/** Two peers apart, then merged: versions apart, the last editor, a take's names, changes as JSON. */
function mergeCases(c: Cases, b: Loro.LoroDoc, e: Loro.LoroDoc): void {
  const five = e.getMap('blocks').ensureMergeableMap('id1')
  five.set('text', 'Edited on five')
  five.free()
  e.commit()
  const two = b.getMap('blocks').ensureMergeableMap('id1')
  two.set('text', 'Edited on two')
  two.free()
  b.commit()
  const fromE = c.blob('peer five’s edit', () => e.export({ mode: 'update', from: b.oplogVersion() }))
  const fb = b.frontiers()
  c.ask('cmpFrontiers of versions apart', () => {
    e.import(b.export({ mode: 'update', from: e.oplogVersion() }))
    return all(
      e.cmpFrontiers(fb, e.oplogFrontiers()),
      e.cmpFrontiers(
        fb,
        e.frontiers().filter((f) => f.peer === '5'),
      ),
    )
  })
  if (fromE === null) return
  const before = b.frontiers()
  c.ask('import of a concurrent edit', () => b.import(fromE))
  const after = b.frontiers()
  c.ask('the take: diff and names', () => {
    const names = noNames()
    nameChanges(b, before, after, names)
    return all(b.diff(before, after, false), names)
  })
  c.ask('the merged record and its last editor', () => {
    const r = b.getMap('blocks').get('id1') as Loro.LoroMap
    const out = all(r.toJSON(), r.getLastEditor('text'), r.getLastEditor('updated'))
    r.free()
    return out
  })
  c.ask('both peers alike', () => all(JSON.stringify(described(b.toJSON())) === JSON.stringify(described(e.toJSON())), b.oplogVersion().toJSON()))
  c.ask('exportJsonInIdSpan of peer five’s change', () => b.exportJsonInIdSpan({ peer: '5', counter: 0, length: 4 }))
  c.ask('exportJsonInIdSpan of peer two’s first changes', () => b.exportJsonInIdSpan({ peer: '2', counter: 0, length: 12 }))
  c.ask('exportJsonInIdSpan of a peer never seen', () => b.exportJsonInIdSpan({ peer: '99', counter: 0, length: 2 }))
}

/** Forks: at a version, at nothing, at one not in the history; a fork's edit read back on its source. */
function forkCases(c: Cases, { b, f1, f2 }: Shared): void {
  c.ask('forkAt the first commit', () => {
    const fork = b.forkAt(f1)
    const out = all(fork.toJSON(), fork.frontiers(), fork.peerIdStr === b.peerIdStr)
    fork.free()
    return out
  })
  c.ask('forkAt nothing', () => {
    const fork = b.forkAt([])
    const out = all(fork.toJSON(), fork.frontiers())
    fork.free()
    return out
  })
  c.ask('forkAt a version not in the history', () => b.forkAt([{ peer: '99', counter: 0 }]))
  const fork = b.forkAt(f2)
  fork.setPeerId(6)
  const fv = fork.oplogVersion()
  writeRecord(fork, 'id7', block('Made on a fork'))
  fork.commit()
  c.blob('a fork’s update', () => fork.export({ mode: 'update', from: fv }))
  c.ask('the fork’s update read back on its source', () => {
    const before = b.frontiers()
    const status = b.import(fork.export({ mode: 'update', from: fv }))
    return all(status, b.cmpFrontiers(before, b.frontiers()), recordIn(b, 'id7'))
  })
  fork.free()
}

/** Peers in every form loro-crdt takes, and those it refuses. */
function peerCases(c: Cases): void {
  const p = new loro.LoroDoc()
  c.ask('setPeerId from a number', () => {
    p.setPeerId(12345)
    return p.peerIdStr
  })
  c.ask('setPeerId: the largest peer', () => {
    p.setPeerId('18446744073709551614')
    return all(p.peerIdStr, p.peerId)
  })
  c.ask('setPeerId refuses the reserved peer', () => {
    p.setPeerId('18446744073709551615')
  })
  c.ask('setPeerId refuses text that is no number', () => {
    p.setPeerId('peer' as `${number}`)
  })
  c.ask('setPeerId refuses a number past 64 bits', () => {
    p.setPeerId('99999999999999999999')
  })
  c.ask('an empty document, whole', () => all(p.toJSON(), p.export({ mode: 'snapshot' }).length > 0))
  p.free()
}

/** The run: every call the engine makes of Loro, and the shapes its answers take. */
export function conformance(): Run {
  const c = new Cases()
  valuesCases(c)
  const shared = recordCases(c)
  const { b, v0, v1 } = shared
  diffCases(c, shared)
  listCases(c, shared)
  containerCases(c, shared)
  const snapshot = c.blob('snapshot', () => b.export({ mode: 'snapshot' }))
  const update = c.blob('update past the first commit', () => b.export({ mode: 'update', from: v1 }))
  c.blob('update past nothing', () => b.export({ mode: 'update', from: v0 }))
  c.blob('updates in a range', () => b.export({ mode: 'updates-in-range', spans: [{ id: { peer: '2', counter: 2 }, len: 10 }] }))
  c.ask('exportPendingUpdates with none', () => b.exportPendingUpdates())
  if (snapshot !== null && update !== null) {
    const e = importCases(c, snapshot, update)
    mergeCases(c, b, e)
    e.free()
  }
  forkCases(c, shared)
  peerCases(c)
  c.ask('the document at the end', () => all(b.toJSON(), b.frontiers(), b.oplogVersion().toJSON()))
  b.free()
  return { cases: c.list, blobs: c.blobs }
}

/** The other side's bytes read here: each document they make, whole, as this side reads it. */
export function conformanceImport(blobs: Readonly<Record<string, string>>): Case[] {
  const c = new Cases()
  const bytes = (name: string): Uint8Array => {
    const text = blobs[name]
    if (text === undefined) throw new Error(`no blob "${name}"`)
    return unhex(text)
  }
  const read = (name: string, make: (doc: Loro.LoroDoc) => unknown): void => {
    c.ask(name, () => {
      const doc = new loro.LoroDoc()
      doc.setPeerId(77)
      try {
        const status = make(doc)
        return all(status, doc.toJSON(), doc.frontiers(), doc.oplogVersion().toJSON())
      } finally {
        doc.free()
      }
    })
  }
  c.ask('the snapshot, by fromSnapshot', () => {
    const doc = loro.LoroDoc.fromSnapshot(bytes('snapshot'))
    const out = all(doc.toJSON(), doc.frontiers(), doc.oplogVersion().toJSON(), doc.exportPendingUpdates())
    doc.free()
    return out
  })
  read('the snapshot, imported', (doc) => doc.import(bytes('snapshot')))
  read('the update past the first commit, alone', (doc) => all(doc.import(bytes('update past the first commit')), doc.exportPendingUpdates()?.length))
  read('the update after the snapshot', (doc) => all(doc.import(bytes('snapshot')), doc.import(bytes('update past the first commit'))))
  read('the update past nothing', (doc) => doc.import(bytes('update past nothing')))
  read('the updates in a range', (doc) => doc.import(bytes('updates in a range')))
  read('the pending operations, then the snapshot', (doc) => doc.importBatch([bytes('pending operations'), bytes('snapshot')]))
  read('peer five’s edit on the snapshot', (doc) => doc.importBatch([bytes('snapshot'), bytes('peer five’s edit')]))
  read('a fork’s update on the snapshot', (doc) => doc.importBatch([bytes('snapshot'), bytes('a fork’s update')]))
  read('the numbers', (doc) => doc.import(bytes(NUMBERS)))
  c.ask('the headers', () =>
    Object.keys(blobs)
      .sort()
      .map((name) => [name, loro.decodeImportBlobMeta(bytes(name), true)]),
  )
  return c.list
}
