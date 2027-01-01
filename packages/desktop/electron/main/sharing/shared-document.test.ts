// A shared node's document (docs/plans/shared-node.md, D1 to D3, D7,
// D42): what the owner's Aleph builds from the index reads back as the
// index's text for every kind of piece, an update that is taken names the
// rows it changed, one device's operations leave as records that name one
// peer, and an edit another path made keeps the words a member added since.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formulaStoredText,
  FILE_FORMULA_OPTIONS,
  present,
  PRIVATE_NODE_LABEL,
  SHARED_BLOCKS,
  SHARED_TEXT,
  SHARED_TEXT_STYLES,
  type LabelOf,
  type SignedProfile,
} from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { loro, type Loro } from '../document/loro.js'
import { openSharedDocument, peersIn, type SeedRow, type SharedDocument } from './shared-document.js'
import { testActor } from './test-support.js'

const CAMPING = '019b5a10-0000-7000-8000-00000000c001'
const HARBOUR = '019b5a10-0000-7000-8000-00000000c002'
const NODE = '019b5a10-0000-7000-8000-00000000c010'
const LABELS: Record<string, string> = { [CAMPING]: 'Camping list', [HARBOUR]: 'Harbour office' }
const labelOf: LabelOf = (id) => LABELS[id] ?? PRIVATE_NODE_LABEL
const CREATED = Date.parse('2026-09-30T12:00:00Z')

/** One row for each kind of piece a row's text holds, as the index stores it. */
const PIECES: ReadonlyArray<readonly [name: string, content: string, kind: 'formula' | null]> = [
  ['plain words', 'Book the ferry', null],
  ['bold', 'Book the *ferry* early', null],
  ['italic', 'Book the /ferry/ early', null],
  ['underline', 'Book the _ferry_ early', null],
  ['strike', 'Book the +ferry+ early', null],
  ['highlight', 'Book the ==ferry==', null],
  ['nested emphasis', '*Pack /the maps/ first*', null],
  ['code with ~', 'Run ~ferry --times~ first', null],
  ['code with =', 'Run =ferry --times= first', null],
  ['a mention', `Pack [[id:${CAMPING}][Camping list]] and maps`, null],
  ['two mentions side by side', `[[id:${CAMPING}][Camping list]][[id:${HARBOUR}][Harbour office]]`, null],
  ['a bold mention', `*[[id:${CAMPING}][Camping list]]*`, null],
  ['a web link with a label', 'See [[https://example.com/ferry][the timetable]]', null],
  ['a web link with no label', 'See [[https://example.com/ferry]]', null],
  ['a file chip', 'Tickets in [[file:assets/ferry.pdf][ferry.pdf]]', null],
  ['a formula in a sentence', 'We need {=2*3} bags', null],
  ['a formula row', formulaStoredText(`=IF([[id:${CAMPING}][Camping list]]="done";1;0)`, FILE_FORMULA_OPTIONS), 'formula'],
  ['an empty row', '', null],
]

const rowId = (at: number): string => `019b5a10-0000-7000-8000-${String(at + 1).padStart(12, '0')}`

const roots: string[] = []
const open: SharedDocument[] = []

