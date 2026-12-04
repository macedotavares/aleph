import { describe, expect, it } from 'vitest'
import {
  applyOutlineOps,
  childEdit,
  dropEdit,
  emptyRowText,
  indentRunsEdit,
  listKey,
  linesEdit,
  outdentRunsEdit,
  pastedOrigins,
  swapEdit,
  swapNeighbours,
  tickEdit,
} from './outline-edits.js'
import { facts, outline, ranked, row } from './outline-test-rows.js'
import type { BlockWithPlacement } from './types/block.js'
import { LIBRARY_BLOCK_ID } from './constants/index.js'

// The gestures no shared case reached (S3 to S5 of the test audit), each held
// by one of its own: a tick's guards, the empty-row test and F6's marks, a
// swap, a selection's Tab and Shift+Tab, a note, a tick and an unwrap landed
// on the lists, and a row brought back under a parent whose view hides it.
/** A value that must be there, in a test that would read it with an assertion of its own. */
function need<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('missing')
  return value
}

describe('a tick at the key', () => {
  it('writes the box from before to after, and nothing else', () => {
    const { b } = outline()
    expect(need(tickEdit(b, null, 7)).edit.ops).toEqual([{ kind: 'task', blockId: 'b', before: 'done', after: null, at: 7 }])
  })

  it('leaves to the main process a tick that changes nothing, a row of another kind, a row with no facts and a repeating task', () => {
    const { b, c } = outline()
    expect(tickEdit(b, 'done', 7)).toBeNull()
    expect(tickEdit({ ...c, block: { ...c.block, kind: 'search' } }, 'todo', 7)).toBeNull()
    expect(tickEdit(row('bare', 'home', 'a3'), 'todo', 7)).toBeNull()
    const repeating = row('again', 'home', 'a3', { task: 'todo', facts: { ...facts(0), repeats: true } })
    expect(tickEdit(repeating, 'done', 7)).toBeNull()
    // A repeating task ticked back to no box, or one that does not repeat ticked done, goes at the key.
    expect(tickEdit(repeating, null, 7)).not.toBeNull()
    expect(tickEdit(row('once', 'home', 'a4', { task: 'todo', facts: facts(0) }), 'done', 7)).not.toBeNull()
  })
})

describe('an empty row’s text, and the marks of a paste', () => {
  it('is empty when nothing but spaces and the editor’s zero-width marks are in it', () => {
    for (const text of ['', '   ', '\u200b', ' \ufeff\u200b ']) expect(emptyRowText(text), JSON.stringify(text)).toBe(true)
    for (const text of ['a', ' a ', '.', '\u200ba']) expect(emptyRowText(text), JSON.stringify(text)).toBe(false)
  })

  it('marks the row pasted into when it was empty, and each row made but the last unless the tail was empty', () => {
    expect(pastedOrigins('', '', 3)).toEqual({ row: true, made: [true, true, true] })
    expect(pastedOrigins('x', ' tail', 3)).toEqual({ row: false, made: [true, true, false] })
    expect(pastedOrigins('\u200b', '\u200b', 1)).toEqual({ row: true, made: [true] })
    expect(pastedOrigins('x', 'y', 0)).toEqual({ row: false, made: [] })
  })
})

