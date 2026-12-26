import { describe, expect, it } from 'vitest'
import { FILE_FORMULA_OPTIONS } from './formula/canonical.js'
import { formulaStoredText } from './formula/stored.js'
import { ZWSP, type InlinePiece } from './org-code.js'
import { writeInline } from './org-inline.js'
import { SHARED_TEXT_STYLES } from './shared-document.js'
import {
  ATOM_CHAR,
  PRIVATE_NODE_LABEL,
  fromSharedText,
  markChanges,
  roundTrips,
  sharedRowOfDelta,
  spliceOf,
  toSharedText,
  type LabelOf,
  type SharedRowText,
} from './shared-text.js'

// Ana's trip plan, shared with Bea (docs/plans/shared-node.md): every name is invented.
const CAMPING = '11111111-1111-4111-8111-111111111111'
const HARBOUR = '22222222-2222-4222-8222-222222222222'
const LABELS: Record<string, string> = { [CAMPING]: 'Camping list', [HARBOUR]: 'Harbour office [draft]' }
/** This member's index: it holds both nodes. */
const labelOf: LabelOf = (id) => LABELS[id] ?? null
/** Bea's index, which holds neither of Ana's nodes. */
const noLabels: LabelOf = () => null

describe('the round trip of a stored row through the shared text', () => {
  it.each([
    ['plain text', 'Book the ferry'],
    ['an empty row', ''],
    ['bold', 'Book the *ferry*'],
    ['italic', 'Book the /ferry/'],
    ['underline', 'Book the _ferry_'],
    ['strike', 'Book the +ferry+'],
    ['highlight', 'Book the ==ferry=='],
    ['nested emphasis', '*Pack /the maps/ first*'],
    ['emphasis that overlaps another', '*Pack the /maps* and/ tents'],
    ['code with ~', 'Run ~ferry --times~ first'],
    ['code with =', 'Run =ferry --times= first'],
    ['bold code', '*~ferry~*'],
    ['a mention', `Pack [[id:${CAMPING}][Camping list]] and maps`],
    ['two mentions', `[[id:${CAMPING}][Camping list]] then [[id:${HARBOUR}][Harbour office [draft]${ZWSP}]]`],
    ['two mentions side by side', `[[id:${CAMPING}][Camping list]][[id:${CAMPING}][Camping list]]`],
    ['a bold mention', `*[[id:${CAMPING}][Camping list]]*`],
    ['a web link with a label', 'See [[https://example.com/ferry][the timetable]]'],
    ['a web link with no label', 'See [[https://example.com/ferry]]'],
    ['a file chip', 'Tickets in [[file:assets/ferry.pdf][ferry.pdf]]'],
    ['a formula in a sentence', 'We need {=2*3} bags'],
    ['brackets', 'Pack [tent] and [[not a link]] and a trailing ]'],
  ])('brings back %s exactly', (_name, content) => {
    expect(fromSharedText(toSharedText(content, null), labelOf, null)).toBe(content)
    expect(roundTrips(content, labelOf, null)).toBe(true)
  })

  it.each<[string, InlinePiece[]]>([
    ['stars that are no emphasis', [{ kind: 'text', text: '2 * 3 * 4 and a *starred* word' }]],
    ['a tilde pair that is no code', [{ kind: 'text', text: 'about ~5 km~ away' }]],
    ['a formula typed as text', [{ kind: 'text', text: 'type {=1+2} for three' }]],
    [
      'bold inside a word',
      [
        { kind: 'text', text: 'un' },
        { kind: 'text', text: 'bold', em: ['bold'] },
        { kind: 'text', text: 'ed' },
      ],
    ],
  ])("brings back the writer's escapes for %s", (_name, pieces) => {
    const content = writeInline(pieces)
    expect(content).toContain(ZWSP)
    expect(fromSharedText(toSharedText(content, null), labelOf, null)).toBe(content)
  })

  it('writes a mention of a node this member does not hold as a private node', () => {
    const row = toSharedText(`Pack [[id:${CAMPING}][Camping list]] and maps`, null)
    expect(fromSharedText(row, noLabels, null)).toBe(`Pack [[id:${CAMPING}][${PRIVATE_NODE_LABEL}]] and maps`)
    expect(roundTrips(`Pack [[id:${CAMPING}][Camping list]] and maps`, noLabels, null)).toBe(false)
  })

  it("takes a mention's label from this member's index, never from the row", () => {
    const row = toSharedText(`Pack [[id:${CAMPING}][An old name]]`, null)
    expect(JSON.stringify(row)).not.toContain('An old name')
    expect(fromSharedText(row, labelOf, null)).toBe(`Pack [[id:${CAMPING}][Camping list]]`)
  })

  it.each([
    ['a backtick pair, which the writer turns into ~code~', 'Run `ferry` first', 'Run ~ferry~ first'],
    ['a literal placeholder character', `a${ATOM_CHAR}b`, 'ab'],
    ['a web link whose label is its address', '[[https://example.com][https://example.com]]', '[[https://example.com]]'],
    // A mark has no edges inside a stretch it covers, so two spans of code side by side read as one.
    ['two spans of code side by side', `~ferry~${ZWSP}~times~`, '~ferrytimes~'],
  ])('says that %s does not come back exactly', (_name, content, written) => {
    expect(fromSharedText(toSharedText(content, null), labelOf, null)).toBe(written)
    expect(roundTrips(content, labelOf, null)).toBe(false)
  })
})