afterEach(() => {
  vi.useRealTimers()
  for (const document of open.splice(0)) document.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function newDocument(peer?: bigint): SharedDocument {
  const root = mkdtempSync(join(tmpdir(), 'aleph-shared-document-'))
  roots.push(root)
  const document = openSharedDocument(join(root, 'doc.db'), peer)
  open.push(document)
  return document
}

const card = (who: 'ana' | 'bea'): SignedProfile => {
  const made = (who === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')).card()
  if (made === null) throw new Error('the test actor has no card')
  return made
}

/** The trip plan with a row for each kind of piece. */
function seeded(peer?: bigint): SharedDocument {
  const rows: SeedRow[] = PIECES.map(([, content, kind], at) => ({ id: rowId(at), created: CREATED, updated: CREATED, kind, content, children: [] }))
  const node: SeedRow = {
    id: NODE,
    created: CREATED,
    updated: CREATED,
    kind: null,
    content: 'Trip plan',
    children: [...rows.map((row) => ({ b: row.id })), { b: CAMPING, r: 1 }],
  }
  const document = newDocument(peer)
  document.seed([node, ...rows], card('ana'))
  document.save()
  return document
}

/** A second copy of `document`, as another member's computer holds one. */
function copyOf(document: SharedDocument, peer: bigint): SharedDocument {
  const copy = newDocument(peer)
  copy.take(document.snapshot())
  return copy
}

/** A window's copy, whose own edits are handed to `send`. */
function windowOn(document: SharedDocument, send: (bytes: Uint8Array) => void): Loro.LoroDoc {
  const doc = loro.LoroDoc.fromSnapshot(document.snapshot())
  doc.configTextStyle(SHARED_TEXT_STYLES)
  doc.subscribeLocalUpdates(send)
  return doc
}

const textIn = (doc: Loro.LoroDoc, id: string): Loro.LoroText => (doc.getMap(SHARED_BLOCKS).get(id) as Loro.LoroMap).get(SHARED_TEXT) as Loro.LoroText

describe('the document the owner builds', () => {
  it.each(PIECES.map(([name, content], at) => [name, content, at] as const))('reads %s back as the index stores it', (_name, content, at) => {
    expect(seeded().rowContent(rowId(at), labelOf)).toBe(content)
  })

  it('keeps each row’s times and kind, the child list in order, and the owner’s card', () => {
    const document = seeded()
    expect(document.facts(NODE)).toEqual({ created: CREATED, updated: CREATED, kind: null })
    expect(document.facts(rowId(16))?.kind).toBe('formula')
    expect(document.children(NODE)).toEqual([...PIECES.map((_piece, at) => ({ b: rowId(at) })), { b: CAMPING, r: 1 }])
    expect(document.has(CAMPING)).toBe(false)
    expect([...document.members().keys()]).toEqual([ana.key])
    expect(document.members().get(ana.key)?.profile.name).toBe('Ana Lima')
  })

  it('writes a mention by its id alone, so a member without the node reads a private one (D4)', () => {
    const document = seeded()
    expect(document.rowContent(rowId(9), () => PRIVATE_NODE_LABEL)).toBe(`Pack [[id:${CAMPING}][${PRIVATE_NODE_LABEL}]] and maps`)
    expect(JSON.stringify(loro.LoroDoc.fromSnapshot(document.snapshot()).toJSON())).not.toContain('Camping list')
  })

  it('holds no text for a row that would not come back exactly, and reads none', () => {
    const document = newDocument()
    document.seed([{ id: NODE, created: CREATED, updated: CREATED, kind: null, content: null, children: [] }], card('ana'))
    expect(document.has(NODE)).toBe(true)
    expect(document.rowContent(NODE, labelOf)).toBeNull()
    expect(document.setTextFrom(NODE, 'Trip plan', null)).toBeNull()
  })

  it('is the same document after its store is closed and opened', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-shared-document-'))
    roots.push(root)
    const first = openSharedDocument(join(root, 'doc.db'), 7n)
    first.seed([{ id: NODE, created: CREATED, updated: CREATED, kind: null, content: 'Trip *plan*', children: [] }], card('ana'))
    first.setWritten(NODE, 'a-hash', 'Trip *plan*')
    first.close()
    const second = openSharedDocument(join(root, 'doc.db'), 8n)
    open.push(second)
    expect(second.rowContent(NODE, labelOf)).toBe('Trip *plan*')
    expect(second.written(NODE)).toEqual({ hash: 'a-hash', text: 'Trip *plan*' })
    expect(second.peer).toBe('8')
  })
})

describe('an update that is taken', () => {
  it('names the rows whose text it changed, and no other', () => {
    const document = seeded(1n)
    const sent: Uint8Array[] = []
    const window = windowOn(document, (bytes) => sent.push(bytes))
    textIn(window, rowId(0)).insert(0, 'Today: ')
    window.commit()
    textIn(window, rowId(1)).mark({ start: 0, end: 4 }, 'italic', true)
    textIn(window, rowId(3)).delete(0, 5)
    window.commit()
    expect(document.take(present(sent[0]))).toEqual([rowId(0)])
    expect(document.take(present(sent[1]))).toEqual([rowId(1), rowId(3)].sort())
    expect(document.rowContent(rowId(0), labelOf)).toBe('Today: Book the ferry')
    expect(document.rowContent(rowId(1), labelOf)).toBe('/Book/ the *ferry* early')
    // Taken a second time, it changes nothing.
    expect(document.take(present(sent[0]))).toEqual([])
    window.free()
  })

  it('names a member’s card as no row', () => {
    const document = seeded(1n)
    const other = copyOf(document, 2n)
    const before = document.version()
    other.setMember(card('bea'))
    expect(document.take(other.updatesSince(before))).toEqual([])
    expect([...document.members().keys()].sort()).toEqual([ana.key, bea.key].sort())
  })

  it('refuses bytes that are no update', () => {
    const document = seeded()
    expect(() => document.take(new Uint8Array([1, 2, 3]))).toThrow(/./)
    expect(peersIn(new Uint8Array([1, 2, 3]))).toBeNull()
  })
})

describe('a snapshot taken by a document that holds nothing', () => {
  // docs/plans/shared-node.md, step 6: a member who joins takes the node's first checkpoint whole.
  it('becomes the document with no row told, under this copy’s own peer, and takes what comes after as any other does', () => {
    const owner = seeded(1n)
    const root = mkdtempSync(join(tmpdir(), 'aleph-shared-document-'))
    roots.push(root)
    const joined = openSharedDocument(join(root, 'doc.db'), 2n)
    expect(joined.size()).toBe(0)
    expect(joined.take(owner.snapshot())).toEqual([])
    expect(joined.size()).toBe(owner.size())
    expect(joined.changedSince(owner.point())).toEqual([])
    expect(joined.rowContent(rowId(1), labelOf)).toBe(owner.rowContent(rowId(1), labelOf))
    expect(joined.children(NODE)).toEqual(owner.children(NODE))
    // The owner's next words name their row, as an update to any document does.
    const before = owner.version()
    owner.setTextFrom(rowId(0), 'Book the ferry at dawn', null)
    expect(joined.take(owner.updatesSince(before))).toEqual([rowId(0)])
    // This copy's own words are its own peer's operations.
    expect(joined.peer).toBe('2')
    const mine = joined.version()
    expect(joined.setTextFrom(rowId(3), 'Our own words', null)).toBe('2')
    expect(peersIn(joined.updatesSince(mine))).toEqual(['2'])
    // The store holds it: the same document after a close.
    const point = joined.point()
    joined.close()
    const again = openSharedDocument(join(root, 'doc.db'), 2n)
    open.push(again)
    expect(again.changedSince(point)).toEqual([])
    expect(again.rowContent(rowId(0), labelOf)).toBe('Book the ferry at dawn')
    expect(again.rowContent(rowId(3), labelOf)).toBe('Our own words')
  })

  // A checkpoint covers no record typed while it was cut: such a record has a lower number and reaches a joiner first.
  it('takes with it the records that came before it and waited for it, in memory or kept by a save, and names their rows', () => {
    const owner = seeded(1n)
    const snapshot = owner.snapshot()
    const before = owner.version()
    owner.setTextFrom(rowId(0), 'Book the ferry at dawn', null)
    const first = owner.updatesSince(before)
    const then = owner.version()
    owner.setTextFrom(rowId(3), 'Typed while it was cut', null)
    const second = owner.updatesSince(then)
    const joined = newDocument(2n)
    expect(joined.take(first)).toEqual([])
    joined.save()
    expect(joined.take(second)).toEqual([])
    expect(joined.size()).toBe(0)
    expect(joined.take(snapshot)).toEqual([rowId(0), rowId(3)].sort())
    expect(joined.rowContent(rowId(0), labelOf)).toBe('Book the ferry at dawn')
    expect(joined.rowContent(rowId(3), labelOf)).toBe('Typed while it was cut')
    expect(joined.changedSince(owner.point())).toEqual([])
  })

  it('is merged by a document that holds rows already, which names the rows it changed', () => {
    const owner = seeded(1n)
    const other = copyOf(owner, 2n)
    owner.setTextFrom(rowId(0), 'Book the ferry at dawn', null)
    expect(other.take(owner.snapshot())).toEqual([rowId(0)])
    expect(other.rowContent(rowId(0), labelOf)).toBe('Book the ferry at dawn')
  })

  it('leaves an empty document empty when its bytes are no snapshot', () => {
    const empty = newDocument(2n)
    expect(() => empty.take(new Uint8Array([1, 2, 3]))).toThrow(/./)
    expect(empty.size()).toBe(0)
    // An update is imported as before: its rows are told.
    const owner = seeded(1n)
    expect(empty.take(owner.updatesSince(newDocument(3n).version()))).not.toEqual([])
    expect(empty.size()).toBe(owner.size())
  })
})

describe('the rows a document changed since a point', () => {
  it('are none where it stands still or took a member’s card, the rows whose text changed after it, and unknown for another document’s point', () => {
    const document = seeded(1n)
    const other = copyOf(document, 2n)
    const at = document.point()
    expect(document.changedSince(at)).toEqual([])
    // A point kept as text beside the document, as the projection keeps its own.
    const text = JSON.stringify(at)
    const kept = JSON.parse(text) as typeof at
    expect(document.changedSince(kept)).toEqual([])
    const before = document.version()
    other.setMember(card('bea'))
    document.take(other.updatesSince(before))
    expect(document.changedSince(kept)).toEqual([])
    document.setTextFrom(rowId(3), 'Our own words', null)
    other.setTextFrom(rowId(0), 'Book the ferry at dawn', null)
    document.take(other.updatesSince(before))
    expect(document.changedSince(kept)).toEqual([rowId(0), rowId(3)].sort())
    expect(document.changedSince(document.point())).toEqual([])
    expect(document.changedSince([{ peer: '99', counter: 4 }])).toBeNull()
    expect(newDocument(3n).changedSince(kept)).toBeNull()
  })
})

// A mark of a row moved out of the node keeps the point where the row left, as text (docs/plans/taken-out-marks.md,
// decisions 1 and 2): a copy includes it once it holds every operation the point's heads name.
describe('a point read after a write', () => {
  it('is included by the document that wrote it, and by another copy only once that copy took the write', () => {
    const document = seeded(1n)
    const other = copyOf(document, 2n)
    const before = document.version()
    document.dropRow(rowId(2))
    const point = document.markPoint()
    expect(document.includesPoint(point)).toBe(true)
    expect(other.includesPoint(point)).toBe(false)
    other.take(document.updatesSince(before))
    expect(other.includesPoint(point)).toBe(true)
  })

  it('names both heads when read after a merge, and a copy that holds only one of them does not include it', () => {
    const document = seeded(1n)
    const other = copyOf(document, 2n)
    const third = copyOf(document, 3n)
    const before = document.version()
    document.setTextFrom(rowId(0), 'Book the ferry at dawn', null)
    other.setTextFrom(rowId(3), 'Our own words', null)
    document.take(other.updatesSince(before))
    const point = document.markPoint()
    expect(JSON.parse(point)).toHaveLength(2)
    third.take(other.updatesSince(before))
    expect(third.includesPoint(point)).toBe(false)
    third.take(document.updatesSince(before))
    expect(third.includesPoint(point)).toBe(true)
  })

  it('is not included when the text is no point, or a point that names no head', () => {
    const document = seeded(1n)
    for (const text of ['not a point', '{}', '[]', '[{"peer":1,"counter":0}]', '[{"peer":"1"}]', 'null', `[{"peer":"99","counter":4}]`]) {
      expect(document.includesPoint(text)).toBe(false)
    }
  })
})

describe('when a change was made', () => {
  it('is kept every ten seconds of one person’s typing, and reaches another copy with it (SN5)', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: CREATED })
    const document = seeded(7n)
    const row = rowId(0)
    // A quarter of an hour of typing, a word every six seconds: one change, by Loro's own rule.
    for (let word = 1; word <= 150; word++) {
      vi.setSystemTime(CREATED + word * 6000)
      document.setTextFrom(row, `Book the ferry${' now'.repeat(word)}`, null)
    }
    const heard = new loro.LoroDoc()
    heard.import(copyOf(document, 9n).snapshot())
    const times = [...heard.getAllChanges().values()].flat().map((change) => change.timestamp - CREATED / 1000)
    expect(Math.max(...times.slice(1).map((at, i) => at - (times[i] ?? 0)))).toBeLessThanOrEqual(12)
    expect(times.at(-1)).toBeGreaterThan(880)
  })
})