describe('Cmd+Shift+arrows at the key', () => {
  it('names the row drawn beside it, and the rows its new place falls between', () => {
    const { a, b, c } = outline()
    const list = [a, b, c]
    expect(swapNeighbours(b, list, 'up')).toEqual({ target: a, low: undefined, high: a })
    expect(swapNeighbours(b, list, 'down')).toEqual({ target: c, low: c, high: undefined })
    expect(swapNeighbours(a, list, 'up')).toBeNull()
    expect(swapNeighbours(c, list, 'down')).toBeNull()
    // A row drawn elsewhere is stepped over: from a, down, the row drawn next is c, which sits after b in the file.
    expect(swapNeighbours(a, list, 'down', [a, c])).toEqual({ target: c, low: c, high: undefined })
  })

  it('moves the row between its new neighbours, in its own list', () => {
    const { a, b, c } = outline()
    const made = need(swapEdit(a, [a, b, c], 'down'))
    expect(made.edit.ops).toHaveLength(1)
    const op = need(made.edit.ops[0])
    expect(op).toMatchObject({ kind: 'move', placementId: 'p-a', from: { parentId: 'home', position: 'a0' }, to: { parentId: 'home' } })
    if (op.kind !== 'move') throw new Error('not a move')
    expect(op.to.position > 'a1').toBe(true)
    expect(op.to.position < 'a2').toBe(true)
  })

  it('goes the main process’s way at the list’s end, in a list a view orders and in the Library', () => {
    const { a, b, c } = outline()
    expect(swapEdit(a, [a, b, c], 'up')).toBeNull()
    expect(swapEdit(c, [a, b, c], 'down')).toBeNull()
    expect(swapEdit(ranked(b, 0), [a, ranked(b, 0), c], 'down')).toBeNull()
    const page = row('page', LIBRARY_BLOCK_ID, 'a0')
    expect(swapEdit(page, [page, row('other', LIBRARY_BLOCK_ID, 'a1')], 'down')).toBeNull()
  })
})

describe('a selection’s Tab and Shift+Tab at the key', () => {
  it('Tab puts each top-most selected row last under the nearest row above it that is not selected, in order', () => {
    const { a, b, c, lists } = outline()
    const made = need(indentRunsEdit([b, c], new Set(['p-b', 'p-c']), (key) => lists.get(key), undefined))
    const moves = made.edit.ops.map((op) => (op.kind === 'move' ? op : null))
    expect(moves.map((m) => [m?.placementId, m?.to.parentId])).toEqual([
      ['p-b', 'a'],
      ['p-c', 'a'],
    ])
    expect(need(moves[0]).to.position > 'a0').toBe(true)
    expect(need(moves[1]).to.position > need(moves[0]).to.position).toBe(true)
    expect(made.open).toEqual(['p-a', 'p-a'])
    // The first row of a list, with no row above it, stays.
    expect(indentRunsEdit([a], new Set(['p-a']), (key) => lists.get(key))).toBeNull()
    // A selection from the list's first row has no unselected row above it: nothing moves.
    expect(indentRunsEdit([a, b], new Set(['p-a', 'p-b']), (key) => lists.get(key))).toBeNull()
  })

  it('Tab goes the main process’s way when the row above is a clone or its list is unread', () => {
    const { b, c, lists } = outline()
    const clone = row('a', 'home', 'a0', { facts: facts(1), isClone: true })
    expect(indentRunsEdit([b], new Set(['p-b']), (key) => (key === 'home' ? [clone, b, c] : lists.get(key)))).toBeNull()
    expect(indentRunsEdit([b], new Set(['p-b']), (key) => (key === 'a' ? undefined : lists.get(key)))).toBeNull()
  })

  it('Shift+Tab puts each selected row right after its parent, in order', () => {
    const outer = row('outer', 'home', 'a0', { facts: facts(2) })
    const x = row('x', 'outer', 'a0', { facts: facts(0) })
    const y = row('y', 'outer', 'a1', { facts: facts(0) })
    const after = row('after', 'home', 'a1', { facts: facts(0) })
    const held = new Map<string, readonly BlockWithPlacement[]>([
      ['home', [outer, after]],
      ['outer', [x, y]],
    ])
    const made = need(
      outdentRunsEdit(
        [x, y],
        () => outer,
        (key) => held.get(key),
        new Set(),
      ),
    )
    const moves = made.edit.ops.map((op) => (op.kind === 'move' ? op : null))
    expect(moves.map((m) => [m?.placementId, m?.to.parentId])).toEqual([
      ['p-x', 'home'],
      ['p-y', 'home'],
    ])
    expect(need(moves[0]).to.position > 'a0' && need(moves[0]).to.position < 'a1').toBe(true)
    expect(need(moves[1]).to.position > need(moves[0]).to.position && need(moves[1]).to.position < 'a1').toBe(true)
  })

  it('Shift+Tab goes the main process’s way out of a list a view orders, and for a run that empties a wrapper', () => {
    const outer = row('outer', 'home', 'a0', { facts: facts(1) })
    const x = row('x', 'outer', 'a0', { facts: facts(0) })
    const held = new Map<string, readonly BlockWithPlacement[]>([
      ['home', [outer]],
      ['outer', [x]],
    ])
    expect(
      outdentRunsEdit(
        [x],
        () => ranked(outer, 0),
        (key) => held.get(key),
        new Set(),
      ),
    ).toBeNull()
    expect(
      outdentRunsEdit(
        [x],
        () => outer,
        (key) => held.get(key),
        new Set(['outer']),
      ),
    ).toBeNull()
    expect(
      outdentRunsEdit(
        [x],
        () => undefined,
        (key) => held.get(key),
        new Set(),
      ),
    ).toBeNull()
  })
})

