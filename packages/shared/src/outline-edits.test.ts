import { describe, expect, it } from 'vitest'
import {
  applyOutlineOps,
  childEdit,
  configMoveRefused,
  configRowOf,
  configSplitEdit,
  configSplitRefused,
  idLinks,
  indentEdit,
  linesEdit,
  mergeEdit,
  movesDoneOutOfSight,
  movesInsideItself,
  outdentEdit,
  removeEdit,
  rowsEdit,
  rowsMovedBy,
  slotEdit,
  splitEdit,
  tickEdit,
  withFillTokens,
  type Merge,
} from './outline-edits.js'
import type { BlockWithPlacement, RowFacts } from './types/block.js'
import type { TaskState } from './types/block.js'
import type { MadeUnder } from './types/outline-edit.js'
import { FIELDS_KIND, TEMPLATE_KIND } from './types/block.js'
import { PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID } from './constants/index.js'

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

// A gesture's move under a new parent carries a token, which names the
// fill from the row above it makes (docs/plans/field-from-parent.md).
describe('a move’s fill token', () => {
  const move = (from: string, to: string, extra: { fill?: string; unfill?: string } = {}) =>
    ({ kind: 'move' as const, placementId: `p-${from}-${to}`, blockId: 'r', from: { parentId: from, position: 'a0' }, to: { parentId: to, position: 'b0' }, ...extra })
  let n = 0
  const token = () => `t${++n}`

  it('goes on each move under a new parent, and on nothing else', () => {
    n = 0
    const edit = { ops: [move('a', 'b'), move('a', 'a'), { kind: 'text' as const, blockId: 'r', content: 'x', before: '', at: 1 }, move('b', 'c')] }
    const out = withFillTokens(edit, token)
    expect(out.ops.map((op) => (op.kind === 'move' ? op.fill ?? null : null))).toEqual(['t1', null, null, 't2'])
  })

  it('leaves a move that carries one, or an undo’s move back, as it is', () => {
    const edit = { ops: [move('a', 'b', { fill: 'kept' }), move('b', 'a', { unfill: 'kept' })] }
    expect(withFillTokens(edit, token)).toBe(edit)
  })
})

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

describe('Enter at the key', () => {
  const made = { blockId: 'n', placementId: 'p-n', at: 7 }

  it('cuts the row to its head and makes a row after it with the tail, counted in its parent', () => {
    const { b, lists } = outline()
    const split = splitEdit({ row: b, list: lists.get('home')!, children: null, head: 'b', tail: 'tail', before: 'btail', where: 'after', made, task: 'todo' })!
    expect(split.edit.ops.map((op) => op.kind)).toEqual(['text', 'create'])
    const out = applyOutlineOps(lists, split.edit.ops, split.rows)
    expect(out.get('home')!.map((r) => r.block.content)).toEqual(['a', 'b', 'tail', 'c'])
    const row = out.get('home')![2]!
    expect(row.block).toEqual({ id: 'n', content: 'tail', type: null, kind: null, createdAt: 7, updatedAt: 7, task: 'todo' })
    expect(row.placement).toMatchObject({ id: 'p-n', parentId: 'home', createdAt: 7, isReference: false })
    expect(out.get('home')![1]!.block).toMatchObject({ content: 'b', updatedAt: 7 })
    // home counts one row more, and one task more.
    expect(out.get('root')![0]!.facts).toMatchObject({ children: 4, tasks: { done: 1, total: 2 } })
  })

  it('makes an empty row above at the row’s start, its text left as it is', () => {
    const { b, lists } = outline()
    const split = splitEdit({ row: b, list: lists.get('home')!, children: null, head: '', tail: 'b', before: 'b', where: 'above', made, task: null })!
    expect(split.edit.ops.map((op) => op.kind)).toEqual(['create'])
    expect(applyOutlineOps(lists, split.edit.ops, split.rows).get('home')!.map((r) => r.block.content)).toEqual(['a', '', 'b', 'c'])
  })

  it('makes the first row among the row’s own, and tints the tail’s links from the row’s', () => {
    const { a, lists } = outline()
    const linked = { ...a, facts: { ...a.facts!, links: { x: ['idea'] } } }
    const split = splitEdit({ row: linked, list: lists.get('home')!, children: lists.get('a')!, head: 'a', tail: 'see [[id:x][X]]', before: 'asee [[id:x][X]]', where: 'first', made, task: null })!
    const out = applyOutlineOps(lists, split.edit.ops, split.rows)
    expect(out.get('a')!.map((r) => r.block.id)).toEqual(['n', 'a1'])
    expect(out.get('a')![0]!.facts?.links).toEqual({ x: ['idea'] })
    expect(out.get('a')![0]!.block.type).toBe('link')
  })

  it('leaves a link whose node’s tags it doesn’t hold, and a row a view orders, to the main process', () => {
    const { b, lists } = outline()
    expect(splitEdit({ row: b, list: lists.get('home')!, children: null, head: 'b', tail: '[[id:y][Y]]', before: 'b[[id:y][Y]]', where: 'after', made, task: null })).toBeNull()
    const viewed = { ...b, view: { rank: 0, group: null, sorted: true } }
    expect(splitEdit({ row: viewed, list: lists.get('home')!, children: null, head: 'b', tail: 't', before: 'bt', where: 'after', made, task: null })).toBeNull()
  })
})