describe('one device’s operations (D7)', () => {
  it('leave as updates that name one Loro peer each, and rebuild the document elsewhere', () => {
    const document = seeded(1n)
    const sent: Uint8Array[] = []
    const window = windowOn(document, (bytes) => sent.push(bytes))
    window.setPeerId(5n)
    textIn(window, rowId(0)).insert(0, 'Today: ')
    window.commit()
    for (const bytes of sent) document.take(bytes)
    const other = copyOf(document, 2n)
    other.setTextFrom(rowId(0), 'Tomorrow: Book the ferry', null)
    document.take(other.updatesSince(document.version()))

    // Each peer's span names that peer alone, whatever else the document holds.
    const mine = document.ownSince('5', 0, 1 << 20)
    const seed = document.ownSince('1', 0, 1 << 20)
    if (mine === null || seed === null) throw new Error('the document holds no operations of its own peers')
    expect(peersIn(mine.bytes)).toEqual(['5'])
    expect(peersIn(seed.bytes)).toEqual(['1'])
    expect(document.ownSince('5', mine.end, 1 << 20)).toBeNull()
    expect(document.ownSince('9', 0, 1 << 20)).toBeNull()

    // The seed's span and the window's, in either order, give a new copy the same rows.
    const rebuilt = newDocument(3n)
    rebuilt.take(mine.bytes)
    expect(rebuilt.has(rowId(0))).toBe(false)
    rebuilt.take(seed.bytes)
    expect(rebuilt.rowContent(rowId(0), labelOf)).toBe('Today: Book the ferry')
    window.free()
  })

  it('cuts a span to the size a record may have', () => {
    const document = seeded(1n)
    const whole = document.ownSince('1', 0, 1 << 20)
    if (whole === null) throw new Error('the seed made no operations')
    const first = document.ownSince('1', 0, Math.floor(whole.bytes.length / 3))
    expect(first?.end).toBeLessThan(whole.end)
    const rebuilt = newDocument(3n)
    for (let from = 0; ; ) {
      const span = document.ownSince('1', from, Math.floor(whole.bytes.length / 3))
      if (span === null) break
      expect(peersIn(span.bytes)).toEqual(['1'])
      rebuilt.take(span.bytes)
      from = span.end
    }
    expect(rebuilt.rowContent(rowId(1), labelOf)).toBe('Book the *ferry* early')
    expect(rebuilt.children(NODE)).toEqual(document.children(NODE))
  })
})