describe('the round trip of a formula row', () => {
  it('brings back a condition that names a link, its escape included', () => {
    const stored = formulaStoredText(`=IF([[id:${CAMPING}][Camping list]]="done";1;0)`, FILE_FORMULA_OPTIONS)
    expect(stored).toBe(`=${ZWSP}IF([[id:${CAMPING}][Camping list]]="done";1;0)`)
    expect(fromSharedText(toSharedText(stored, 'formula'), labelOf, 'formula')).toBe(stored)
    expect(roundTrips(stored, labelOf, 'formula')).toBe(true)
  })

  it('keeps braces as the formula own text', () => {
    const stored = formulaStoredText('="{=1}"', FILE_FORMULA_OPTIONS)
    const row = toSharedText(stored, 'formula')
    expect(row.spans).toEqual([])
    expect(fromSharedText(row, labelOf, 'formula')).toBe(stored)
  })

  it('leaves a sentence row holding a formula as it was', () => {
    const content = 'We need {=2*3} bags'
    expect(toSharedText(content, null).spans).toEqual([{ kind: 'formula', at: 8, body: '2*3' }])
    expect(fromSharedText(toSharedText(content, null), labelOf, null)).toBe(content)
  })
})

describe('the shared text of a row', () => {
  it('holds each piece kept whole as one placeholder character, and its emphasis over the placeholder', () => {
    expect(toSharedText(`Pack *[[id:${CAMPING}][Camping list]] and* [[https://example.com][maps]]`, null)).toEqual({
      text: `Pack ${ATOM_CHAR} and ${ATOM_CHAR}`,
      spans: [
        { kind: 'bold', start: 5, end: 10 },
        { kind: 'pill', at: 5, id: CAMPING },
        { kind: 'web', at: 11, href: 'https://example.com', label: 'maps' },
      ],
    })
  })

  it('counts offsets in UTF-16 units, an emoji as two', () => {
    expect(toSharedText('🚢 *ferry* {=1+2} [[file:assets/a.pdf][a]] ~x~', null)).toEqual({
      text: `🚢 ferry ${ATOM_CHAR} ${ATOM_CHAR} x`,
      spans: [
        { kind: 'bold', start: 3, end: 8 },
        { kind: 'formula', at: 9, body: '1+2' },
        { kind: 'file', at: 11, path: 'assets/a.pdf', label: 'a' },
        { kind: 'code', mark: '~', start: 13, end: 14 },
      ],
    })
  })

  it('reads one emphasis over pieces of several kinds as one span', () => {
    const row = toSharedText(`*Book ~the~ [[id:${CAMPING}][Camping list]] now*`, null)
    expect(row.spans.filter((s) => s.kind === 'bold')).toEqual([{ kind: 'bold', start: 0, end: row.text.length }])
  })

  it('drops a placeholder that has no atom, and an atom that stands on no placeholder', () => {
    const row: SharedRowText = { text: `a${ATOM_CHAR}b`, spans: [{ kind: 'pill', at: 0, id: CAMPING }] }
    expect(fromSharedText(row, labelOf, null)).toBe('ab')
  })

  it('names a mark for every kind of span, each in the document styles', () => {
    const row = toSharedText(`*/_+==a==+_/* ~b~ [[id:${CAMPING}][c]] [[https://example.com][d]] [[file:assets/e.pdf][e]] {=1}`, null)
    const kinds = new Set(row.spans.map((s) => s.kind))
    expect([...kinds].sort()).toEqual(Object.keys(SHARED_TEXT_STYLES).sort())
  })
})

