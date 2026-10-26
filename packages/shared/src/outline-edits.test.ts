import { describe, expect, it } from 'vitest'
import { applyOutlineOps, indentEdit, movesInsideItself, outdentEdit, rowsMovedBy } from './outline-edits.js'
import type { BlockWithPlacement, RowFacts } from './types/block.js'
import type { TaskState } from './types/block.js'

const facts = (children: number, total = 0, done = 0): RowFacts => ({ places: 1, children, tasks: { done, total }, fields: 'none', links: {} })

function row(id: string, parentId: string, position: string, more: { facts?: RowFacts; task?: TaskState; hideDone?: boolean; isClone?: boolean } = {}): BlockWithPlacement {
  return {
    block: {
      id,
      content: id,
      type: null,
      kind: null,
      createdAt: 0,
      updatedAt: 0,
      ...(more.task !== undefined ? { task: more.task } : {}),
      ...(more.hideDone ? { view: { sort: null, groupPropertyId: null, hideDone: true, showFields: null, showPath: false } } : {}),
    },
    placement: { id: `p-${id}`, blockId: id, parentId, position, createdAt: 0, isReference: false },
    placementCount: 1,
    referenceCount: 1,
    ...(more.facts !== undefined ? { facts: more.facts } : {}),
    ...(more.isClone !== undefined ? { isClone: more.isClone } : {}),
  }
}

// home: a, b (task), c; a: a1; the page's root row shows `home` in `root`.
function outline() {
  const a = row('a', 'home', 'a0', { facts: facts(1) })
  const b = row('b', 'home', 'a1', { task: 'done', facts: facts(0) })
  const c = row('c', 'home', 'a2', { facts: facts(0) })
  const a1 = row('a1', 'a', 'a0', { facts: facts(0) })
  const home = row('home', 'root', 'a0', { facts: facts(3, 1, 1) })
  const lists = new Map<string, readonly BlockWithPlacement[]>([
    ['root', [home]],
    ['home', [a, b, c]],
    ['a', [a1]],
  ])
  return { a, b, c, a1, home, lists }
}

describe('Tab at the key', () => {
  it('moves the row last under the row above, and counts it there', () => {
    const { a, b, lists } = outline()
    const made = indentEdit(b, a, lists.get('a')!)!
    const out = applyOutlineOps(lists, made.edit.ops)
    expect(out.get('home')!.map((r) => r.block.id)).toEqual(['a', 'c'])
    expect(out.get('a')!.map((r) => r.block.id)).toEqual(['a1', 'b'])
    expect(out.get('a')![1]!.placement.parentId).toBe('a')
    // The row above gains a row and a done task; home loses them.
    expect(out.get('home')![0]!.facts).toMatchObject({ children: 2, tasks: { done: 1, total: 1 } })
    expect(out.get('root')![0]!.facts).toMatchObject({ children: 2, tasks: { done: 0, total: 0 } })
  })

  it('takes a closed row with no rows as an empty list, and a closed one with rows as unread', () => {
    const { b, c } = outline()
    const made = indentEdit(c, b, null)!
    expect(made.lists.get('b')).toEqual([])
    const withRows = row('w', 'home', 'a1', { facts: facts(2) })
    expect(indentEdit(c, withRows, null)).toBeNull()
  })

  it('leaves a clone above, a list a view orders, and a second place of a node to the main process', () => {
    const { a, b, lists } = outline()
    expect(indentEdit(b, { ...a, isClone: true }, lists.get('a')!)).toBeNull()
    expect(indentEdit(b, row('v', 'home', 'a0', { hideDone: true, facts: facts(0) }), [])).toBeNull()
    expect(indentEdit(b, a, [row('b', 'a', 'a0')])).toBeNull()
  })

  it('leaves a done task out of a parent whose view hides done tasks', () => {
    const { b, lists } = outline()
    const hiding = row('h', 'home', 'a05', { hideDone: true, facts: facts(0) })
    const held = new Map(lists)
    held.set('home', [...lists.get('home')!, hiding])
    const op = { kind: 'move' as const, placementId: b.placement.id, blockId: 'b', from: { parentId: 'home', position: 'a1' }, to: { parentId: 'h', position: 'a0' } }
    const out = applyOutlineOps(held, [op])
    expect(out.get('home')!.find((r) => r.block.id === 'h')!.facts).toMatchObject({ children: 0 })
  })
})

describe('Shift+Tab at the key', () => {
  it('moves the row right after its parent', () => {
    const { a, a1, lists } = outline()
    const made = outdentEdit(a1, a, lists.get('home')!, false)!
    const out = applyOutlineOps(lists, made.edit.ops)
    expect(out.get('home')!.map((r) => r.block.id)).toEqual(['a', 'a1', 'b'].concat('c'))
    expect(out.get('a')).toEqual([])
  })

  it('leaves an emptied wrapper and two rows at one position to the main process', () => {
    const { a, a1, b, lists } = outline()
    expect(outdentEdit(a1, a, lists.get('home')!, true)).toBeNull()
    expect(outdentEdit(a1, a, [a, { ...b, placement: { ...b.placement, position: 'a0' } }], false)).toBeNull()
  })
})

describe('a list read before an edit', () => {
  it('is brought up to it from the moved row as the edit found it', () => {
    const { a, b, lists } = outline()
    const made = indentEdit(b, a, lists.get('a')!)!
    const known = rowsMovedBy(lists, made.edit.ops)
    // The read holds `a`'s rows alone, from before the edit.
    const read = new Map<string, readonly BlockWithPlacement[]>([['a', lists.get('a')!]])
    const out = applyOutlineOps(read, made.edit.ops, known)
    expect(out.get('a')!.map((r) => r.block.id)).toEqual(['a1', 'b'])
  })
})

describe('a row under its own subtree', () => {
  it('is found in the lists the window shows', () => {
    const { a, a1, lists } = outline()
    const op = { kind: 'move' as const, placementId: a.placement.id, blockId: 'a', from: { parentId: 'home', position: 'a0' }, to: { parentId: a1.block.id, position: 'a0' } }
    expect(movesInsideItself(lists, [op])).toBe(true)
    expect(movesInsideItself(lists, [{ ...op, to: { parentId: 'c', position: 'a0' } }])).toBe(false)
  })
})