describe('Shift+Enter at the key', () => {
  const made = { blockId: 'n', placementId: 'p-n', at: 7 }

  it('makes an empty row first under the row', () => {
    const { a, lists } = outline()
    const child = childEdit(a, lists.get('a')!, made)!
    expect(applyOutlineOps(lists, child.edit.ops, child.rows).get('a')!.map((r) => r.block.id)).toEqual(['n', 'a1'])
  })

  it('makes a clone a wrapper first, and the row under it alone', () => {
    const { c, lists } = outline()
    const clone = { ...c, isClone: true, tags: ['idea'] }
    const held = new Map(lists)
    held.set('home', lists.get('home')!.map((r) => (r.block.id === 'c' ? clone : r)))
    const child = childEdit(clone, null, made, { id: 'w', content: '[[id:c][c]]', at: 7 })!
    expect(child.edit.ops.map((op) => op.kind)).toEqual(['reify', 'create'])
    const out = applyOutlineOps(held, child.edit.ops, child.rows)
    const wrapper = out.get('home')!.find((r) => r.block.id === 'w')!
    expect(wrapper.placement.id).toBe('p-c')
    expect(wrapper.facts).toMatchObject({ children: 1, links: { c: ['idea'] } })
    expect(out.get('w')!.map((r) => r.block.id)).toEqual(['n'])
  })
})