// S18 of the test audit: a selection's Tab and Shift+Tab where a row stays or the main process takes over.
describe('a selection’s Tab and Shift+Tab at its edges', () => {
  it('Tab leaves a row of the Library where it is, and goes the main process’s way for a target that is not a plain list or already holds the node', () => {
    const { b, c, lists } = outline()
    const inLibrary = row('page', LIBRARY_BLOCK_ID, 'a1', { facts: facts(0) })
    const library = new Map<string, readonly BlockWithPlacement[]>([[LIBRARY_BLOCK_ID, [row('first', LIBRARY_BLOCK_ID, 'a0', { facts: facts(0) }), inLibrary]]])
    expect(indentRunsEdit([inLibrary], new Set(['p-page']), (key) => library.get(key))).toBeNull()
    // The row above, of another kind: its rows are the main process's.
    const quote = { ...row('a', 'home', 'a0', { facts: facts(1) }), block: { ...row('a', 'home', 'a0').block, kind: 'quote' as const } }
    expect(indentRunsEdit([b], new Set(['p-b']), (key) => (key === 'home' ? [quote, b, c] : lists.get(key)))).toBeNull()
    // The row above already holds the node among its rows.
    const held = (key: string) => (key === 'a' ? [row('b', 'a', 'a0', { facts: facts(0) })] : lists.get(key))
    expect(indentRunsEdit([b], new Set(['p-b']), held)).toBeNull()
    // A row that stays does not stop the others: the Library's row is skipped and b moves.
    const mixed = new Map(lists).set(LIBRARY_BLOCK_ID, [inLibrary])
    const made = need(indentRunsEdit([inLibrary, b], new Set(['p-page', 'p-b']), (key) => mixed.get(key)))
    expect(made.edit.ops.map((op) => (op.kind === 'move' ? op.placementId : null))).toEqual(['p-b'])
  })

  it('Shift+Tab leaves a row whose parent is a top row or in the Library where it is, and goes the main process’s way when the outer list is unread, holds the node, or the row is not in its list', () => {
    const outer = row('outer', 'home', 'a0', { facts: facts(1) })
    const x = row('x', 'outer', 'a0', { facts: facts(0) })
    const held = new Map<string, readonly BlockWithPlacement[]>([
      ['home', [outer]],
      ['outer', [x]],
    ])
    const run = (parent: BlockWithPlacement | undefined, lists: ReadonlyMap<string, readonly BlockWithPlacement[]> = held, rows = [x]) =>
      outdentRunsEdit(
        rows,
        () => parent,
        (key) => lists.get(key),
        new Set(),
      )
    expect(run(outer)).not.toBeNull()
    // The outer list is read in both cases, so only the row's place keeps it.
    const top = { ...outer, placement: { ...outer.placement, parentId: null } }
    const inLibrary = { ...outer, placement: { ...outer.placement, parentId: LIBRARY_BLOCK_ID } }
    expect(
      run(
        top,
        new Map([
          [listKey(null), [top]],
          ['outer', [x]],
        ]),
      ),
    ).toBeNull()
    expect(
      run(
        inLibrary,
        new Map([
          [listKey(LIBRARY_BLOCK_ID), [inLibrary]],
          ['outer', [x]],
        ]),
      ),
    ).toBeNull()
    // A parent the outer list does not hold has no place to land after.
    expect(
      run(
        outer,
        new Map([
          ['home', [row('other', 'home', 'a5')]],
          ['outer', [x]],
        ]),
      ),
    ).toBeNull()
    expect(run(outer, new Map([['outer', [x]]]))).toBeNull()
    expect(
      run(
        outer,
        new Map([
          ['home', [outer, row('x', 'home', 'a1')]],
          ['outer', [x]],
        ]),
      ),
    ).toBeNull()
    expect(
      run(
        outer,
        new Map([
          ['home', [outer]],
          ['outer', []],
        ]),
      ),
    ).toBeNull()
  })
})