describe('sharedRowOfDelta', () => {
  it('reads each placeholder under an atom mark as one atom, two neighbours given as one piece included', () => {
    const delta = [
      { insert: 'Pack ' },
      { insert: ATOM_CHAR + ATOM_CHAR, attributes: { pill: CAMPING } },
      { insert: ' and ', attributes: { bold: true } },
      { insert: 'maps', attributes: { bold: true, code: '=' } },
      { insert: ATOM_CHAR, attributes: { web: { label: 'maps', href: 'https://example.com' } } },
      { insert: ATOM_CHAR, attributes: { file: { path: 'assets/a.pdf', label: 'a' }, italic: true } },
      { insert: ATOM_CHAR, attributes: { formula: '1+2' } },
      { insert: ATOM_CHAR },
    ]
    expect(sharedRowOfDelta(delta)).toEqual({
      text: `Pack ${ATOM_CHAR}${ATOM_CHAR} and maps${ATOM_CHAR}${ATOM_CHAR}${ATOM_CHAR}${ATOM_CHAR}`,
      spans: [
        { kind: 'pill', at: 5, id: CAMPING },
        { kind: 'pill', at: 6, id: CAMPING },
        { kind: 'bold', start: 7, end: 16 },
        { kind: 'code', mark: '=', start: 12, end: 16 },
        { kind: 'web', at: 16, href: 'https://example.com', label: 'maps' },
        { kind: 'italic', start: 17, end: 18 },
        { kind: 'file', at: 17, path: 'assets/a.pdf', label: 'a' },
        { kind: 'formula', at: 18, body: '1+2' },
      ],
    })
  })

  it('reads a letter typed inside an atom mark as text, and a mark it does not know as nothing', () => {
    const delta = [{ insert: `${ATOM_CHAR}Z${ATOM_CHAR}`, attributes: { pill: CAMPING, colour: 'red', bold: 'yes' } }]
    expect(sharedRowOfDelta(delta)).toEqual({
      text: `${ATOM_CHAR}Z${ATOM_CHAR}`,
      spans: [
        { kind: 'pill', at: 0, id: CAMPING },
        { kind: 'pill', at: 2, id: CAMPING },
      ],
    })
  })

  it('reads back what toSharedText gives, as marks', () => {
    const row = toSharedText(`*Pack* [[id:${CAMPING}][Camping list]] ~now~`, null)
    const { set } = markChanges({ text: row.text, spans: [] }, row)
    // A delta with each character's marks, as Loro gives it for these marks.
    const delta = Array.from({ length: row.text.length }, (_, i) => ({
      insert: row.text.charAt(i),
      attributes: Object.fromEntries(set.filter((m) => m.start <= i && i < m.end).map((m) => [m.key, m.value])),
    }))
    expect(sharedRowOfDelta(delta)).toEqual(row)
  })
})