// A link alone on a row is a place of its node (docs/plans/exact-clones.md).
// A gesture that makes one, takes one away, or writes a row into one or out
// of one lands at the key: the rows it makes, writes and takes away are as
// the read gives them, and the node's other rows take their clone mark with
// the change set, as a wrapper's node's do (P4, What lands with the change
// set).
describe('a link alone on a row, at the key', () => {
  const made = { blockId: 'n', placementId: 'p-n', at: 7 }
  const linkOnly = (r: BlockWithPlacement): BlockWithPlacement => ({ ...r, block: { ...r.block, content: '[[id:x][X]]' }, facts: { ...facts(0), links: { x: [] } } })

  it('makes one by Enter before a link, tinted from the row it came from', () => {
    const { b, lists } = outline()
    const linked = { ...b, block: { ...b.block, content: 'b [[id:x][X]]' }, facts: { ...facts(0), links: { x: ['idea'] } } }
    const split = splitEdit({ row: linked, list: lists.get('home')!, children: null, head: 'b ', tail: '[[id:x][X]]', before: 'b [[id:x][X]]', where: 'after', made, task: null })!
    expect(split.edit.ops.map((op) => op.kind)).toEqual(['text', 'create'])
    const row = applyOutlineOps(lists, split.edit.ops, split.rows).get('home')!.find((r) => r.block.id === 'n')!
    expect(row.block.content).toBe('[[id:x][X]]')
    expect(row).toMatchObject({ isClone: false, placementCount: 1, facts: { places: 1, links: { x: ['idea'] } } })
  })

  it('cuts a row to the link alone by Enter after it', () => {
    const { b, lists } = outline()
    const linked = { ...b, block: { ...b.block, content: '[[id:x][X]] more' }, facts: { ...facts(0), links: { x: [] } } }
    const split = splitEdit({ row: linked, list: lists.get('home')!, children: null, head: '[[id:x][X]]', tail: 'more', before: '[[id:x][X]] more', where: 'after', made, task: null })!
    expect(split.edit.ops).toMatchObject([{ kind: 'text', blockId: 'b', content: '[[id:x][X]]' }, { kind: 'create', content: 'more' }])
  })

  it('makes one by a paste of lines, the row pasted into no longer one', () => {
    const { c, lists } = outline()
    const paste = linesEdit({ row: linkOnly(c), list: lists.get('home')!, content: '[[id:x][X]] pasted', before: '[[id:x][X]]', contents: ['[[id:x][X]]'], made: [{ blockId: 'n', placementId: 'p-n' }], at: 7 })!
    expect(paste.edit.ops.map((op) => op.kind)).toEqual(['text', 'create'])
    expect(paste.rows!.get('p-n')!.facts?.links).toEqual({ x: [] })
  })

  it('makes one by a Duplicate', () => {
    const copy = rowsEdit({ parentId: 'home', lower: 'a2', upper: null, replace: null }, [{ content: '[[id:x][X]]', note: '', task: null, closedAt: null, links: { x: [] }, children: [] }], () => ({ blockId: 'n', placementId: 'p-n' }), 7)!
    expect(copy.edit.ops).toMatchObject([{ kind: 'create', parentId: 'home', content: '[[id:x][X]]' }])
  })

  it('takes one away by Backspace, its editor emptied before its text was saved', () => {
    const { c } = outline()
    const remove = removeEdit({ ...linkOnly(c), tags: [], propValueRefCount: 0 })!
    expect(remove.edit.ops).toEqual([{ kind: 'trash', blockId: 'c', placementId: 'p-c', parentId: 'home' }])
  })

  it('takes one away by a merge, the row above taking its link and its tint', () => {
    const { b, c } = outline()
    const away = { ...linkOnly(c), tags: [], propValueRefCount: 0 }
    const merge = mergeEdit({ into: b, away, content: 'b[[id:x][X]]', before: 'b', note: null, intoRows: [], awayRows: [], at: 7 } as Merge)
    if (merge === null || merge === 'refused') throw new Error('the merge went the main process’s way')
    expect(merge.edit.ops).toMatchObject([{ kind: 'text', blockId: 'b', content: 'b[[id:x][X]]', links: { x: [] } }, { kind: 'trash', blockId: 'c' }])
  })

  it('writes an empty row into one by a merge', () => {
    const { b, c } = outline()
    const empty = { ...b, block: { ...b.block, content: '' } }
    const away = { ...linkOnly(c), tags: [], propValueRefCount: 0 }
    const merge = mergeEdit({ into: empty, away, content: '[[id:x][X]]', before: '', note: null, intoRows: [], awayRows: [], at: 7 } as Merge)
    if (merge === null || merge === 'refused') throw new Error('the merge went the main process’s way')
    expect(merge.edit.ops.map((op) => op.kind)).toEqual(['text', 'trash'])
  })
})

describe('a text’s links', () => {
  it('are its nodes once each, in id order, up to the first ]', () => {
    expect(idLinks('[[id:b][B]] and [[id:a][A]] and [[id:b]] [[file:x][X]] [[id:]]')).toEqual(['a', 'b'])
  })
})

const ranked = (r: BlockWithPlacement, rank: number): BlockWithPlacement => ({ ...r, view: { rank, group: null, sorted: true } })

