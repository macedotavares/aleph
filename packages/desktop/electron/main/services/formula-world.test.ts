// What a formula reads over the index (FX2, docs/plans/fx2-formula-rows.md
// 2.3, `formula-world.ts`): a row's own value as a list keeps it, a node's
// rows in their order in the file with the Trash's left out, the rows a
// change set names in a long list, a node's cell by its id, and the place
// ABOVE reads beside. The keeper's walk (`formula-kept.test.ts`) holds what
// the keeper makes of these; here each read is held to the rows it names.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FORMULA_KIND } from '@aleph/shared'
import { HOME, PROJECT, SOURCE, storedFormula } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock } from './block-edits.js'
import { getOrCreateDate } from './calendar-dates.js'
import type { Ctx } from './context.js'
import { pinBlock } from './favorites.js'
import { CELL_EMPTY, CELL_FORMULA, CELL_LINK, CELL_NUMBER, CELL_VALUE, cellOf } from './formula-cells.js'
import { ownValueAt, rowHash, type ListColumns } from './formula-columns.js'
import { firstPlace, nodeKind, readCells, readFormulas, readFormulasAmong, readListColumns, readNamedRows } from './formula-world.js'
import { createPlacement } from './placement-edits.js'
import { setBlockKind } from './search.js'
import { trashBlock } from './trash.js'

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-world-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** A node under Home holding rows of `texts`, in order; its id and its rows'. */
function list(texts: readonly string[]): { node: string; rows: string[] } {
  const node = createBlock(ctx, 'Budget', null, HOME, 'zz').block.id
  const rows = texts.map((text, at) => createBlock(ctx, text, null, node, `a${String(at).padStart(3, '0')}`).block.id)
  return { node, rows }
}

/** The blocks a list's columns hold, from their placements' rowids: the columns keep no ids. */
function blocksOf(columns: ListColumns | null): string[] {
  return [...(columns?.rowids ?? [])].map((rowid) => db.prepare('SELECT block_id FROM placements WHERE rowid = ?').pluck().get(rowid) as string)
}

function formula(id: string, typed: string): void {
  setBlockKind(ctx, id, FORMULA_KIND)
  db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(storedFormula(typed), id)
}

describe('a row’s cell', () => {
  it('is its number by the decimal mark, nothing, another value, a formula, or a link’s target', () => {
    expect(cellOf('12.40', null, '.')).toEqual({ kind: CELL_NUMBER, num: 12.4 })
    expect(cellOf('12,40', null, ',')).toEqual({ kind: CELL_NUMBER, num: 12.4 })
    expect(cellOf('', null, '.')).toEqual({ kind: CELL_EMPTY })
    expect(cellOf('Some words', null, '.')).toEqual({ kind: CELL_VALUE, value: { kind: 'text', value: 'Some words' } })
    expect(cellOf('=1+1', FORMULA_KIND, '.')).toEqual({ kind: CELL_FORMULA })
    expect(cellOf(`[[id:${PROJECT}][Project]]`, null, '.')).toEqual({ kind: CELL_LINK, target: PROJECT })
    // A link inside more text is the row's own text.
    expect(cellOf(`See [[id:${PROJECT}][Project]]`, null, '.').kind).toBe(CELL_VALUE)
    // A calendar day is its date.
    expect(cellOf('2026-12-09 Wednesday', null, '.', '2026-12-09')).toEqual({ kind: CELL_VALUE, value: { kind: 'date', day: '2026-12-09' } })
  })
})