describe('markChanges', () => {
  const plain = (text: string): SharedRowText => ({ text, spans: [] })

  it('sets nothing and clears nothing for one reading', () => {
    const row = toSharedText(`*Pack* [[id:${CAMPING}][Camping list]]`, null)
    expect(markChanges(row, row)).toEqual({ set: [], clear: [] })
  })

  it('sets bold over a selection, as one mark', () => {
    expect(markChanges(plain('Book the ferry'), toSharedText('Book the *ferry*', null))).toEqual({
      set: [{ key: 'bold', start: 9, end: 14, value: true }],
      clear: [],
    })
  })

  it('clears bold from part of a word', () => {
    expect(markChanges(toSharedText('*Book the ferry*', null), toSharedText('*Book* the ferry', null))).toEqual({
      set: [],
      clear: [{ key: 'bold', start: 4, end: 14 }],
    })
  })

  it("sets code's new marker over the old one, with nothing to clear", () => {
    expect(markChanges(toSharedText('Run ~ferry~', null), toSharedText('Run =ferry=', null))).toEqual({
      set: [{ key: 'code', start: 4, end: 9, value: '=' }],
      clear: [],
    })
  })

  it('sets each atom on its own character, two neighbours with one value too', () => {
    const row = toSharedText(`[[id:${CAMPING}][a]][[id:${CAMPING}][a]] [[https://example.com][b]] [[file:assets/c.pdf][c]] {=1}`, null)
    expect(markChanges(plain(row.text), row).set).toEqual([
      { key: 'pill', start: 0, end: 1, value: CAMPING },
      { key: 'pill', start: 1, end: 2, value: CAMPING },
      { key: 'web', start: 3, end: 4, value: { href: 'https://example.com', label: 'b' } },
      { key: 'file', start: 5, end: 6, value: { path: 'assets/c.pdf', label: 'c' } },
      { key: 'formula', start: 7, end: 8, value: '1' },
    ])
  })

  it('counts places in UTF-16 units, past an emoji', () => {
    const row = toSharedText(`🚢 *ferry* [[id:${CAMPING}][Camping list]]`, null)
    expect(markChanges(plain(row.text), row).set).toEqual([
      { key: 'bold', start: 3, end: 8, value: true },
      { key: 'pill', start: 9, end: 10, value: CAMPING },
    ])
  })

  it('sets an atom whose target changed, and clears one that became text', () => {
    const before: SharedRowText = {
      text: `${ATOM_CHAR}${ATOM_CHAR}`,
      spans: [
        { kind: 'pill', at: 0, id: CAMPING },
        { kind: 'pill', at: 1, id: CAMPING },
      ],
    }
    const after: SharedRowText = { text: `${ATOM_CHAR}${ATOM_CHAR}`, spans: [{ kind: 'pill', at: 0, id: HARBOUR }] }
    expect(markChanges(before, after)).toEqual({
      set: [{ key: 'pill', start: 0, end: 1, value: HARBOUR }],
      clear: [{ key: 'pill', start: 1, end: 2 }],
    })
  })

  it('takes bold off a letter typed at the end of a bold word, where the document grew it', () => {
    // Loro grows bold over a letter typed at its end (SHARED_TEXT_STYLES); the editor says the letter is plain.
    const grown: SharedRowText = { text: 'ferry!', spans: [{ kind: 'bold', start: 0, end: 6 }] }
    expect(markChanges(grown, toSharedText('*ferry*!', null))).toEqual({ set: [], clear: [{ key: 'bold', start: 5, end: 6 }] })
  })

  it('refuses two different texts', () => {
    expect(() => markChanges(plain('ferry'), plain('ferries'))).toThrow('one text')
  })
})