describe('a list a view orders', () => {
  it('keeps its rows as they were for a text written: the read places the row', () => {
    const { b, lists } = outline()
    const held = new Map(lists)
    // b shows a second time, in a list sorted by text.
    held.set('sorted', [ranked({ ...b, placement: { ...b.placement, id: 'p-b2', parentId: 'sorted' } }, 0)])
    const out = applyOutlineOps(held, [{ kind: 'text', blockId: 'b', content: 'zzz', before: 'b', at: 9 }])
    expect(out.get('home')!.find((r) => r.block.id === 'b')!.block.content).toBe('zzz')
    expect(out.has('sorted')).toBe(false)
  })

  it('takes no tick at the key for a row it orders', () => {
    const { b } = outline()
    expect(tickEdit(ranked(b, 0), 'todo', 9)).toBeNull()
    expect(tickEdit(b, 'todo', 9)).not.toBeNull()
  })

  it('renumbers the rows below one that leaves it', () => {
    const { a, b, c } = outline()
    const held = new Map<string, readonly BlockWithPlacement[]>([
      ['home', [ranked(a, 2), ranked(b, 0), ranked(c, 1)]],
      ['a', []],
    ])
    const op = { kind: 'move' as const, placementId: 'p-b', blockId: 'b', from: { parentId: 'home', position: 'a1' }, to: { parentId: 'c', position: 'a0' } }
    const out = applyOutlineOps(held, [op])
    expect(out.get('home')!.map((r) => [r.block.id, r.view?.rank])).toEqual([['a', 1], ['c', 0]])
  })
})

describe('done tasks a view hides', () => {
  const hiding = (r: BlockWithPlacement): BlockWithPlacement => ({
    ...r,
    block: { ...r.block, view: { sort: null, groupPropertyId: null, hideDone: true, showFields: null, showPath: false } },
  })

  it('keep a done task moved under such a parent out of its list, and out of its count', () => {
    const { a, b, c, lists } = outline()
    const held = new Map(lists)
    held.set('home', [a, b, hiding(c)])
    held.set('c', [])
    const op = { kind: 'move' as const, placementId: 'p-b', blockId: 'b', from: { parentId: 'home', position: 'a1' }, to: { parentId: 'c', position: 'a0' } }
    const out = applyOutlineOps(held, [op])
    expect(out.get('c') ?? []).toEqual([])
    expect(out.get('home')!.find((r) => r.block.id === 'c')!.facts?.children).toBe(0)
  })

  it('leave a done task moved where a view may hide it to the main process', () => {
    const { a, b, c, lists } = outline()
    const op = { kind: 'move' as const, placementId: 'p-b', blockId: 'b', from: { parentId: 'home', position: 'a1' }, to: { parentId: 'c', position: 'a0' } }
    const held = new Map(lists)
    held.set('home', [a, b, hiding(c)])
    expect(movesDoneOutOfSight(held, [op], rowsMovedBy(held, [op]))).toBe(true)
    // Under a parent no list shows, the same.
    expect(movesDoneOutOfSight(lists, [{ ...op, to: { parentId: 'nowhere', position: 'a0' } }], rowsMovedBy(lists, [op]))).toBe(true)
    // A parent shown with no such view takes it.
    expect(movesDoneOutOfSight(lists, [op], rowsMovedBy(lists, [op]))).toBe(false)
  })

  it('keep a row whose view hides them from Backspace and a merge at the key', () => {
    const { b, c } = outline()
    expect(removeEdit({ ...hiding(c), tags: [], propValueRefCount: 0 })).toBeNull()
    expect(mergeEdit(merge(b, hiding(c)))).toBeNull()
  })
})

function merge(into: BlockWithPlacement, away: BlockWithPlacement, more: Partial<Merge> = {}): Merge {
  return {
    into,
    away: { ...away, tags: [], propValueRefCount: 0 },
    content: `${into.block.content}${away.block.content}`,
    before: into.block.content,
    note: null,
    awayRows: [],
    intoRows: [],
    at: 9,
    ...more,
  }
}

describe('a merge at the key', () => {
  it('tints a link the joined text gains as the leaving row tinted it', () => {
    const { a, c, lists } = outline()
    const away = { ...c, block: { ...c.block, content: 'see [[id:x][X]]' }, facts: { ...c.facts!, links: { x: ['idea'] } } }
    const made = mergeEdit(merge(a, away))
    expect(made).not.toBeNull()
    expect(made).not.toBe('refused')
    const edit = made as Exclude<typeof made, null | 'refused'>
    const out = applyOutlineOps(lists, edit.edit.ops)
    expect(out.get('home')!.find((r) => r.block.id === 'a')!.facts?.links).toEqual({ x: ['idea'] })
  })

  it('leaves a text that would link to its own row to the main process, which keeps the label', () => {
    const { a, c } = outline()
    const away = { ...c, block: { ...c.block, content: 'with [[id:a][A]]' }, facts: { ...c.facts!, links: { a: [] } } }
    expect(mergeEdit(merge(a, away))).toBeNull()
  })

  it('rings when a row the leaving row holds stands under the staying row already', () => {
    const { a, a1, c } = outline()
    const twin = { ...a1, placement: { ...a1.placement, id: 'p-a1-under-c', parentId: 'c' } }
    expect(mergeEdit(merge(a, c, { awayRows: [twin], intoRows: [a1] }))).toBe('refused')
  })

  it('leaves a file’s row, which its clippings may hold, to the main process', () => {
    const { a, c } = outline()
    const file = { ...c, block: { ...c.block, content: '[[file:assets/paper.pdf][paper.pdf]]' } }
    expect(mergeEdit(merge(a, file))).toBeNull()
  })
})