describe('a text another path wrote (D42)', () => {
  it('keeps the words another member added after the text it was written from', () => {
    const document = seeded(1n)
    const bea = copyOf(document, 2n)
    const base = present(document.rowContent(rowId(1), labelOf))
    // Bea adds words at the end; they arrive before the other path's edit is merged.
    bea.setTextFrom(rowId(1), 'Book the *ferry* early, and the tickets', null)
    document.take(bea.updatesSince(document.version()))
    // The other path wrote from that text: it changed the first word and made another word bold.
    const peer = document.setTextFrom(rowId(1), 'Reserve *the* *ferry* early', base)
    expect(peer).toBe(document.peer)
    expect(document.rowContent(rowId(1), labelOf)).toBe('Reserve *the* *ferry* early, and the tickets')
    // The merge is one peer's operations, which reach Bea as a record's bytes do.
    const span = document.ownSince(present(peer), 0, 1 << 20)
    expect(peersIn(span?.bytes ?? new Uint8Array())).toEqual([peer])
    bea.take(span?.bytes ?? new Uint8Array())
    expect(bea.rowContent(rowId(1), labelOf)).toBe('Reserve *the* *ferry* early, and the tickets')
  })

  it('writes where the document stands when nothing came since, as this copy’s own operations', () => {
    const document = seeded(1n)
    expect(document.setTextFrom(rowId(0), 'Book the ferry at dawn', 'Book the ferry')).toBe('1')
    expect(document.rowContent(rowId(0), labelOf)).toBe('Book the ferry at dawn')
    // The same text again makes no operation.
    expect(document.setTextFrom(rowId(0), 'Book the ferry at dawn', 'Book the ferry at dawn')).toBeNull()
  })

  it('keeps a mention as one pill when words change around it', () => {
    const document = seeded(1n)
    const base = present(document.rowContent(rowId(9), labelOf))
    const other = copyOf(document, 2n)
    other.setTextFrom(rowId(9), `Pack [[id:${CAMPING}][Camping list]] and maps, then rest`, null)
    document.take(other.updatesSince(document.version()))
    document.setTextFrom(rowId(9), `Please pack [[id:${CAMPING}][Camping list]] and maps`, base)
    expect(document.rowContent(rowId(9), labelOf)).toBe(`Please pack [[id:${CAMPING}][Camping list]] and maps, then rest`)
  })
})

