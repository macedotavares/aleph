// How an edit made at the key lands in a list a view orders (#2153). The walk
// over the main process's reads is in electron/main/services/outline-edit.test.ts;
// here, the cases it can't reach: a list read ahead with the edit made, a row
// taken out and brought back, and a row brought from another view.

import { applyOutlineOps, holdRows, type BlockWithPlacement, type HeldRun, type OutlineOp } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { landViewed, madeUnderParent, placedAgain } from './viewed-landing.js'
import { heldWhole } from './held-list.js'

const row = (id: string, position: string, rank?: number, parentId = 'list'): BlockWithPlacement => ({
  block: { id, content: id, type: null, kind: null, createdAt: 0, updatedAt: 0 },
  placement: { id: `p-${id}`, blockId: id, parentId, position, createdAt: 0, isReference: false },
  placementCount: 1,
  referenceCount: 1,
  facts: { children: 0, fields: 'none', links: {}, places: 1, tasks: { done: 0, total: 0 } },
  ...(rank === undefined ? {} : { view: { rank, group: null, sorted: true } }),
})
const LIST = [row('apple', 'a1', 0), row('fig', 'a2', 1), row('pear', 'a0', 2)]
const names = (lists: Map<string, BlockWithPlacement[]>, key = 'list') => (lists.get(key) ?? []).map((r) => r.block.id)
const create = (id: string, position: string): OutlineOp => ({
  kind: 'create',
  blockId: id,
  placementId: `p-${id}`,
  parentId: 'list',
  position,
  content: id,
  at: 1,
  task: null,
})
const move = (id: string, from: string, to: string, position: string): OutlineOp => ({
  kind: 'move',
  blockId: id,
  placementId: `p-${id}`,
  from: { parentId: from, position: 'a0' },
  to: { parentId: to, position },
})
const land = (before: Map<string, BlockWithPlacement[]>, ops: OutlineOp[], runs: HeldRun[] = [], rows: BlockWithPlacement[] = []) =>
  landViewed(applyOutlineOps(before, ops, new Map(rows.map((r) => [r.placement.id, r]))), before, ops, () => runs)

describe('an edit landed in a list a view orders', () => {
  it('leaves every row where the view has it, and the one made where it was made', () => {
    const runs = holdRows([], ['zest'], { after: 'apple' }, LIST)
    const out = land(new Map([['list', LIST]]), [create('zest', 'a1V')], runs, [row('zest', 'a1V')])
    expect(names(out)).toEqual(['apple', 'zest', 'fig', 'pear'])
    expect(placedAgain(heldWhole(out.get('list') ?? [])).rows.map((r) => r.view?.rank)).toEqual([0, 1, 2, 3])
  })

  it('takes a list read ahead with the edit made as the main process orders it, though it comes in the file’s order', () => {
    const read = [row('pear', 'a0', 3), row('apple', 'a1', 0), row('fig', 'a2', 2), row('banana', 'a3', 1)]
    const op = move('banana', 'other', 'list', 'a3')
    const out = landViewed(new Map([['list', read]]), new Map(), [op], () => [], new Map([['list', read]]))
    expect(names(out)).toEqual(['apple', 'banana', 'fig', 'pear'])
  })

  it('puts a row an undo brings back where it stood, held or not', () => {
    const without = [row('apple', 'a1', 0), row('pear', 'a0', 1)]
    const back = row('fig', 'a2', 1)
    const restore: OutlineOp = { kind: 'restore', blockId: 'fig', placementId: 'p-fig', parentId: 'list', position: 'a2' }
    expect(names(land(new Map([['list', without]]), [restore], [], [back]))).toEqual(['apple', 'fig', 'pear'])
    const runs = holdRows([], ['fig'], { end: 'last' }, without)
    expect(names(land(new Map([['list', without]]), [restore], runs, [back]))).toEqual(['apple', 'pear', 'fig'])
  })

  it('drops the place a row had in the view it leaves', () => {
    const plain = [row('one', 'a0', undefined, 'plain')]
    const out = land(
      new Map([
        ['list', LIST],
        ['plain', plain],
      ]),
      [move('fig', 'list', 'plain', 'a1')],
    )
    expect(names(out)).toEqual(['apple', 'pear'])
    expect(names(out, 'plain')).toEqual(['one', 'fig'])
    expect(out.get('plain')?.every((r) => r.view === undefined)).toBe(true)
  })

  it('names the rows an edit makes or brings straight under a list', () => {
    const ops = [create('a', 'a3'), move('b', 'other', 'list', 'a4'), move('c', 'list', 'other', 'a0')]
    expect(madeUnderParent(ops, 'list')).toEqual(['a', 'b'])
  })
})