describe('a paste of lines at the key', () => {
  it('leaves a link the row’s own text gains to the main process', () => {
    const { b, lists } = outline()
    const pasted = {
      row: b,
      list: lists.get('home')!,
      content: 'b[[id:y][Y]]',
      before: 'b',
      contents: ['line'],
      made: [{ blockId: 'n', placementId: 'p-n' }],
      at: 9,
    }
    expect(linesEdit(pasted)).toBeNull()
    expect(linesEdit({ ...pasted, content: 'b and more' })).not.toBeNull()
  })
})

describe('a move under a wrapper the edit makes', () => {
  it('is inside itself when the clone stood in the moved row’s own rows', () => {
    const { a, a1, lists } = outline()
    // a1 is a clone; a drop of `a` onto it makes a wrapper in its place.
    const reify = { kind: 'reify' as const, placementId: a1.placement.id, canonicalId: 'a1', wrapperId: 'w', content: '[[id:a1][a1]]', at: 9, wasReference: true }
    const move = { kind: 'move' as const, placementId: a.placement.id, blockId: 'a', from: { parentId: 'home', position: 'a0' }, to: { parentId: 'w', position: 'a0' } }
    expect(movesInsideItself(lists, [reify, move])).toBe(true)
  })
})

describe('a paste of whole rows at the key', () => {
  let n = 0
  const ids = () => {
    n += 1
    return { blockId: `new${n}`, placementId: `p-new${n}` }
  }
  const node = (content: string, more: Partial<import('./outline-edits.js').PastedNode> = {}) => ({
    content,
    note: '',
    task: null,
    closedAt: null,
    links: {},
    children: [],
    ...more,
  })

  it('makes each row after the target, its rows under it, counted in their parents', () => {
    const { a, b, lists } = outline()
    n = 0
    const made = rowsEdit(
      { parentId: 'home', lower: a.placement.position, upper: b.placement.position, replace: null },
      [node('one', { children: [node('one.a', { task: 'done', closedAt: 5 })] }), node('two', { note: 'a note' })],
      ids,
      9,
    )!
    expect(made.top.map((r) => r.blockId)).toEqual(['new1', 'new3'])
    const out = applyOutlineOps(new Map([...lists, ...made.lists]), made.edit.ops, made.rows)
    expect(out.get('home')!.map((r) => r.block.content)).toEqual(['a', 'one', 'two', 'b', 'c'])
    expect(out.get('new1')!.map((r) => r.block)).toEqual([
      { id: 'new2', content: 'one.a', type: null, kind: null, createdAt: 9, updatedAt: 9, task: 'done', closedAt: 5 },
    ])
    expect(out.get('home')![1]!.facts).toMatchObject({ children: 1, tasks: { done: 1, total: 1 } })
    expect(out.get('home')![2]!.block.note).toBe('a note')
    // home counts the two rows made at its top.
    expect(out.get('root')![0]!.facts).toMatchObject({ children: 5 })
  })

  it('takes the place of an empty row, which goes to the trash', () => {
    const { b, lists } = outline()
    n = 0
    const empty = { ...b, block: { ...b.block, content: '' } }
    const held = new Map(lists)
    held.set('home', lists.get('home')!.map((r) => (r.block.id === 'b' ? empty : r)))
    const made = rowsEdit({ parentId: 'home', lower: 'a1', upper: 'a2', replace: empty }, [node('pasted')], ids, 9)!
    expect(made.edit.ops.map((op) => op.kind)).toEqual(['trash', 'create'])
    expect(applyOutlineOps(held, made.edit.ops, made.rows).get('home')!.map((r) => r.block.content)).toEqual(['a', 'pasted', 'c'])
  })
})