describe('a node’s rows', () => {
  it('come in their order in the file, the Trash’s left out, each with its cell; none for a node gone', () => {
    const { node, rows } = list(['12', 'Words', '', `[[id:${PROJECT}][Project]]`, '8'])
    const total = createBlock(ctx, '', null, node, 'b000').block.id
    formula(total, '=SUM(ABOVE)')
    trashBlock(ctx, rows[4] ?? '')
    const columns = readListColumns(db, node, '.')
    const blocks = blocksOf(columns)
    expect(blocks).toEqual([...rows.slice(0, 4), total])
    expect([...(columns?.kinds ?? [])]).toEqual([CELL_NUMBER, CELL_VALUE, CELL_EMPTY, CELL_LINK, CELL_FORMULA])
    expect(columns?.nums[0]).toBe(12)
    // A formula row keeps its id, a row that is no number its value; a number row neither.
    expect(columns?.formulas).toEqual([[4, total]])
    expect(columns?.own).toEqual({ at: [1, 3], values: [{ kind: 'text', value: 'Words' }, PROJECT] })
    // Each row's id hashed, and the rows in the order of their hashes.
    expect([...(columns?.hashes ?? [])]).toEqual(blocks.map(rowHash))
    const order = [...(columns?.order ?? [])]
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4])
    expect(order.map((i) => columns?.hashes[i] ?? 0)).toEqual([...(columns?.hashes ?? [])].sort((a, b) => a - b))
    trashBlock(ctx, node)
    expect(readListColumns(db, node, '.')).toBeNull()
  })

  it('a month’s rows are its days, each its date', () => {
    const { monthId, dayId } = getOrCreateDate(ctx, 2026, 12, 9)
    const columns = readListColumns(db, monthId, '.')
    const at = blocksOf(columns).indexOf(dayId)
    expect(columns?.kinds[at]).toBe(CELL_VALUE)
    expect(columns === null ? undefined : ownValueAt(columns.own, at)).toEqual({ kind: 'date', day: '2026-12-09' })
    expect(readCells(db, [dayId], '.').get(dayId)?.cell).toEqual({ kind: CELL_VALUE, value: { kind: 'date', day: '2026-12-09' } })
  })

  it('named in a long list come in their order with their positions, the Trash’s and other lists’ left out', () => {
    const { node, rows } = list(['1', '2', '3', '4'])
    trashBlock(ctx, rows[2] ?? '')
    const named = readNamedRows(db, node, [rows[3] ?? '', rows[0] ?? '', rows[2] ?? '', PROJECT], '.')
    expect(blocksOf(named.columns)).toEqual([rows[0], rows[3]])
    expect([...named.columns.nums]).toEqual([1, 4])
    expect(named.positions).toEqual(['a000', 'a003'])
  })
})

describe('a node by its id', () => {
  it('reads its cell, or null when it is gone or in the Trash; its kind, or undefined then', () => {
    const { rows } = list(['42', '=x'])
    formula(rows[1] ?? '', '=1')
    trashBlock(ctx, rows[0] ?? '')
    const cells = readCells(db, [rows[0] ?? '', rows[1] ?? '', 'no-such-block'], '.', true)
    const placeOf = (id: string) => db.prepare('SELECT rowid FROM placements WHERE block_id = ?').pluck().all(id) as number[]
    const rowidOf = (id: string) => db.prepare('SELECT rowid FROM blocks WHERE id = ?').pluck().get(id) as number
    // A block in the Trash has no cell, and keeps what says which rows it is.
    expect(Object.fromEntries(cells)).toEqual({
      [rows[0] ?? '']: { cell: null, rowid: rowidOf(rows[0] ?? ''), places: placeOf(rows[0] ?? '') },
      [rows[1] ?? '']: { cell: { kind: CELL_FORMULA }, rowid: rowidOf(rows[1] ?? ''), places: placeOf(rows[1] ?? '') },
      'no-such-block': null,
    })
    expect(nodeKind(db, rows[1] ?? '')).toBe(FORMULA_KIND)
    expect(nodeKind(db, PROJECT)).toBeNull()
    expect(nodeKind(db, rows[0] ?? '')).toBeUndefined()
  })

  it('the workspace’s formulas are the live ones, and among named ids those that are formulas now', () => {
    const { rows } = list(['', '', ''])
    for (const row of rows) formula(row, '=1')
    trashBlock(ctx, rows[2] ?? '')
    expect(readFormulas(db).map(([id]) => id)).toEqual(rows.slice(0, 2))
    expect([...readFormulasAmong(db, [rows[1] ?? '', rows[2] ?? '', PROJECT]).keys()]).toEqual([rows[1]])
  })
})

describe('where ABOVE reads beside a node', () => {
  it('is its oldest place outside the Library and Favorites, its parent live', () => {
    const { node, rows } = list(['5'])
    const row = rows[0] ?? ''
    const first = firstPlace(db, row)
    expect(first?.parent).toBe(node)
    pinBlock(ctx, row)
    createPlacement(ctx, row, PROJECT, 'zz')
    expect(firstPlace(db, row)?.parent).toBe(node)
    trashBlock(ctx, node)
    expect(firstPlace(db, row)?.parent).toBe(PROJECT)
    expect(firstPlace(db, 'no-such-block')).toBeNull()
  })
})
