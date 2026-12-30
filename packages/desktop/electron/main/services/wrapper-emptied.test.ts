// A wrapper whose last row leaves turns back into a clone of its node, by
// whatever path the row leaves (`unwrapEmptied`, clones.ts, which
// `movePlacement` asks at every move): a gesture's move, an outline edit's,
// a connection's. An undo or a redo replays what its step recorded, the
// wrapper's turn a command of its own. A wrapper moved with its rows is no
// node of its own for the Library to file (backlog #2286: one left empty
// kept a heading in the Library and a link line where it stood, and its
// Library row answered no click).

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, present, type OutlineEdit } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { createBlock } from './block-edits.js'
import { reifyPlacementToWrapper } from './clones.js'
import { movePlacement, removePlacement } from './placement-edits.js'
import { moveFilling } from './field-from-parent.js'
import { restoreRemovedRow } from './removed-rows.js'
import { applyOutlineEdit } from './outline-edit.js'
import { applyStepOps, runTool } from './connection-tools.js'

const STAMP = '[2026-12-30 Wed 09:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const LANTERN = 'we000000-0000-4000-a000-000000000001'
const NOTES = 'we000000-0000-4000-a000-000000000002'
const SHELF = 'we000000-0000-4000-a000-000000000003'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

// Lantern stands in Home with a row of its own, and is mentioned in Notes;
// Shelf is where the rows go.
const SOURCE = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Lantern
${drawer(LANTERN)}**** brass, oil
*** Notes
${drawer(NOTES)}**** [[ref:${LANTERN}][Lantern]]
*** Shelf
${drawer(SHELF)}** Library
${drawer(LIBRARY)}`

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-wrapper-emptied-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const placementUnder = (blockId: string, parentId: string) =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(blockId, parentId) as string | undefined
const placementsOf = (blockId: string) => db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id').pluck().all(blockId) as string[]
const live = (id: string) => db.prepare('SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').get(id) !== undefined
const rowsUnder = (parentId: string) => db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(parentId) as string[]

/** The mention in Notes made a wrapper by a Tab under it, with one row of its own. */
function wrapperWithRow() {
  const wrapper = reifyPlacementToWrapper(ctx(), present(placementUnder(LANTERN, NOTES)))
  const row = createBlock(ctx(), 'lit at dusk', null, wrapper.block.id, 'a0')
  return { wrapper, row }
}

describe('a move of the last row out of a wrapper', () => {
  it('turns the wrapper back into a clone of its node, where it stood', () => {
    const { wrapper, row } = wrapperWithRow()
    const moved = movePlacement(ctx(), row.placement.id, NOTES, 'a1')
    expect(live(wrapper.block.id)).toBe(false)
    expect(rowsUnder(NOTES)).toEqual([LANTERN, row.block.id])
    expect(moved.unwrapped?.wrapperId).toBe(wrapper.block.id)
    expect(moved.unwrapped?.canonicalId).toBe(LANTERN)
    expect(moved.unwrapped?.newPlacementId).toBe(placementUnder(LANTERN, NOTES))
  })

  it('leaves a wrapper that keeps a row as it is', () => {
    const { wrapper, row } = wrapperWithRow()
    createBlock(ctx(), 'smoked glass', null, wrapper.block.id, 'a1')
    const moved = movePlacement(ctx(), row.placement.id, NOTES, 'a1')
    expect(live(wrapper.block.id)).toBe(true)
    expect(moved.unwrapped).toBeUndefined()
  })

  it('leaves the wrapper when the step replays its move as recorded', () => {
    const { wrapper, row } = wrapperWithRow()
    const moved = moveFilling(ctx(), row.placement.id, NOTES, 'a1', false, false, {}, true)
    expect(live(wrapper.block.id)).toBe(true)
    expect(moved.unwrapped).toBeUndefined()
  })

  // The step's undo, as the window replays it: the wrapper made again, the
  // node's placement taken away, then the row moved back as recorded.
  it('is undone by the turn the move answered, then the move back', () => {
    const { wrapper, row } = wrapperWithRow()
    const unwrapped = present(movePlacement(ctx(), row.placement.id, NOTES, 'a1').unwrapped)
    if (unwrapped.removed !== null) restoreRemovedRow(ctx(), unwrapped.removed)
    removePlacement(ctx(), unwrapped.newPlacementId)
    moveFilling(ctx(), row.placement.id, wrapper.block.id, 'a0', false, false, {}, true)
    expect(live(wrapper.block.id)).toBe(true)
    expect(rowsUnder(NOTES)).toEqual([wrapper.block.id])
    expect(rowsUnder(wrapper.block.id)).toEqual([row.block.id])
  })
})

// The bug as it came: the wrapper and its row selected and dropped into
// another node, a move each, the wrapper's first.
describe('a wrapper moved with its rows, a move each', () => {
  it('is filed in no Library, and turns back into a clone in its new place', () => {
    const { wrapper, row } = wrapperWithRow()
    movePlacement(ctx(), wrapper.placement.id, SHELF, 'a0')
    expect(placementsOf(wrapper.block.id)).toEqual([SHELF])
    movePlacement(ctx(), row.placement.id, SHELF, 'a1')
    expect(live(wrapper.block.id)).toBe(false)
    expect(rowsUnder(SHELF)).toEqual([LANTERN, row.block.id])
    expect(placementUnder(wrapper.block.id, LIBRARY_BLOCK_ID)).toBeUndefined()
  })
})

describe('an outline edit that moves the last row out of a wrapper', () => {
  const moveOut = (rowPlacement: string, rowBlock: string, wrapperId: string): OutlineEdit['ops'][number] => ({
    kind: 'move',
    placementId: rowPlacement,
    blockId: rowBlock,
    from: { parentId: wrapperId, position: 'a0' },
    to: { parentId: NOTES, position: 'a1' },
  })

  it('turns the wrapper when no op of the edit does, its receipt the turn', () => {
    const { wrapper, row } = wrapperWithRow()
    const answer = applyOutlineEdit(ctx(), { ops: [moveOut(row.placement.id, row.block.id, wrapper.block.id)] })
    expect(live(wrapper.block.id)).toBe(false)
    expect(answer.receipts[0]).toMatchObject({ wrapperId: wrapper.block.id, canonicalId: LANTERN })
  })

  it("leaves the turn to the edit's own unwrap op, with the ids the window made", () => {
    const { wrapper, row } = wrapperWithRow()
    const newPlacementId = 'we000000-0000-4000-a000-0000000000a1'
    const answer = applyOutlineEdit(ctx(), {
      ops: [
        moveOut(row.placement.id, row.block.id, wrapper.block.id),
        { kind: 'unwrap', placementId: wrapper.placement.id, wrapperId: wrapper.block.id, canonicalId: LANTERN, newPlacementId, at: 0 },
      ],
    })
    expect(answer.receipts[0]).toBeNull()
    expect(placementUnder(LANTERN, NOTES)).toBe(newPlacementId)
  })

  it('leaves the wrapper when the edit is a step replayed', () => {
    const { wrapper, row } = wrapperWithRow()
    applyOutlineEdit(ctx(), { ops: [moveOut(row.placement.id, row.block.id, wrapper.block.id)], asRecorded: true })
    expect(live(wrapper.block.id)).toBe(true)
  })
})

describe("a connection's move of the last row out of a wrapper", () => {
  it('turns the wrapper, and its undo brings the wrapper and the row back', async () => {
    const { wrapper, row } = wrapperWithRow()
    const answer = await runTool(ctx(), 'Claude', 'move_node', { id: row.block.id, to: NOTES })
    expect(live(wrapper.block.id)).toBe(false)
    expect(rowsUnder(NOTES)).toEqual([LANTERN, row.block.id])
    applyStepOps(ctx(), answer.step?.undo ?? [], null)
    expect(live(wrapper.block.id)).toBe(true)
    expect(rowsUnder(NOTES)).toEqual([wrapper.block.id])
    expect(rowsUnder(wrapper.block.id)).toEqual([row.block.id])
  })
})