// A row made under a block whose tags give its rows a tag (P4, child tags):
// the window dresses it as the main process read such a row ahead
// (`made_under`), its text, ids and time its own.
describe('a row made under a block whose tags give its rows a tag', () => {
  const made = { blockId: 'n', placementId: 'p-n', at: 7 }
  const agenda: MadeUnder = {
    tags: ['agenda'],
    task: 'todo',
    placementCount: 2,
    propValueRefCount: 0,
    referenceCount: 1,
    isClone: false,
    facts: { places: 1, fields: 'held', children: 2, tasks: { done: 0, total: 0 } },
    givesTags: false,
    reads: ['home'],
  }

  it('takes the tags, their box, fields and Template rows, and its parent counts it as a task', () => {
    const { b, lists } = outline()
    const split = splitEdit({ row: b, list: lists.get('home')!, children: null, head: 'b', tail: 'tail', before: 'btail', where: 'after', made, task: null, under: agenda })!
    const out = applyOutlineOps(lists, split.edit.ops, split.rows)
    const row = out.get('home')![2]!
    expect(row.block).toEqual({ id: 'n', content: 'tail', type: null, kind: null, createdAt: 7, updatedAt: 7, task: 'todo' })
    expect(row.tags).toEqual(['agenda'])
    expect(row).toMatchObject({ placementCount: 2, referenceCount: 1, isClone: false })
    expect(row.facts).toEqual({ places: 1, fields: 'held', children: 2, tasks: { done: 0, total: 0 }, links: {} })
    // The op leaves the box to the tag: the main process gives it.
    expect(split.edit.ops.find((op) => op.kind === 'create')).toMatchObject({ task: null })
    expect(out.get('root')![0]!.facts).toMatchObject({ children: 4, tasks: { done: 1, total: 2 } })
  })

  it('leaves a row whose box the tags tick, or one bringing a box they don’t give, to the main process', () => {
    const { b, lists } = outline()
    const split = (task: TaskState | null, under: MadeUnder) =>
      splitEdit({ row: b, list: lists.get('home')!, children: null, head: 'b', tail: 't', before: 'bt', where: 'after', made, task, under })
    expect(split('todo', agenda)).not.toBeNull()
    expect(split(null, { ...agenda, task: 'done' })).toBeNull()
    expect(split('todo', { ...agenda, task: null })).toBeNull()
  })

  it('dresses Shift+Enter’s row and each row a paste of lines makes', () => {
    const { a, b, lists } = outline()
    const child = childEdit(a, lists.get('a')!, made, undefined, undefined, agenda)!
    expect(child.rows!.get('p-n')!.tags).toEqual(['agenda'])
    const lines = linesEdit({
      row: b,
      list: lists.get('home')!,
      content: 'b one',
      before: 'b',
      contents: ['two', 'three'],
      made: [{ blockId: 'n1', placementId: 'p-n1' }, { blockId: 'n2', placementId: 'p-n2' }],
      at: 9,
      under: agenda,
    })!
    expect([...lines.rows!.values()].map((r) => [r.block.content, r.tags, r.block.task])).toEqual([
      ['two', ['agenda'], 'todo'],
      ['three', ['agenda'], 'todo'],
    ])
  })

  it('dresses a paste’s rows at the top alone, and leaves rows with rows of their own to the main process while the tag gives rows or a tag', () => {
    const slot = { parentId: 'home', lower: 'a2', upper: null, replace: null }
    const leaf = { content: 'x', note: '', task: null, closedAt: null, links: {}, children: [] }
    const nested = { ...leaf, children: [{ ...leaf, content: 'y' }] }
    let n = 0
    const ids = () => ({ blockId: `m${++n}`, placementId: `p-m${n}` })
    const flat = rowsEdit({ ...slot, under: agenda }, [leaf], ids, 9)!
    expect([...flat.rows!.values()][0]!.tags).toEqual(['agenda'])
    expect(rowsEdit({ ...slot, under: agenda }, [nested], ids, 9)).toBeNull()
    expect(rowsEdit({ ...slot, under: { ...agenda, facts: { ...agenda.facts, children: 0 }, givesTags: true } }, [nested], ids, 9)).toBeNull()
    const item = { ...agenda, tags: ['item'], task: null, facts: { ...agenda.facts, children: 0, fields: 'none' as const } }
    const both = rowsEdit({ ...slot, under: item }, [nested], ids, 9)!
    expect([...both.rows!.values()].map((r) => [r.block.content, r.tags])).toEqual([
      ['x', ['item']],
      ['y', []],
    ])
  })
})

