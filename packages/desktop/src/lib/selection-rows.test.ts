import { describe, expect, it } from 'vitest'
import { menuPropertyTargets, menuTagTargets, rangeKeys, selectedNodes, widenedSelection } from './selection-rows.js'
import type { KnownRow, VisibleRow } from './visible-rows.js'
import { present } from '@aleph/shared'

// Only the keys are read here.
const rows = (...keys: string[]) => keys.map((key) => ({ key }) as VisibleRow)

describe('rangeKeys', () => {
  const list = rows('a', 'b', 'c', 'd')

  it('takes every row between the two, inclusive, in order', () => {
    expect(rangeKeys(list, 'b', 'd')).toEqual(['b', 'c', 'd'])
  })

  it('works upward too', () => {
    expect(rangeKeys(list, 'd', 'b')).toEqual(['b', 'c', 'd'])
  })

  it('an anchor no longer on screen yields just the clicked row', () => {
    expect(rangeKeys(list, 'gone', 'c')).toEqual(['c'])
  })
})

// A tree of rows as the model walks it: each list's keys shared by its
// rows, each row knowing its parent and its section.
interface Node {
  key: string
  children?: Node[]
  /** The row's References section, listed after its children. */
  references?: Node[]
  /** The row's table's value rows, listed before its children. */
  values?: Node[]
}

function node(key: string, children: Node[] = [], extra: Omit<Node, 'key' | 'children'> = {}): Node {
  return { key, children, ...extra }
}

function tree(top: Node[], references: Node[] = []): VisibleRow[] {
  const out: VisibleRow[] = []
  const list = (nodes: Node[], parent: VisibleRow | null, inReferences: boolean, inProperties: boolean) => {
    const listKeys = nodes.map((n) => n.key)
    nodes.forEach((n, listAt) => {
      const row = {
        key: n.key,
        parent,
        depth: parent === null ? 0 : parent.depth + 1,
        listKeys,
        listAt,
        inReferences,
        inProperties,
      } as unknown as VisibleRow
      out.push(row)
      if (n.values) list(n.values, row, inReferences, true)
      if (n.children) list(n.children, row, inReferences, inProperties)
      if (n.references) list(n.references, row, true, inProperties)
    })
  }
  list(top, null, false, false)
  list(references, null, true, false)
  return out
}

const keys = (set: Set<string>) => [...set].sort()
const find = (list: VisibleRow[], key: string) => present(list.find((r) => r.key === key))

describe('widenedSelection', () => {
  // a
  //   a1
  //   a2
  //     a2x
  //     a2y
  //   a3
  // b
  const page = tree([
    node('a', [node('a1'), node('a2', [node('a2x'), node('a2y')]), node('a3')]),
    node('b'),
  ])

  it('from a row, takes its siblings, each with its branch', () => {
    const got = widenedSelection(page, new Set(), find(page, 'a1'))
    expect(keys(got)).toEqual(['a1', 'a2', 'a2x', 'a2y', 'a3'])
  })

  it('with the siblings selected, takes their parent', () => {
    const siblings = new Set(['a1', 'a2', 'a2x', 'a2y', 'a3'])
    expect(keys(widenedSelection(page, siblings))).toEqual(['a', 'a1', 'a2', 'a2x', 'a2y', 'a3'])
  })

  it('with the parent selected, takes the parent’s siblings', () => {
    const parent = new Set(['a', 'a1', 'a2', 'a2x', 'a2y', 'a3'])
    expect(keys(widenedSelection(page, parent))).toEqual(['a', 'a1', 'a2', 'a2x', 'a2y', 'a3', 'b'])
  })

  it('climbs one level per step from a deep row, up to the page', () => {
    let set = widenedSelection(page, new Set(), find(page, 'a2x'))
    expect(keys(set)).toEqual(['a2x', 'a2y'])
    set = widenedSelection(page, set)
    expect(keys(set)).toEqual(['a2', 'a2x', 'a2y'])
    set = widenedSelection(page, set)
    expect(keys(set)).toEqual(['a1', 'a2', 'a2x', 'a2y', 'a3'])
    set = widenedSelection(page, set)
    expect(keys(set)).toEqual(['a', 'a1', 'a2', 'a2x', 'a2y', 'a3'])
    set = widenedSelection(page, set)
    expect(keys(set)).toEqual(['a', 'a1', 'a2', 'a2x', 'a2y', 'a3', 'b'])
    // Every row: a further step changes nothing.
    expect(keys(widenedSelection(page, set))).toEqual(['a', 'a1', 'a2', 'a2x', 'a2y', 'a3', 'b'])
  })

  it('a row with no siblings is taken alone first, then its parent', () => {
    const only = tree([node('p', [node('c', [node('g')])])])
    let set = widenedSelection(only, new Set(), find(only, 'c'))
    expect(keys(set)).toEqual(['c', 'g'])
    set = widenedSelection(only, set)
    expect(keys(set)).toEqual(['c', 'g', 'p'])
  })

  it('from a top-level row, the first step is every row', () => {
    expect(keys(widenedSelection(page, new Set(), find(page, 'b')))).toEqual(['a', 'a1', 'a2', 'a2x', 'a2y', 'a3', 'b'])
  })

  it('a clicked row paints with its branch, and its siblings join', () => {
    expect(keys(widenedSelection(page, new Set(['a2'])))).toEqual(['a1', 'a2', 'a2x', 'a2y', 'a3'])
  })

  it('keeps what was selected while it widens', () => {
    // b and a2x selected by Cmd+click: a2x's siblings join, b stays.
    expect(keys(widenedSelection(page, new Set(['b', 'a2x'])))).toEqual(['a', 'a1', 'a2', 'a2x', 'a2y', 'a3', 'b'])
    const some = tree([node('a', [node('a1'), node('a2')]), node('b', [node('b1'), node('b2')])])
    expect(keys(widenedSelection(some, new Set(['a1', 'b2'])))).toEqual(['a1', 'a2', 'b1', 'b2'])
  })

  it('a branch leaves a row’s table and References out', () => {
    const withTable = tree([
      node('a', [node('a1'), node('a2')], { values: [node('value:v1')], references: [node('ref1', [node('ref1a')])] }),
      node('b'),
    ])
    const set = widenedSelection(withTable, new Set(['a']))
    expect(keys(set)).toEqual(['a', 'a1', 'a2', 'b'])
  })

  it('inside References, siblings are the section’s entries, and the climb reaches the page', () => {
    const withRefs = tree([node('a'), node('b')], [node('r1', [node('r1a')]), node('r2')])
    let set = widenedSelection(withRefs, new Set(), find(withRefs, 'r1'))
    expect(keys(set)).toEqual(['r1', 'r1a', 'r2'])
    set = widenedSelection(withRefs, set)
    expect(keys(set)).toEqual(['a', 'b', 'r1', 'r1a', 'r2'])
  })

  it('a value row’s siblings are the field’s values, then the row that holds the table', () => {
    const withTable = tree([node('a', [node('a1')], { values: [node('value:v1'), node('value:v2')] }), node('b')])
    let set = widenedSelection(withTable, new Set(), find(withTable, 'value:v1'))
    expect(keys(set)).toEqual(['value:v1', 'value:v2'])
    set = widenedSelection(withTable, set)
    expect(keys(set)).toEqual(['a', 'a1', 'value:v1', 'value:v2'])
  })

  it('in the continuous calendar, the ladder stops at the caret’s day: every row of it, no other day', () => {
    const days = tree([node('day1', [node('x', [node('x1')]), node('y')]), node('day2', [node('z')])])
    for (const d of ['day1', 'day2']) (find(days, d) as unknown as { stayOpen: boolean }).stayOpen = true
    let set = widenedSelection(days, new Set(), find(days, 'x1'))
    expect(keys(set)).toEqual(['x1'])
    set = widenedSelection(days, set)
    expect(keys(set)).toEqual(['x', 'x1'])
    set = widenedSelection(days, set)
    expect(keys(set)).toEqual(['x', 'x1', 'y'])
    set = widenedSelection(days, set)
    expect(keys(set)).toEqual(['x', 'x1', 'y'])
  })
})