describe('a note, a tick and an unwrap landed on the lists', () => {
  it('lands a note on every row that shows the block in your order, and leaves a list a view orders to its read', () => {
    const { b, lists } = outline()
    const held = new Map(lists)
    held.set('sorted', [ranked({ ...b, placement: { ...b.placement, id: 'p-b2', parentId: 'sorted' } }, 0)])
    const out = applyOutlineOps(held, [{ kind: 'note', blockId: 'b', note: 'a note', before: '', at: 9 }])
    expect(need(need(out.get('home')).find((r) => r.block.id === 'b')).block).toMatchObject({ note: 'a note', updatedAt: 9 })
    expect(out.has('sorted')).toBe(false)
    const cleared = applyOutlineOps(out, [{ kind: 'note', blockId: 'b', note: '', before: 'a note', at: 10 }])
    expect(need(need(cleared.get('home')).find((r) => r.block.id === 'b')).block.note).toBeUndefined()
  })

  it('lands a tick on the row and counts it in its parent: a done task adds to done, an undone one takes it away', () => {
    const { c, lists } = outline()
    const done = applyOutlineOps(lists, [{ kind: 'task', blockId: 'c', before: null, after: 'done', at: 5 }])
    expect(need(need(done.get('home')).find((r) => r.block.id === 'c')).block).toMatchObject({ task: 'done', closedAt: 5, updatedAt: 5 })
    expect(need(need(done.get('root'))[0]).facts).toMatchObject({ tasks: { done: 2, total: 2 } })
    // A task done already keeps the time it was done.
    const kept = applyOutlineOps(
      new Map([
        ['home', [{ ...c, block: { ...c.block, task: 'done' as const, closedAt: 2 } }]],
        ['root', need(lists.get('root'))],
      ]),
      [{ kind: 'task', blockId: 'c', before: 'done', after: 'done', at: 8 }],
    )
    expect(need(need(kept.get('home'))[0]).block.closedAt).toBe(2)
    const undone = applyOutlineOps(lists, [{ kind: 'task', blockId: 'b', before: 'done', after: null, at: 6 }])
    expect(need(need(undone.get('home')).find((r) => r.block.id === 'b')).block.task).toBeUndefined()
    expect(need(need(undone.get('root'))[0]).facts).toMatchObject({ tasks: { done: 0, total: 0 } })
  })

  it('takes a done task out of the list of a parent whose view hides them', () => {
    const parent = row('parent', 'root', 'a0', { facts: facts(2, 0, 0), hideDone: true })
    const task = row('t', 'parent', 'a0', { task: 'todo', facts: facts(0) })
    const other = row('o', 'parent', 'a1', { facts: facts(0) })
    const held = new Map<string, readonly BlockWithPlacement[]>([
      ['root', [parent]],
      ['parent', [task, other]],
    ])
    const out = applyOutlineOps(held, [{ kind: 'task', blockId: 't', before: 'todo', after: 'done', at: 3 }])
    expect(need(out.get('parent')).map((r) => r.block.id)).toEqual(['o'])
  })

  it('turns a wrapper back into a clone of its node, where a list shows it, counted in its parent', () => {
    const wrapper = row('wrap', 'home', 'a1', { facts: facts(0) })
    const node = { ...row('node', 'home', 'a1', { facts: facts(0) }), isClone: true }
    const home = row('home', 'root', 'a0', { facts: facts(2) })
    const held = new Map<string, readonly BlockWithPlacement[]>([
      ['root', [home]],
      ['home', [row('first', 'home', 'a0'), wrapper]],
    ])
    const op = { kind: 'unwrap' as const, placementId: 'p-wrap', wrapperId: 'wrap', canonicalId: 'node', newPlacementId: 'p-new', at: 4 }
    const out = applyOutlineOps(held, [op], new Map([['p-new', node]]))
    expect(need(out.get('home')).map((r) => r.block.id)).toEqual(['first', 'node'])
    expect(need(need(out.get('root'))[0]).facts).toMatchObject({ children: 2 })
    // Without the node's row read ahead, the window shows nothing new.
    expect(applyOutlineOps(held, [op]).has('home')).toBe(false)
  })
})

