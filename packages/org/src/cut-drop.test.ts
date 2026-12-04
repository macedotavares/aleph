// What a cut drops, what a set of cuts answers for, and how a file is scanned
// (O13 of the test audit): `dropSubtree`, `drop` and `dropAll` take subtrees
// out of what a render may reuse, `CutSet` asks the cut that holds one, and
// `scanFile` reads one of the folder's files by the node its top names.

import { describe, expect, it } from 'vitest'
import { CutSet, HeadingCut } from './cut.js'
import { scanFile } from './sections.js'

const heading = (level: number, title: string, id: string) => `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:END:\n`

const TEXT = heading(1, 'A', 'a') + heading(2, 'A1', 'a1') + heading(1, 'B', 'b') + heading(2, 'B1', 'b1') + heading(3, 'B2', 'b2')

/** Each block of the text, with the block it sits under. */
const HELD: ReadonlyArray<readonly [string, string]> = [
  ['a', 'home'],
  ['a1', 'a'],
  ['b', 'home'],
  ['b1', 'b'],
  ['b2', 'b1'],
]

describe('what a cut drops', () => {
  it('keeps every subtree a cut has not dropped', () => {
    const cut = new HeadingCut(TEXT, 'home')
    for (const [id, parent] of HELD) expect(cut.holds(id, parent), id).toBe(true)
    expect(cut.holds('a', 'b')).toBe(false)
    expect(cut.holds('missing', 'home')).toBe(false)
  })

  it('drops a heading’s subtree alone: its own and every heading under it, no other', () => {
    const cut = new HeadingCut(TEXT, 'home')
    cut.dropSubtree(cut.topIndex('b'))
    expect(cut.holds('b', 'home')).toBe(false)
    expect(cut.holds('b1', 'b')).toBe(false)
    expect(cut.holds('b2', 'b1')).toBe(false)
    expect(cut.holds('a', 'home')).toBe(true)
    expect(cut.holds('a1', 'a')).toBe(true)
  })

  it('drops a block’s subtrees and the subtrees above them, leaving the others', () => {
    const cut = new HeadingCut(TEXT, 'home')
    cut.drop('b1')
    expect(cut.holds('b1', 'b')).toBe(false)
    expect(cut.holds('b', 'home')).toBe(false)
    expect(cut.holds('a', 'home')).toBe(true)
    // A block the cut does not hold drops nothing.
    cut.drop('missing')
    expect(cut.holds('a1', 'a')).toBe(true)
  })

  it('drops every subtree at once for a file that renders whole', () => {
    const cut = new HeadingCut(TEXT, 'home')
    cut.dropAll()
    for (const [id, parent] of HELD) expect(cut.holds(id, parent), id).toBe(false)
  })

  it('names the level-1 heading of a block, and none for a block held twice or not at all', () => {
    const cut = new HeadingCut(TEXT, 'home')
    expect(cut.topIndex('a')).toBe(0)
    expect(cut.topIndex('b')).toBe(2)
    expect(cut.topIndex('b1')).toBe(-1)
    expect(cut.topIndex('missing')).toBe(-1)
    const twice = new HeadingCut(heading(1, 'A', 'a') + heading(1, 'A again', 'a'), 'home')
    expect(twice.topIndex('a')).toBe(-1)
  })
})

describe('several cuts asked as one', () => {
  const month = new HeadingCut(heading(1, 'M', 'm') + heading(2, 'M1', 'm1'), 'library')
  const page = new HeadingCut(heading(1, 'P', 'p') + heading(2, 'P1', 'p1'), 'library')
  const set = new CutSet((blockId) => (blockId === 'p' || blockId === 'p1' ? page : blockId === 'm' || blockId === 'm1' ? month : null))

  it('holds a subtree where the cut that has it holds it', () => {
    expect(set.holds('m', 'library')).toBe(true)
    expect(set.holds('p', 'library')).toBe(true)
    expect(set.holds('x', 'library')).toBe(false)
    // The answer is the one `of` gives, the walk's own: it names the cut, and the cut answers for the text.
    expect(set.holds('p1', 'p')).toBe(true)
  })

  it('gives a subtree’s text at the level asked, from the cut that holds it', () => {
    expect(set.get('p', 'library', 2)).toBe(heading(2, 'P', 'p') + heading(3, 'P1', 'p1'))
    expect(set.get('m', 'library', 1)).toBe(heading(1, 'M', 'm') + heading(2, 'M1', 'm1'))
    expect(set.get('x', 'library', 1)).toBeUndefined()
  })
})

describe('one of the folder’s files, scanned by the node its top names', () => {
  it('gives the headings to the node the top’s drawer names, which owns the top’s lines', () => {
    const top = ':PROPERTIES:\n:ID: month-node\n:END:\n'
    const { sections, node } = scanFile(top + heading(1, 'One', 'b1') + heading(2, 'Two', 'b2'), 'library')
    expect(node).toBe('month-node')
    expect(sections.byId.get('month-node')).toEqual({ own: top, children: ['b1'] })
    expect(sections.byId.get('b1')?.children).toEqual(['b2'])
    expect(sections.places.get('b1')).toEqual(['month-node'])
    expect(sections.places.get('b2')).toEqual(['b1'])
  })

  it('gives the headings to the parent for a file with no such drawer, a Library month', () => {
    const { sections, node } = scanFile(heading(1, 'One', 'b1'), 'library')
    expect(node).toBe('library')
    expect(sections.byId.get('library')).toEqual({ own: '', children: ['b1'] })
    expect(sections.places.get('b1')).toEqual(['library'])
  })

  it('takes a text with no headings as its top alone', () => {
    const top = ':PROPERTIES:\n:ID: lone\n:END:\n'
    const { sections, node } = scanFile(top, 'library')
    expect(node).toBe('lone')
    expect(sections.byId.get('lone')).toEqual({ own: top, children: [] })
  })
})
