// Where a row added by hand shows in a list a view orders (backlog #2153).
import { describe, expect, it } from 'vitest'
import { heldParts, holdRows, viewPlaces, withHeldRows } from './held-order.js'
import type { BlockWithPlacement } from './types/block.js'
import type { HeldRun } from './types/held-rows.js'
import { row } from './outline-test-rows.js'

const group = (key: string) => ({ key, label: key, nodeId: null })

/** A list in its view's order: `A:pear` stands in group A. */
function list(...names: string[]): BlockWithPlacement[] {
  const rows = names.map((name, i) => {
    const [head, id = head ?? ''] = name.includes(':') ? name.split(':') : [undefined, name]
    return { ...row(id, 'home', `a${i}`), view: { rank: i, group: head === undefined ? null : group(head), sorted: true } }
  })
  return viewPlaces(rows)
}
const ids = (rows: readonly BlockWithPlacement[]) => rows.map((r) => r.block.id).join(' ')
/** The list shown once the view has put the new rows where it would. */
const shown = (natural: BlockWithPlacement[], runs: readonly HeldRun[]) => ids(withHeldRows(natural, runs))

describe('a row added by hand', () => {
  it('stays after the row it was made under, wherever the view would put it', () => {
    const runs = holdRows([], ['new'], { after: 'fig' }, list('apple', 'fig', 'pear'))
    expect(shown(list('new', 'apple', 'fig', 'pear'), runs)).toBe('apple fig new pear')
    expect(shown(list('apple', 'fig', 'pear', 'new'), runs)).toBe('apple fig new pear')
  })

  it('and before the row Enter was pressed at the start of', () => {
    const runs = holdRows([], ['new'], { before: 'fig' }, list('apple', 'fig', 'pear'))
    expect(shown(list('apple', 'fig', 'new', 'pear'), runs)).toBe('apple new fig pear')
  })

  it('keeps a run in the order typed, a row made amid it in its place', () => {
    const natural = list('one', 'three', 'two', 'half', 'apple', 'fig')
    let runs = holdRows([], ['one'], { after: 'apple' }, list('apple', 'fig'))
    runs = holdRows(runs, ['two'], { after: 'one' }, list('apple', 'one', 'fig'))
    runs = holdRows(runs, ['three'], { after: 'two' }, list('apple', 'one', 'two', 'fig'))
    runs = holdRows(runs, ['half'], { before: 'two' }, list('apple', 'one', 'two', 'three', 'fig'))
    expect(runs).toHaveLength(1)
    expect(shown(natural, runs)).toBe('apple one half two three fig')
    // A second row made under the older row goes right after it, above the run.
    expect(shown(list('apple', 'one', 'late', 'fig'), holdRows(runs, ['late'], { after: 'apple' }, list('apple', 'one', 'fig')))).toBe('apple late one fig')
  })

  it('stays among its other neighbours when the row beside it moves', () => {
    const runs = holdRows([], ['new'], { after: 'fig' }, list('apple', 'date', 'fig', 'pear', 'quince'))
    expect(shown(list('fig', 'apple', 'date', 'new', 'pear', 'quince'), runs)).toBe('fig apple date new pear quince')
    // And when it goes.
    expect(shown(list('new', 'apple', 'date', 'pear', 'quince'), runs)).toBe('apple date new pear quince')
  })

  it('keeps its place for a redo while an undo has it away', () => {
    let runs = holdRows([], ['one'], { after: 'apple' }, list('apple', 'fig'))
    runs = holdRows(runs, ['two'], { after: 'one' }, list('apple', 'one', 'fig'))
    expect(shown(list('two', 'apple', 'fig'), runs)).toBe('apple two fig')
    expect(shown(list('two', 'one', 'apple', 'fig'), runs)).toBe('apple one two fig')
  })

  it('goes nearest the row it was made beside, whatever rows the window holds past it', () => {
    const natural = list('new', 'late', 'apple', 'fig', 'pear')
    const under = holdRows([], ['new'], { after: 'fig' }, list('apple', 'fig', 'pear'))
    expect(shown(natural, holdRows(under, ['late'], { after: 'fig' }, list('apple', 'fig')))).toBe('apple fig late new pear')
    const above = holdRows([], ['new'], { before: 'fig' }, list('apple', 'fig', 'pear'))
    expect(shown(natural, holdRows(above, ['late'], { before: 'fig' }, list('fig', 'pear')))).toBe('apple new late fig pear')
    // Two in one gap, one made after the row above it and one before the row below.
    const both = holdRows(under, ['late'], { before: 'pear' }, list('pear'))
    expect(shown(natural, both)).toBe('apple fig new late pear')
  })

  it('goes at an end of the list, and alone in an empty one', () => {
    expect(shown(list('new', 'apple', 'fig'), holdRows([], ['new'], { end: 'last' }, list('apple', 'fig')))).toBe('apple fig new')
    expect(shown(list('apple', 'fig', 'new'), holdRows([], ['new'], { end: 'first' }, list('apple', 'fig')))).toBe('new apple fig')
    expect(shown(list('b', 'a'), holdRows([], ['a', 'b'], { end: 'last' }, []))).toBe('a b')
  })

  it('stays in the group of the row it was made beside, whose head it takes when it is first', () => {
    const before = list('A:apple', 'A:fig', 'B:pear', 'B:quince')
    const after = holdRows([], ['new'], { after: 'fig' }, before)
    const rows = viewPlaces(withHeldRows(list('A:apple', 'A:fig', 'B:pear', 'B:quince', 'C:new'), after))
    expect(rows.map((r) => `${r.view?.group?.key ?? ''}${r.view?.headed === true ? '*' : ''}:${r.block.id}`)).toEqual([
      'A*:apple',
      'A:fig',
      'A:new',
      'B*:pear',
      'B:quince',
    ])
    const first = viewPlaces(withHeldRows(list('A:apple', 'A:fig', 'B:pear', 'B:quince', 'C:new'), holdRows([], ['new'], { before: 'pear' }, before)))
    expect(first.map((r) => `${r.view?.group?.key ?? ''}${r.view?.headed === true ? '*' : ''}:${r.block.id}`)).toEqual([
      'A*:apple',
      'A:fig',
      'B*:new',
      'B:pear',
      'B:quince',
    ])
  })

  it('shows once, and hides no other row, whatever the runs name', () => {
    const runs: HeldRun[] = [
      { ids: ['a', 'gone'], above: ['c'], below: ['b'], side: 'after', group: null },
      { ids: ['b'], above: ['c'], below: [], side: 'after', group: null },
    ]
    const parts = heldParts(
      {
        length: 4,
        indexes: new Map([
          ['a', 0],
          ['b', 1],
          ['c', 2],
        ]),
        groupAt: () => null,
      },
      runs,
    )
    expect(parts).toEqual([
      { from: 2, to: 3 },
      { held: ['a'], group: null },
      { held: ['b'], group: null },
      { from: 3, to: 4 },
    ])
  })

  it('dropped again elsewhere in the list, leaves the place it was held at', () => {
    const runs = holdRows([], ['new'], { after: 'apple' }, list('apple', 'fig', 'pear'))
    expect(shown(list('apple', 'fig', 'new', 'pear'), holdRows(runs, ['new'], { after: 'fig' }, list('apple', 'new', 'fig', 'pear')))).toBe(
      'apple fig new pear',
    )
  })
})