describe('a note and a tick on a row with other names', () => {
  // S18 of the test audit: a row's other names stay on it, and its keys stay in the order a row read back lays them out.
  const named = () => {
    const { c, lists } = outline()
    const home = need(lists.get('home')).map((r) =>
      r.block.id === 'c'
        ? {
            ...c,
            block: { ...c.block, aliases: ['Voyage', 'Trip'], view: { sort: null, groupPropertyId: null, hideDone: false, showFields: null, showPath: false } },
          }
        : r,
    )
    return new Map<string, readonly BlockWithPlacement[]>([...lists, ['home', home]])
  }
  const landed = (op: Parameters<typeof applyOutlineOps>[1][number]) =>
    need(need(applyOutlineOps(named(), [op]).get('home')).find((r) => r.block.id === 'c')).block

  it('keeps the names and their place among the row’s keys through a note', () => {
    const block = landed({ kind: 'note', blockId: 'c', note: 'a note', before: '', at: 9 })
    expect(block.aliases).toEqual(['Voyage', 'Trip'])
    expect(Object.keys(block)).toEqual(['id', 'content', 'type', 'kind', 'createdAt', 'updatedAt', 'note', 'aliases', 'view'])
  })

  it('keeps the names and their place through a tick to done, the box and the time before them', () => {
    const block = landed({ kind: 'task', blockId: 'c', before: null, after: 'done', at: 9 })
    expect(block.aliases).toEqual(['Voyage', 'Trip'])
    expect(Object.keys(block)).toEqual(['id', 'content', 'type', 'kind', 'createdAt', 'updatedAt', 'task', 'closedAt', 'aliases', 'view'])
  })
})

describe('a row made under a parent whose view hides done tasks', () => {
  // S18 of the test audit: a copy's done rows are counted in their parent only where the parent shows them.
  const parent = (hideDone: boolean) => row('parent', 'root', 'a0', { facts: facts(1, 1, 0), hideDone })
  const made = (task: 'todo' | 'done') => ({
    ...row('new', 'parent', 'a1', { task, facts: facts(0) }),
    placement: { ...row('new', 'parent', 'a1').placement, id: 'p-new' },
  })
  const create = { kind: 'create' as const, blockId: 'new', placementId: 'p-new', parentId: 'parent', position: 'a1', content: 'new', at: 5, task: null }
  const landed = (hideDone: boolean, task: 'todo' | 'done') => {
    const held = new Map<string, readonly BlockWithPlacement[]>([
      ['root', [parent(hideDone)]],
      ['parent', [row('old', 'parent', 'a0', { task: 'todo', facts: facts(0) })]],
    ])
    const out = applyOutlineOps(held, [create], new Map([['p-new', made(task)]]))
    return need(need(out.get('root'))[0]).facts
  }

  it('counts a done row in its parent where the view shows done tasks, and not where it hides them', () => {
    expect(landed(false, 'done')).toMatchObject({ children: 2, tasks: { done: 1, total: 2 } })
    expect(landed(true, 'done')).toMatchObject({ children: 1, tasks: { done: 0, total: 1 } })
  })

  it('counts a task still to do in either case', () => {
    expect(landed(true, 'todo')).toMatchObject({ children: 2, tasks: { done: 0, total: 2 } })
  })
})

