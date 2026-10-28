// Rows Aleph takes away by itself as it tidies the outline leave nothing in
// the Trash (your answer of 2026-10-28, from "Anwar Sheikh" in the Trash): a
// row of one link swapped for its node, and an empty row the caret left. A
// row of one link that carries more stays a row; one something links to goes
// to the trash as before. An undo makes the row again as it was.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME, PERSON, PROJECT, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { addTag, createBlock, setBlockNote } from './blocks.js'
import type { Ctx } from './context.js'
import { removeEmptyRow } from './delete-rendering.js'
import { convertToClone, removePlacement, restoreRemovedRow } from './placements.js'
import { isBlockTrashed } from './trash.js'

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

    restoreRemovedRow(ctx, swapped.removed!)
    removePlacement(ctx, swapped.placement.id)
    expect(rowOf(row.block.id)).toEqual(before)
    expect(isBlockTrashed(ctx, row.block.id)).toBe(false)
    // The file writes it as it did. (The node the swap gave a second place
    // stays filed in the Library, as before this undo went for good.)
    expect(headingOf(renderWorkspace(db).text, row.block.id)).toBe(heading)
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

describe('an empty row the caret left', () => {
  it('goes for good, and its undo makes it again as it was', () => {
    const row = createBlock(ctx, '', null, HOME, 'zz')
    const before = rowOf(row.block.id)
    const file = renderWorkspace(db).text
    expect(headingOf(file, row.block.id)).not.toBeNull()

    const gone = removeEmptyRow(ctx, row.placement.id)
    expect(gone.kind).toBe('removed')
    expect(rowOf(row.block.id)).toEqual({ block: undefined, placements: [] })
    expect(inTrash(row.block.id)).toBe(0)

    if (gone.kind === 'removed') restoreRemovedRow(ctx, gone.row)
    expect(rowOf(row.block.id)).toEqual(before)
    expect(renderWorkspace(db).text).toBe(file)
  })

  it('goes as a Delete takes it when it holds a note, or its saved text is not empty yet', () => {
    const noted = createBlock(ctx, '', null, HOME, 'zz')
    setBlockNote(ctx, noted.block.id, 'a note')
    const typed = createBlock(ctx, 'typed, its emptying not saved yet', null, HOME, 'zzz')
    for (const row of [noted, typed]) {
      expect(removeEmptyRow(ctx, row.placement.id).kind).toBe('trashed')
      expect(inTrash(row.block.id)).toBe(1)
    }
  })

  it('is made again only where it is gone', () => {
    const row = createBlock(ctx, '', null, HOME, 'zz')
    const gone = removeEmptyRow(ctx, row.placement.id)
    if (gone.kind !== 'removed') throw new Error('kept')
    restoreRemovedRow(ctx, gone.row)
    expect(() => restoreRemovedRow(ctx, gone.row)).toThrow(/here already/)
  })
})