// D45: an undo of a structural step never undoes another member's later work, so the window asks who changed the step's rows since.
describe('who changed a step’s rows since a version (D45)', () => {
  it('names the other member who edited a row, gave it rows or moved it, and leaves out this person’s own changes and the other rows', () => {
    const anaDoc = seeded(11n)
    const beaDoc = copyOf(anaDoc, 22n)
    const [first, second, third] = [rowId(0), rowId(1), rowId(2)]
    const mine = (peer: string): boolean => peer === anaDoc.peer
    const since = anaDoc.version().encode()
    const fromBea = (change: () => void): void => {
      const before = beaDoc.version()
      change()
      anaDoc.take(beaDoc.updatesSince(before))
    }
    const who = (...rows: string[]) => anaDoc.othersSince(since, new Set(rows), mine)

    // Ana's own words in the first row are nobody else's.
    anaDoc.setTextFrom(first, 'Book the ferry today', null)
    expect(who(first)).toEqual([])
    // Bea's words in the second row: hers, and only the second row's.
    fromBea(() => beaDoc.setTextFrom(second, 'Book the *ferry* early, Bea', null))
    expect(who(first)).toEqual([])
    expect(who(second)).toEqual([beaDoc.peer])
    // A row Bea makes under the third: the third was given a row.
    const tide = '019b5a10-0000-7000-8000-00000000c020'
    fromBea(() => {
      beaDoc.putRow({ id: tide, created: CREATED, updated: CREATED, kind: null, content: 'Check the tide' })
      beaDoc.setChildren(third, [{ b: tide }], () => null)
    })
    expect(who(third)).toEqual([beaDoc.peer])
    expect(who(tide)).toEqual([beaDoc.peer])
    // Bea moves the first row to the end of the node's list.
    expect(who(first)).toEqual([])
    fromBea(() => {
      const list = beaDoc.children(NODE)
      beaDoc.setChildren(NODE, [...list.filter((entry) => entry.b !== first), present(list.find((entry) => entry.b === first))], () => null)
    })
    expect(who(first)).toEqual([beaDoc.peer])
    // And under another row: an entry placing it there.
    const later = anaDoc.version().encode()
    fromBea(() => {
      beaDoc.setChildren(
        NODE,
        beaDoc.children(NODE).filter((entry) => entry.b !== first),
        () => null,
      )
      beaDoc.setChildren(third, [...beaDoc.children(third), { b: first }], () => null)
    })
    expect(anaDoc.othersSince(later, new Set([first]), mine)).toEqual([beaDoc.peer])
    expect(anaDoc.othersSince(later, new Set([second]), mine)).toEqual([])

    // From the version now, nothing; and bytes that are no version say nothing.
    expect(anaDoc.othersSince(anaDoc.version().encode(), new Set([first, second, third]), mine)).toEqual([])
    expect(anaDoc.othersSince(new Uint8Array([9, 9, 9]), new Set([first]), mine)).toBeNull()
  })
})