describe('a row brought back from the trash', () => {
  const restore = { kind: 'restore' as const, blockId: 'back', placementId: 'p-back', parentId: 'home', position: 'a1b' }

  it('lands at its position in its parent’s list and is counted there', () => {
    const { lists } = outline()
    const back = row('back', 'home', 'a1b', { task: 'done', facts: facts(0) })
    const out = applyOutlineOps(lists, [restore], new Map([['p-back', back]]))
    expect(need(out.get('home')).map((r) => r.block.id)).toEqual(['a', 'b', 'back', 'c'])
    expect(need(need(out.get('root'))[0]).facts).toMatchObject({ children: 4, tasks: { done: 2, total: 2 } })
  })

  it('is counted but not shown, a done task under a parent whose view hides them', () => {
    const parent = row('home', 'root', 'a0', { facts: facts(1, 0, 0), hideDone: true })
    const here = row('a', 'home', 'a0', { facts: facts(0) })
    const held = new Map<string, readonly BlockWithPlacement[]>([
      ['root', [parent]],
      ['home', [here]],
    ])
    const back = row('back', 'home', 'a1b', { task: 'done', facts: facts(0) })
    const out = applyOutlineOps(held, [restore], new Map([['p-back', back]]))
    expect(out.get('home')).toBeUndefined()
    expect(need(need(out.get('root'))[0]).facts).toMatchObject({ children: 1, tasks: { done: 0, total: 0 } })
    // An open task under the same parent is shown, and counted.
    const open = row('back', 'home', 'a1b', { facts: facts(0) })
    const shown = applyOutlineOps(held, [restore], new Map([['p-back', open]]))
    expect(need(shown.get('home')).map((r) => r.block.id)).toEqual(['a', 'back'])
    expect(need(need(shown.get('root'))[0]).facts).toMatchObject({ children: 2 })
  })

  it('lands nowhere when the window kept no row for it', () => {
    const { lists } = outline()
    expect(applyOutlineOps(lists, [restore]).has('home')).toBe(false)
  })
})

// What the builders leave to the main process (S18 of the test audit), each by its guard: a drop under a clone with
// no wrapper read, Shift+Enter on a clone in a list a view orders, a paste into a row of another kind, a paste
// whose rows and ids differ in number, and a row the list does not hold.
describe('what the builders leave to the main process', () => {
  const wrapper = { id: 'w', content: '[[id:t][t]]', at: 3 }

  it('leaves a drop under a clone to the main process until its wrapper is read, and drops under it once it is', () => {
    const { a, b } = outline()
    const clone = { ...a, isClone: true }
    expect(dropEdit([b], 'a', clone, [], null)).toBeNull()
    const made = dropEdit([b], 'a', clone, [], null, wrapper)
    expect(made?.edit.ops.map((op) => op.kind)).toEqual(['reify', 'move'])
    // Dropped under a clone that stays as it is, the rows go into its own list.
    expect(dropEdit([b], 'a', clone, [], null, 'as-is')?.edit.ops.map((op) => op.kind)).toEqual(['move'])
  })

  it('leaves Shift+Enter on a clone in a list a view orders to the main process, and makes the row where the list is plain', () => {
    const { a } = outline()
    const made = { blockId: 'n', placementId: 'p-n', at: 4 }
    const clone = { ...a, isClone: true }
    expect(childEdit(ranked(clone, 0), [], made, wrapper)).toBeNull()
    expect(childEdit(clone, [], made, wrapper)?.edit.ops.map((op) => op.kind)).toEqual(['reify', 'create'])
    expect(childEdit(clone, [], made)).toBeNull()
  })

  it('leaves a paste to the main process for a row of another kind, a count of ids that is not the count of lines, and a row not in its list', () => {
    const { b, c, lists } = outline()
    const paste = {
      row: c,
      list: lists.get('home') ?? [],
      content: 'c more',
      before: 'c',
      contents: ['x'],
      made: [{ blockId: 'n', placementId: 'p-n' }],
      at: 5,
    }
    expect(linesEdit(paste)).not.toBeNull()
    expect(linesEdit({ ...paste, row: { ...c, block: { ...c.block, kind: 'search' } } })).toBeNull()
    expect(linesEdit({ ...paste, made: [] })).toBeNull()
    expect(linesEdit({ ...paste, row: { ...b, placement: { ...b.placement, id: 'elsewhere' } } })).toBeNull()
  })

  it('writes only the row’s text for a paste of no lines', () => {
    const { c, lists } = outline()
    const made = linesEdit({ row: c, list: lists.get('home') ?? [], content: 'c typed', before: 'c', contents: [], made: [], at: 6 })
    expect(made?.edit.ops).toEqual([{ kind: 'text', blockId: 'c', content: 'c typed', before: 'c', at: 6 }])
  })
})
