// Rows Aleph takes away by itself as it tidies the outline, and an empty row
// you delete, leave nothing in the Trash (your answers of 2026-10-28, from
// "Anwar Sheikh" in the Trash, and 2026-12-01): a row of one link swapped for
// its node, and an empty row however it is deleted. A row that carries more
// stays a row; one something links to goes to the trash as before. An undo
// makes the row again as it was.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { emptyRowText, generateKeyBetween, present } from '@aleph/shared'
import { HOME, PERSON, PROJECT, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { addTag } from './tag-edits.js'
import { createBlock, setBlockNote } from './block-edits.js'
import type { Ctx } from './context.js'
import { deleteRendering, deleteRenderings } from './delete-rendering.js'
import { convertToClone } from './clones.js'
import { restoreRemovedRow } from './removed-rows.js'
import { createPlacement, removePlacement } from './placement-edits.js'
import { getChildren } from './child-rows.js'
import { isBlockTrashed, restoreBlock, restoreBlocks, trashBlock, trashBlocks } from './trash.js'
import { redoPasteRows, undoPasteRows } from './paste-rows.js'

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-removed-rows-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** A heading the file writes for `id`: its line and its drawer. */
const headingOf = (text: string, id: string) => {
  const lines = text.split('\n')
  const at = lines.indexOf(`:ID: ${id}`)
  return at < 2 ? null : lines.slice(at - 2, lines.indexOf(':END:', at) + 1).join('\n')
}

/** The row's block and placement as the index holds them. */
const rowOf = (blockId: string) => ({
  block: db.prepare('SELECT * FROM blocks WHERE id = ?').get(blockId),
  placements: db.prepare('SELECT * FROM placements WHERE block_id = ?').all(blockId),
})
const inTrash = (blockId: string) => db.prepare('SELECT COUNT(*) FROM trash WHERE block_id = ?').pluck().get(blockId)

describe('a row of one link, swapped for its node', () => {
  it('goes for good, and its undo makes it again as it was', () => {
    const row = createBlock(ctx, `[[id:${PERSON}][Ana]]`, null, PROJECT, 'zz')
    const before = rowOf(row.block.id)
    const heading = headingOf(renderWorkspace(db).text, row.block.id)
    expect(heading).not.toBeNull()

    const swapped = convertToClone(ctx, row.placement.id, PERSON)
    expect(swapped.removed?.block.id).toBe(row.block.id)
    expect(rowOf(row.block.id)).toEqual({ block: undefined, placements: [] })
    expect(inTrash(row.block.id)).toBe(0)
    expect(isBlockTrashed(ctx, row.block.id)).toBe(true)
    // A day the Calendar hasn't made is no block gone.
    expect(isBlockTrashed(ctx, '00000000-0000-0000-0003-000020270115')).toBe(false)

    restoreRemovedRow(ctx, present(swapped.removed))
    removePlacement(ctx, swapped.placement.id)
    expect(rowOf(row.block.id)).toEqual(before)
    expect(isBlockTrashed(ctx, row.block.id)).toBe(false)
    // The file writes it as it did. (The node the swap gave a second place
    // stays filed in the Library, as before this undo went for good.)
    expect(headingOf(renderWorkspace(db).text, row.block.id)).toBe(heading)
  })

  // The receipt the window keeps for the undo carried 5 of the row's
  // columns: a row captured on the phone, made by an app or made at a place
  // came back without where it came from (backlog #156). The main process
  // keeps the whole row, as it keeps an empty row's.
  it('comes back with every column on its undo, where it came from and where it was made too', () => {
    const row = createBlock(ctx, `[[id:${PERSON}][Ana]]`, null, PROJECT, 'zz')
    db.prepare(
      "UPDATE blocks SET origin = 'phone', changed_by = 'an app', made_at = ?, geo = '41.15,-8.61', radius = 150, place_quiet = 1, role = 'a role' WHERE id = ?",
    ).run(HOME, row.block.id)
    const before = rowOf(row.block.id)

    const swapped = convertToClone(ctx, row.placement.id, PERSON)
    const receipt = swapped.removed
    expect(receipt?.block.id).toBe(row.block.id)
    expect(rowOf(row.block.id)).toEqual({ block: undefined, placements: [] })

    if (receipt !== null) restoreRemovedRow(ctx, receipt)
    removePlacement(ctx, swapped.placement.id)
    expect(rowOf(row.block.id)).toEqual(before)
  })

  // Held for its swap's undo alone: to the paste's guards, which bring back
  // a row a delete took, it is gone, and a redo made it again beside its
  // node, at its node's position.
  it('stays gone to the redo of a paste that made it', () => {
    const row = createBlock(ctx, `[[id:${PERSON}][Ana]]`, null, PROJECT, 'zz')
    convertToClone(ctx, row.placement.id, PERSON)
    redoPasteRows(ctx, { created: [{ blockId: row.block.id, placementId: row.placement.id }], placed: [], restored: [], replaced: null, tagBlocks: [] })
    expect(rowOf(row.block.id)).toEqual({ block: undefined, placements: [] })
    expect(getChildren(ctx, PROJECT).filter((r) => r.placement.position === 'zz').map((r) => r.block.id)).toEqual([PERSON])
  })

  it('stays a row when it carries a note, a tag or a field', () => {
    const noted = createBlock(ctx, `[[id:${PERSON}][Ana]]`, null, PROJECT, 'zz')
    setBlockNote(ctx, noted.block.id, 'a note')
    const tagged = createBlock(ctx, `[[id:${PERSON}][Ana]]`, null, PROJECT, 'zzz')
    addTag(ctx, tagged.block.id, 'task')
    for (const row of [noted, tagged]) {
      expect(() => convertToClone(ctx, row.placement.id, PERSON)).toThrow(/stays a block of its own/)
      expect(rowOf(row.block.id).placements).toHaveLength(row === tagged ? 2 : 1)
      expect(inTrash(row.block.id)).toBe(0)
    }
  })

  it('goes to the trash when something links to it, where an undo finds it', () => {
    const linked = createBlock(ctx, `[[id:${PERSON}][Ana]]`, null, PROJECT, 'zz')
    createBlock(ctx, `see [[id:${linked.block.id}][Ana]]`, null, HOME, 'zz')
    const swapped = convertToClone(ctx, linked.placement.id, PERSON)
    expect(swapped.removed).toBeNull()
    expect(inTrash(linked.block.id)).toBe(1)
  })
})

describe('an empty row you delete', () => {
  it('goes for good, and its undo makes it again as it was', () => {
    const row = createBlock(ctx, '', null, HOME, 'zz')
    // Every column comes back, the ones a receipt of five would drop too.
    db.prepare("UPDATE blocks SET origin = 'pasted', made_at = 'somewhere' WHERE id = ?").run(row.block.id)
    const before = rowOf(row.block.id)
    const file = renderWorkspace(db).text
    expect(headingOf(file, row.block.id)).not.toBeNull()

    expect(deleteRendering(ctx, row.placement.id).kind).toBe('trashed')
    expect(rowOf(row.block.id)).toEqual({ block: undefined, placements: [] })
    expect(inTrash(row.block.id)).toBe(0)

    restoreBlock(ctx, row.block.id)
    expect(rowOf(row.block.id)).toEqual(before)
    expect(renderWorkspace(db).text).toBe(file)
  })

  it('counts as empty exactly what emptyRowText counts', () => {
    // The window's test and the main process's are one function.
    for (const text of ['', ' ', '\t', '​', '﻿', ' ​ ', 'a', ' a ', '​a']) {
      const row = createBlock(ctx, 'x', null, HOME, 'zz')
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(text, row.block.id)
      deleteRendering(ctx, row.placement.id)
      const goneForGood = rowOf(row.block.id).block === undefined && inTrash(row.block.id) === 0
      expect(goneForGood, JSON.stringify(text)).toBe(emptyRowText(text))
    }
  })

  it('goes to the Trash when it holds anything', () => {
    const noted = createBlock(ctx, '', null, HOME, 'a1')
    setBlockNote(ctx, noted.block.id, 'a note')
    const tagged = createBlock(ctx, '', null, HOME, 'a2')
    addTag(ctx, tagged.block.id, 'task')
    const parent = createBlock(ctx, '', null, HOME, 'a3')
    createBlock(ctx, 'a step', null, parent.block.id, 'zz')
    const placed = createBlock(ctx, '', null, HOME, 'a4')
    createPlacement(ctx, placed.block.id, PROJECT, 'zz', { isReference: true })
    const linked = createBlock(ctx, '', null, HOME, 'a5')
    createBlock(ctx, `see [[id:${linked.block.id}][x]]`, null, HOME, 'a6')
    // Through the Trash's door itself: a Delete would only detach a row with a second place or a link to it.
    for (const row of [noted, tagged, parent, placed, linked]) {
      trashBlock(ctx, row.block.id)
      expect(inTrash(row.block.id)).toBe(1)
    }
  })

  it('takes the trashed rows under it out to where it stood, and its undo puts them back', () => {
    // A real order key, as the rows' own: the moved-out rows are placed between it and the next.
    const last = getChildren(ctx, HOME).at(-1)?.placement.position ?? null
    const parent = createBlock(ctx, '', null, HOME, generateKeyBetween(last, null))
    const child = createBlock(ctx, 'a step', null, parent.block.id, 'a0')
    deleteRendering(ctx, child.placement.id)
    expect(inTrash(child.block.id)).toBe(1)
    const placement = (id: string) => db.prepare('SELECT parent_id, position FROM placements WHERE block_id = ?').get(id) as { parent_id: string; position: string }

    deleteRendering(ctx, parent.placement.id)
    expect(rowOf(parent.block.id)).toEqual({ block: undefined, placements: [] })
    expect(inTrash(parent.block.id)).toBe(0)
    const out = placement(child.block.id)
    expect(out.parent_id).toBe(HOME)
    expect(out.position > parent.placement.position).toBe(true)
    expect(inTrash(child.block.id)).toBe(1)

    restoreBlock(ctx, parent.block.id)
    expect(placement(child.block.id)).toEqual({ parent_id: parent.block.id, position: 'a0' })
    expect(inTrash(child.block.id)).toBe(1)
  })

  it('in a selection mixing empty rows and rows with text, only the text goes to the Trash', () => {
    const rows = [createBlock(ctx, '', null, HOME, 'zz1'), createBlock(ctx, 'kept text', null, HOME, 'zz2'), createBlock(ctx, '', null, HOME, 'zz3')]
    const ids = rows.map((r) => r.block.id)
    const before = rows.map((r) => rowOf(r.block.id))
    expect(deleteRenderings(ctx, rows.map((r) => r.placement.id)).map((a) => a?.kind)).toEqual(['trashed', 'trashed', 'trashed'])
    expect(db.prepare('SELECT block_id FROM trash WHERE root_id IS NULL').pluck().all()).toEqual([ids[1]])

    restoreBlocks(ctx, ids)
    expect(rows.map((r) => rowOf(r.block.id))).toEqual(before)
    expect(db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)

    trashBlocks(ctx, ids)
    expect(db.prepare('SELECT block_id FROM trash WHERE root_id IS NULL').pluck().all()).toEqual([ids[1]])
    expect(rowOf(present(ids[0])).block).toBeUndefined()
    expect(rowOf(present(ids[2])).block).toBeUndefined()
  })

  it('leaves no stale copy when the write that took it is rolled back', () => {
    const row = createBlock(ctx, '', null, HOME, 'zz')
    expect(() =>
      db.transaction(() => {
        trashBlock(ctx, row.block.id)
        throw new Error('refused')
      })(),
    ).toThrow('refused')
    expect(rowOf(row.block.id).block).toBeDefined()

    // It holds text by now: it goes to the Trash, and a restore finds that entry.
    db.prepare("UPDATE blocks SET content = 'now written' WHERE id = ?").run(row.block.id)
    trashBlock(ctx, row.block.id)
    expect(inTrash(row.block.id)).toBe(1)
    restoreBlock(ctx, row.block.id)
    expect((rowOf(row.block.id).block as { content: string }).content).toBe('now written')
    expect(inTrash(row.block.id)).toBe(0)
  })

  // The store kept the row a rolled-back delete took, and the paste's guards
  // read the row, still there, as gone: the undo of the paste that made it
  // left it in the outline (backlog #157). A preview, which always rolls
  // back, and an edit refused at a later op leave the same.
  it('leaves no row a rolled-back delete took reading as gone to a paste\'s undo', () => {
    const row = createBlock(ctx, '', null, HOME, 'zz')
    expect(() =>
      db.transaction(() => {
        trashBlock(ctx, row.block.id)
        throw new Error('refused')
      })(),
    ).toThrow('refused')
    expect(rowOf(row.block.id).block).toBeDefined()

    undoPasteRows(ctx, { created: [{ blockId: row.block.id, placementId: row.placement.id }], placed: [], restored: [], replaced: null, tagBlocks: [] })
    expect(rowOf(row.block.id)).toEqual({ block: undefined, placements: [] })
  })
})