describe('what History reads of a document (SN5)', () => {
  it('names each change’s peer, time and rows, and each row’s text where the document stood after it', () => {
    const owner = newDocument(1n)
    seedPlain(owner)
    const seeded = new Map(owner.counters())
    const member = newDocument(2n)
    member.take(owner.snapshot())
    member.setTextFrom(rowId(0), 'Book the bus', null)
    owner.take(member.updatesSince(owner.version()))
    owner.setTextFrom(rowId(0), 'Book the train', null)

    const changes = owner.changes()
    expect(changes.map(({ peer, rows }) => [peer, rows])).toEqual([
      ['1', [rowId(0), rowId(1)]],
      ['2', [rowId(0)]],
      ['1', [rowId(0)]],
    ])
    expect(Math.abs((changes[1]?.at ?? 0) - Date.now())).toBeLessThan(60_000)
    const textAfter = (counters: ReadonlyMap<string, number>) => owner.textsAt(owner.pointOf(counters), labelOf)?.get(rowId(0))
    expect(textAfter(seeded)).toBe('Book the ferry')
    expect(textAfter(new Map([...seeded, ['2', present(changes[1]).end]]))).toBe('Book the bus')
    expect(owner.rowContent(rowId(0), labelOf)).toBe('Book the train')
    expect(owner.textsAt([{ peer: '77', counter: 3 }], labelOf)).toBeNull()
  })
})

function seedPlain(document: SharedDocument): void {
  const row = (at: number, content: string): SeedRow => ({ id: rowId(at), created: CREATED, updated: CREATED, kind: null, content, children: [] })
  document.seed([row(0, 'Book the ferry'), row(1, 'Pack')], card('ana'))
}