describe('spliceOf', () => {
  it('is null for equal strings', () => {
    expect(spliceOf('same', 'same', 2)).toBeNull()
    expect(spliceOf('', '', null)).toBeNull()
  })

  it('puts an `a` typed into `aaa` where the caret says', () => {
    expect(spliceOf('aaa', 'aaaa', 2)).toEqual({ at: 1, remove: 0, insert: 'a' })
    expect(spliceOf('aaa', 'aaaa', 1)).toEqual({ at: 0, remove: 0, insert: 'a' })
    expect(spliceOf('aaa', 'aaaa', 4)).toEqual({ at: 3, remove: 0, insert: 'a' })
  })

  it('falls back to the common prefix without a caret', () => {
    expect(spliceOf('aaa', 'aaaa', null)).toEqual({ at: 3, remove: 0, insert: 'a' })
    expect(spliceOf('book the ferry', 'book the night ferry', null)).toEqual({ at: 9, remove: 0, insert: 'night ' })
  })

  it('finds a deletion at the caret', () => {
    expect(spliceOf('aaaa', 'aaa', 1)).toEqual({ at: 1, remove: 1, insert: '' })
    expect(spliceOf('book the night ferry', 'book the ferry', 9)).toEqual({ at: 9, remove: 6, insert: '' })
    expect(spliceOf('book the night ferry', 'book the ferry', null)).toEqual({ at: 9, remove: 6, insert: '' })
  })

  it('finds a replacement', () => {
    expect(spliceOf('the cat sat', 'the dog sat', 7)).toEqual({ at: 4, remove: 3, insert: 'dog' })
    expect(spliceOf('abc', 'xyz', null)).toEqual({ at: 0, remove: 3, insert: 'xyz' })
    expect(spliceOf('one two', 'one 2', 5)).toEqual({ at: 4, remove: 3, insert: '2' })
  })

  it('finds a paste, with and without a caret', () => {
    expect(spliceOf('abef', 'abcdef', 4)).toEqual({ at: 2, remove: 0, insert: 'cd' })
    expect(spliceOf('abef', 'abcdef', null)).toEqual({ at: 2, remove: 0, insert: 'cd' })
    expect(spliceOf('', 'pasted', 6)).toEqual({ at: 0, remove: 0, insert: 'pasted' })
  })

  it('ignores a caret that does not fit the change', () => {
    expect(spliceOf('abef', 'abcdef', 1)).toEqual({ at: 2, remove: 0, insert: 'cd' })
    expect(spliceOf('abef', 'abcdef', 99)).toEqual({ at: 2, remove: 0, insert: 'cd' })
    expect(spliceOf('abef', 'abcdef', -1)).toEqual({ at: 2, remove: 0, insert: 'cd' })
  })

  it('applies back to the original text', () => {
    const cases: Array<[string, string, number | null]> = [
      ['aaa', 'aaaa', 2],
      ['hello world', 'hello', 5],
      ['hello', 'hello world', 11],
      ['abcabc', 'abcXabc', 4],
      ['x', '', 0],
      ['', 'x', 1],
      [`Pack ${ATOM_CHAR} maps`, `Pack ${ATOM_CHAR} and maps`, 10],
    ]
    for (const [before, after, caret] of cases) {
      const s = spliceOf(before, after, caret)
      if (s === null) throw new Error('expected a splice')
      const { at, remove, insert } = s
      expect(before.slice(0, at) + insert + before.slice(at + remove)).toBe(after)
    }
  })

  it('never splits a surrogate pair', () => {
    // 😀 is \ud83d\ude00 and 😁 is \ud83d\ude01: they share a high half.
    expect(spliceOf('a😀b', 'a😁b', null)).toEqual({ at: 1, remove: 2, insert: '😁' })
    expect(spliceOf('a😀b', 'a😀😀b', 5)).toEqual({ at: 3, remove: 0, insert: '😀' })
    // 🚢 is \ud83d\udea2 and 🚣 is \ud83d\udea3: typed after the ship, with the caret, the high half they share stays whole.
    expect(spliceOf('🚢', '🚢🚣', 4)).toEqual({ at: 2, remove: 0, insert: '🚣' })
  })
})