// The rows that configure tags and fields (backlog, Performance, filed
// 2026-10-26): what rings at the key, and what Enter makes there.
describe('a configuration row at the key', () => {
  const plain = { parentKind: null, parentIsTag: false, grandparentIsTag: false }
  const tag = (id: string, position: string) => row(id, TAGS_BLOCK_ID, position, { facts: facts(1) })
  const definition = (id: string, position: string) => row(id, PROPERTIES_BLOCK_ID, position, { facts: facts(0) })
  const container = (id: string, kind: typeof FIELDS_KIND | typeof TEMPLATE_KIND, children: number) => {
    const r = row(id, 'book', kind === FIELDS_KIND ? 'a0' : 'a1', { facts: facts(children) })
    return { ...r, block: { ...r.block, kind } }
  }
  const made = { blockId: 'new', placementId: 'p-new', at: 7 }

  it('tells each configuration row by its place', () => {
    expect(configRowOf(tag('book', 'a0'), plain)).toBe('tag')
    expect(configRowOf(definition('author', 'a0'), plain)).toBe('definition')
    expect(configRowOf(container('fields', FIELDS_KIND, 1), { ...plain, parentIsTag: true })).toBe('slot')
    expect(configRowOf(container('template', TEMPLATE_KIND, 0), { ...plain, parentIsTag: true })).toBe('slot')
    expect(configRowOf(row('author', 'fields', 'a0'), { parentKind: FIELDS_KIND, parentIsTag: false, grandparentIsTag: true })).toBe('in-fields')
    expect(configRowOf(row('step', 'template', 'a0'), { parentKind: TEMPLATE_KIND, parentIsTag: false, grandparentIsTag: true })).toBe('in-template')
    // Deeper in a Template, an outline row; a container on no tag, none.
    expect(configRowOf(row('deeper', 'step', 'a0'), plain)).toBeNull()
    expect(configRowOf(container('fields', FIELDS_KIND, 0), plain)).toBeNull()
    expect(configRowOf({ block: { kind: null }, placement: null }, plain)).toBeNull()
  })

  it('rings Tab and Shift+Tab where the main process refuses them', () => {
    for (const gesture of ['indent', 'outdent'] as const) {
      expect(configMoveRefused('definition', gesture)).toBe(true)
      expect(configMoveRefused('slot', gesture)).toBe(true)
    }
    expect(configMoveRefused('in-fields', 'outdent')).toBe(true)
    expect(configMoveRefused('in-template', 'outdent')).toBe(true)
    // A move the main process makes: the main process's way.
    expect(configMoveRefused('in-fields', 'indent')).toBe(false)
    expect(configMoveRefused('in-template', 'indent')).toBe(false)
    expect(configMoveRefused('tag', 'indent')).toBe(false)
    expect(configMoveRefused('tag', 'outdent')).toBe(false)
  })

  it('makes an empty row after a field or a tag, and above it, with no text written', () => {
    const fields = [row('author', 'fields', 'a0'), row('title', 'fields', 'a1')]
    const split = (where: 'after' | 'above', r = fields[0]!, list = fields) =>
      ({ row: r, list, children: null, head: where === 'above' ? '' : r.block.content, tail: where === 'above' ? r.block.content : '', before: r.block.content, where, made, task: null })
    const after = configSplitEdit('in-fields', split('after'))!
    expect(after.edit.ops).toEqual([{ kind: 'create', blockId: 'new', placementId: 'p-new', parentId: 'fields', position: expect.any(String), content: '', at: 7, task: null }])
    const position = (after.edit.ops[0] as { position: string }).position
    expect(position > 'a0' && position < 'a1').toBe(true)
    const above = configSplitEdit('in-fields', split('above'))!
    expect((above.edit.ops[0] as { position: string }).position < 'a0').toBe(true)
    const tags = [tag('book', 'a0'), tag('film', 'a1')]
    expect(configSplitEdit('tag', split('after', tags[1]!, tags))!.edit.ops).toHaveLength(1)
  })

  it('leaves to the main process a split name, a first row, a definition, a Template row, and a list a view orders', () => {
    const fields = [row('author', 'fields', 'a0')]
    const base = { row: fields[0]!, list: fields, children: null, head: 'au', tail: 'thor', before: 'author', where: 'after' as const, made, task: null }
    expect(configSplitEdit('in-fields', base)).toBeNull()
    expect(configSplitEdit('in-fields', { ...base, head: 'author!', tail: '' })).toBeNull()
    expect(configSplitEdit('in-fields', { ...base, head: 'author', tail: '', where: 'first', children: [] })).toBeNull()
    const defs = [definition('author', 'a0')]
    expect(configSplitEdit('definition', { ...base, row: defs[0]!, list: defs, head: 'author', tail: '' })).toBeNull()
    expect(configSplitEdit('in-template', { ...base, head: 'author', tail: '' })).toBeNull()
    expect(configSplitEdit('slot', { ...base, head: 'author', tail: '' })).toBeNull()
    const sorted = { ...tag('book', 'a0'), view: { rank: 0, group: null, sorted: true } }
    expect(configSplitEdit('tag', { ...base, row: sorted, list: [sorted], head: 'book', tail: '', before: 'book' })).toBeNull()
  })

  it("refuses Enter inside a tag's or a field's name, and keeps it at the name's start and end", () => {
    // Inside the name: rings, for a tag on the Tags page and a field in Properties.
    expect(configSplitRefused('tag', 'pes', 'soa')).toBe(true)
    expect(configSplitRefused('definition', 'ida', 'de')).toBe(true)
    // At the start, an empty row above; at the end, one after: no refusal.
    for (const kind of ['tag', 'definition'] as const) {
      expect(configSplitRefused(kind, '', 'pessoa')).toBe(false)
      expect(configSplitRefused(kind, 'pessoa', '')).toBe(false)
    }
    // The rows in a tag's Fields or Template, and the containers, keep their rules.
    for (const kind of ['in-fields', 'in-template', 'slot'] as const) expect(configSplitRefused(kind, 'au', 'thor')).toBe(false)
    // The start and the end still make a tag's empty row at the key.
    const tags = [tag('pessoa', 'a0'), tag('lugar', 'a1')]
    const at = (head: string, tail: string, where: 'above' | 'after') => ({ row: tags[0]!, list: tags, children: null, head, tail, before: 'pessoa', where, made, task: null })
    expect(configSplitEdit('tag', at('', 'pessoa', 'above'))!.edit.ops).toEqual([expect.objectContaining({ kind: 'create', content: '', parentId: TAGS_BLOCK_ID })])
    expect(configSplitEdit('tag', at('pessoa', '', 'after'))!.edit.ops).toEqual([expect.objectContaining({ kind: 'create', content: '', parentId: TAGS_BLOCK_ID })])
  })

  it('makes an empty first row in Fields or Template, from its rows or from its count of none', () => {
    const fields = container('fields', FIELDS_KIND, 1)
    const author = row('author', 'fields', 'a0')
    const first = slotEdit(fields, [author], made)!
    expect(first.edit.ops).toEqual([{ kind: 'create', blockId: 'new', placementId: 'p-new', parentId: 'fields', position: expect.any(String), content: '', at: 7, task: null }])
    expect((first.edit.ops[0] as { position: string }).position < 'a0').toBe(true)
    expect(first.lists.get('fields')).toEqual([author])
    // Closed with rows the window hasn't read: the main process's way.
    expect(slotEdit(fields, null, made)).toBeNull()
    expect(slotEdit(container('template', TEMPLATE_KIND, 0), null, made)!.edit.ops).toHaveLength(1)
    expect(slotEdit(row('plain', 'book', 'a0', { facts: facts(0) }), null, made)).toBeNull()
  })
})