describe('selectedNodes', () => {
  const known = (key: string, blockId: string, extra: Partial<KnownRow> = {}) =>
    ({ key, blockId, placementId: key, propertyValueId: null, el: null, ...extra }) as KnownRow
  const model = (...all: KnownRow[]) => ({ known: () => all })

  it('takes every selected row, a child under its parent too, and a clone’s two places once', () => {
    const rows = model(known('a', 'soup'), known('b', 'rinse'), known('c', 'bread'), known('d', 'soup'))
    expect(selectedNodes(rows, new Set(['a', 'b', 'd']))).toEqual(['soup', 'rinse'])
  })

  it('gives the menu the selection’s nodes on a selected row alone, of two or more', () => {
    const rows = model(known('a', 'soup'), known('b', 'rinse'), known('c', 'bread'))
    const two = new Set(['a', 'b'])
    expect(menuPropertyTargets(rows, two, 'a', false)).toEqual(['soup', 'rinse'])
    expect(menuPropertyTargets(rows, two, 'c', false)).toBeNull()
    expect(menuPropertyTargets(rows, two, 'a', true)).toBeNull()
    expect(menuPropertyTargets(rows, new Set(['a']), 'a', false)).toBeNull()
  })

  it('leaves out a value row, and takes a row the window leaves out', () => {
    const value = known('value:v1', 'grandmother', { placementId: null, propertyValueId: 'v1' })
    const rows = model(known('a', 'soup', { el: null }), value)
    expect(selectedNodes(rows, new Set(['a', 'value:v1']))).toEqual(['soup'])
  })

  it('gives the menu’s Add tag the nodes the toolbar’s takes, value rows left out', () => {
    const value = known('value:v1', 'grandmother', { placementId: null, propertyValueId: 'v1' })
    const rows = model(known('a', 'soup'), known('b', 'rinse'), value)
    expect(menuTagTargets(rows, new Set(['a', 'b', 'value:v1']), 'value:v1')).toEqual(['soup', 'rinse'])
    // One node among them is tagged alone; values alone leave nothing to tag.
    expect(menuTagTargets(rows, new Set(['a', 'value:v1']), 'a')).toEqual(['soup'])
    const values = model(value, known('value:v2', 'aunt', { placementId: null, propertyValueId: 'v2' }))
    expect(menuTagTargets(values, new Set(['value:v1', 'value:v2']), 'value:v1')).toEqual([])
    expect(menuTagTargets(rows, new Set(['a', 'b']), 'value:v1')).toBeNull()
  })
})
