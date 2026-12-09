// A row an undo takes away is gone for good, and Redo makes it again (TASKS.md,
// Outliner, your answer of 2026-11-13): taken away, its rows leave the index
// with nothing in the trash; made again, the index reads as it did, its
// derived tables with it; a row something else holds goes to the trash as
// before; and every table of the index is one the take reads, one kept from
// those, or one no made row owns a row of.

import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { addTag, removeTag } from './tag-edits.js'
import { createBlock, setBlockNote, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { settleDayRows } from './day-rows.js'
import { bringBack, isHeld, takeAwayMade } from './take-away.js'
import { ELSEWHERE, KEPT_FROM, OWNED } from './taken-rows.js'
import { trashBlock } from './trash.js'
import { undoPasteRows, redoPasteRows, duplicateRows, pasteRows } from './paste-rows.js'
import { applyOutlineEdit } from './outline-edit.js'
import { generateNKeysBetween, newBlockId, present, type OutlineOp } from '@aleph/shared'
import { copyRows } from './rows-clipboard.js'

const STAMP = '[2026-11-01 Sun 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const STATUS = 'ta000000-0000-4000-a000-0000000000d1'
const OTHER = 'ta000000-0000-4000-a000-0000000000f1'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer(HOME)}*** Another row\n${drawer(OTHER)}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** ideia\n${drawer('ta000000-0000-4000-a000-0000000000e1')}` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}*** status\n${drawer(STATUS, ':TYPE: free\n:MULTI: false\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T, source = SOURCE): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-take-away-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The index's rows a take or a make can change: the owned tables and the ones kept from them, in a stable order. */
function index(db: Database): Record<string, string[]> {
  settleDayRows(db)
  const out: Record<string, string[]> = {}
  for (const table of [...OWNED.map(([t]) => t), 'block_links', 'block_places', 'tag_carriers', 'day_rows', 'trash']) {
    out[table] = (db.prepare(`SELECT * FROM "${table}"`).all() as object[]).map((r) => JSON.stringify(r)).sort()
  }
  return out
}

/** A row made under Home with what a made row can carry: a tag, a note, a field's value, rows under it, a link among them. */
function madeRow(ctx: Ctx): { id: string; child: string } {
  const row = createBlock(ctx, 'A row made', null, HOME, 'a5')
  const id = row.block.id
  addTag(ctx, id, 'ideia')
  setBlockNote(ctx, id, 'Its note')
  addPropertyValue(ctx, { id: randomUUID(), blockId: id, propertyId: STATUS }, 'draft', null)
  const child = createBlock(ctx, 'Under it', null, id, 'a0').block.id
  createBlock(ctx, 'And under that', null, child, 'a0')
  updateBlock(ctx, child, `Under it, see [[id:${id}][A row made]]`, null)
  return { id, child }
}

describe('a made row an undo takes away', () => {
  it('goes for good with its rows, leaving nothing in the trash, and comes back as it was', () => {
    withCtx((ctx) => {
      const before = index(ctx.db)
      const { id } = madeRow(ctx)
      const made = index(ctx.db)
      expect(takeAwayMade(ctx, id)).toBe('taken')
      expect(isHeld(ctx.db, id)).toBe(true)
      expect(index(ctx.db)).toEqual(before)
      bringBack(ctx, id)
      expect(isHeld(ctx.db, id)).toBe(false)
      expect(index(ctx.db)).toEqual(made)
      // Taken again and back again: the same.
      expect(takeAwayMade(ctx, id)).toBe('taken')
      bringBack(ctx, id)
      expect(index(ctx.db)).toEqual(made)
    })
  })

  it('goes to the trash, as before, when something outside it holds it: a mention, a value, another place', () => {
    withCtx((ctx) => {
      const mentioned = createBlock(ctx, 'Mentioned', null, HOME, 'a6').block.id
      updateBlock(ctx, OTHER, `Another row, see [[id:${mentioned}][Mentioned]]`, null)
      expect(takeAwayMade(ctx, mentioned)).toBe('trashed')
      expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(mentioned)).toBeDefined()
      bringBack(ctx, mentioned)
      expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(mentioned)).toBeUndefined()

      const named = createBlock(ctx, 'Named by a value', null, HOME, 'a7').block.id
      addPropertyValue(ctx, { id: randomUUID(), blockId: OTHER, propertyId: STATUS }, 'Named by a value', named)
      expect(takeAwayMade(ctx, named)).toBe('trashed')

      const placed = createBlock(ctx, 'Placed twice', null, HOME, 'a8').block.id
      createBlock(ctx, 'x', null, OTHER, 'a0')
      ctx.db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, 0)').run(randomUUID(), placed, OTHER, 'b0', 1)
      expect(takeAwayMade(ctx, placed)).toBe('trashed')
    })
  })

  // A tag the undone step made new goes for good too (TASKS.md, Properties &
  // tags, 2026-11-16), its colour with it; the redo brings it back as it was.
  it('a tag a # made new, undone: gone for good with its Fields and its colour, and made again by the redo as it was', () => {
    withCtx((ctx) => {
      const row = createBlock(ctx, 'A row', null, HOME, 'a5').block.id
      const before = index(ctx.db)
      const added = addTag(ctx, row, 'novo')
      const tag = present(added.tagBlockCreated)
      expect(tag).not.toBeNull()
      const colour = ctx.db.prepare('SELECT color FROM tag_colors WHERE tag_id = ?').pluck().get(tag)
      // The tag's own rows: its block and its Fields, their places.
      const own = () => ({
        blocks: ctx.db.prepare('SELECT * FROM blocks WHERE id = ? OR id IN (SELECT block_id FROM placements WHERE parent_id = ?) ORDER BY id').all(tag, tag),
        places: ctx.db.prepare('SELECT * FROM placements WHERE block_id = ? OR parent_id = ? ORDER BY id').all(tag, tag),
      })
      const tagged = own()
      // The undo, as the history store runs it.
      removeTag(ctx, row, 'novo')
      expect(takeAwayMade(ctx, tag)).toBe('taken')
      expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ? OR id IN (SELECT block_id FROM placements WHERE parent_id = ?)').pluck().get(tag, tag)).toBe(0)
      expect(ctx.db.prepare('SELECT 1 FROM tag_colors WHERE tag_id = ?').get(tag)).toBeUndefined()
      expect(index(ctx.db)).toEqual(before)
      // The redo: the tag back first, then the row tagged with it, its id and colour as they were.
      bringBack(ctx, tag)
      expect(addTag(ctx, row, 'novo').tagBlockCreated).toBeNull()
      expect(ctx.db.prepare('SELECT color FROM tag_colors WHERE tag_id = ?').pluck().get(tag)).toBe(colour)
      expect(own()).toEqual(tagged)
      // A # typed again after the undo, with no redo, makes it again.
      removeTag(ctx, row, 'novo')
      expect(takeAwayMade(ctx, tag)).toBe('taken')
      expect(addTag(ctx, row, 'novo').tagBlockCreated).not.toBeNull()
    })
  })

  it('a tag something holds by the undo, another row carrying it, goes to the trash as before', () => {
    withCtx((ctx) => {
      const row = createBlock(ctx, 'A row', null, HOME, 'a5').block.id
      const tag = present(addTag(ctx, row, 'novo').tagBlockCreated)
      addTag(ctx, OTHER, 'novo')
      removeTag(ctx, row, 'novo')
      expect(takeAwayMade(ctx, tag)).toBe('trashed')
    })
  })

  it('a tag a paste brought, undone with the paste: gone for good, and the redo brings it back', () => {
    withCtx((ctx) => {
      // A row copied with #ideia, pasted as one with a tag no workspace had.
      const row = createBlock(ctx, 'Pasted', null, HOME, 'a5').block.id
      addTag(ctx, row, 'ideia')
      const placementId = ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(row, HOME) as string
      const { payload } = copyRows(ctx, { rows: [{ placementId, blockId: row }], mode: 'copy' })
      const brought = JSON.stringify({ ...payload, org: payload.org.replace(':ideia:', ':trazida:') })
      const pasted = pasteRows(ctx, { target: { kind: 'end', parentId: HOME }, payload: brought, text: '', asClones: false })
      const tags = pasted.receipt.tagBlocks
      expect(tags).toHaveLength(1)
      const after = index(ctx.db)
      undoPasteRows(ctx, pasted.receipt)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
      expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(tags[0])).toBeUndefined()
      redoPasteRows(ctx, pasted.receipt)
      expect(index(ctx.db)).toEqual(after)
    })
  })

  // Apart today (backlog #1481): the Duplicate's copy names the same private value node as the row it
  // copied, so its undo finds the node held outside the copy and sends the copy to the trash. Since #1324
  // the made row's value has a node of its own, as the editor makes one; the day #1481 is settled this
  // case is a plain `it` again.
  it.fails('a paste’s and a Duplicate’s rows: undone for good, redone as they were', () => {
    withCtx((ctx) => {
      const { id } = madeRow(ctx)
      const placement = ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, HOME) as string
      const result = duplicateRows(ctx, { rows: [{ placementId: placement, blockId: id }] })
      const after = index(ctx.db)
      undoPasteRows(ctx, result.receipt)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
      redoPasteRows(ctx, result.receipt)
      expect(index(ctx.db)).toEqual(after)
    })
  })

  // The index's order is the order rows were made in, which a walk's seeded
  // picks follow: a redo makes them again in it, whatever their ids, which
  // hold random bits (the two-device walk parted at a redone paste whose
  // row came back after its own child).
  it('redone, a paste’s rows are made again in the order they were made, whatever their ids', () => {
    withCtx((ctx) => {
      // Ids that sort against the order the paste makes them: each row's below its parent's, and the later sibling's below the earlier's.
      const ids = ['f0000000-0000-7000-8000-000000000001', 'c0000000-0000-7000-8000-000000000002', '80000000-0000-7000-8000-000000000003', '40000000-0000-7000-8000-000000000004']
      const text =
        `* Pasted\n${drawer(present(ids[0]))}** First under it\n${drawer(present(ids[1]))}*** Under that\n${drawer(present(ids[2]))}** Second under it\n${drawer(present(ids[3]))}`
      const pasted = pasteRows(ctx, { target: { kind: 'end', parentId: HOME }, payload: null, text, asClones: false })
      const order = () => ({
        blocks: ctx.db.prepare('SELECT id FROM blocks WHERE id IN (SELECT value FROM json_each(?)) ORDER BY rowid').pluck().all(JSON.stringify(ids)),
        placements: ctx.db.prepare('SELECT block_id FROM placements WHERE block_id IN (SELECT value FROM json_each(?)) ORDER BY rowid').pluck().all(JSON.stringify(ids)),
      })
      expect(order()).toEqual({ blocks: ids, placements: ids })
      undoPasteRows(ctx, pasted.receipt)
      expect(order()).toEqual({ blocks: [], placements: [] })
      redoPasteRows(ctx, pasted.receipt)
      expect(order()).toEqual({ blocks: ids, placements: ids })
    })
  })

  // A value whose text holds a link has a block of its own, which its
  // holder's value alone names (EA13d's probe, 2026-11-18: the Duplicate's
  // undo left the copy's one standing nowhere, which no file writes).
  it('a Duplicate of a row whose value has its own block: undone, the copy takes its value’s block with it', () => {
    const FILM = 'ta000000-0000-4000-a000-0000000000a1'
    const source = SOURCE.replace(
      `*** Another row\n${drawer(OTHER)}`,
      `*** Another row\n${drawer(OTHER)}*** A film\n${drawer(FILM, `:status: Directed by [[id:${OTHER}][Another row]]\n`)}`,
    )
    withCtx((ctx) => {
      const valueBlocks = () =>
        ctx.db
          .prepare('SELECT v.ref_block_id FROM block_property_values v WHERE v.ref_block_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM placements WHERE block_id = v.ref_block_id)')
          .pluck()
          .all() as string[]
      expect(valueBlocks()).toHaveLength(1)
      const before = index(ctx.db)
      const placement = ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(FILM, HOME) as string
      const result = duplicateRows(ctx, { rows: [{ placementId: placement, blockId: FILM }] })
      expect(valueBlocks()).toHaveLength(2)
      const after = index(ctx.db)
      undoPasteRows(ctx, result.receipt)
      expect(index(ctx.db)).toEqual(before)
      redoPasteRows(ctx, result.receipt)
      expect(index(ctx.db)).toEqual(after)
    }, source)
  })

  it('replayed at the key (P4): the undo of a making takes the row away for good, and its redo makes it again', () => {
    withCtx((ctx) => {
      const before = index(ctx.db)
      const blockId = newBlockId()
      const placementId = randomUUID()
      applyOutlineEdit(ctx, { ops: [{ kind: 'create', blockId, placementId, parentId: HOME, position: 'a5', content: 'Made at the key', at: Date.now(), task: null }] })
      const made = index(ctx.db)
      applyOutlineEdit(ctx, { ops: [{ kind: 'trash', blockId, placementId, parentId: HOME, made: true }] })
      expect(index(ctx.db)).toEqual(before)
      expect(isHeld(ctx.db, blockId)).toBe(true)
      applyOutlineEdit(ctx, { ops: [{ kind: 'restore', blockId, placementId, parentId: HOME, position: 'a5' }] })
      expect(index(ctx.db)).toEqual(made)

      // Named elsewhere by then: to the trash, as a Delete takes it, and back from it.
      updateBlock(ctx, OTHER, `Another row, see [[id:${blockId}][Made at the key]]`, null)
      applyOutlineEdit(ctx, { ops: [{ kind: 'trash', blockId, placementId, parentId: HOME, made: true }] })
      expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(blockId)).toBeDefined()
      applyOutlineEdit(ctx, { ops: [{ kind: 'restore', blockId, placementId, parentId: HOME, position: 'a5' }] })
      expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(blockId)).toBeUndefined()
      expect(ctx.db.prepare('SELECT parent_id FROM placements WHERE id = ?').pluck().get(placementId)).toBe(HOME)
    })
  })

  /** `n` rows to make under Home at the key, after `after`. */
  const rowsToMake = (n: number, after: string) => {
    const at = Date.now()
    return generateNKeysBetween(after, null, n).map((position, i) => ({ blockId: newBlockId(at + i), placementId: randomUUID(), position }))
  }
  type Made = ReturnType<typeof rowsToMake>
  const making = (rows: Made): OutlineOp[] =>
    rows.map((r, i) => ({ kind: 'create', ...r, parentId: HOME, content: `pasted row ${i + 1}`, at: Date.now(), task: null }))
  /** The undo of their making, last row first, as the window sends it. */
  const unmaking = (rows: Made): OutlineOp[] =>
    [...rows].reverse().map((r) => ({ kind: 'trash', blockId: r.blockId, placementId: r.placementId, parentId: HOME, made: true }))

  // F12 (EA15b part 3): the session held 500 rows, so an undo of more dropped
  // its own first rows as it went, and its redo, finding one missing, was
  // refused whole.
  it('a step of 600 rows taken away comes back whole', () => {
    withCtx((ctx) => {
      const { db } = ctx
      const count = () => db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(HOME) as number
      const rows = rowsToMake(600, 'a5')
      applyOutlineEdit(ctx, { ops: making(rows) })
      expect(count()).toBe(601)
      applyOutlineEdit(ctx, { ops: unmaking(rows) })
      expect(count()).toBe(1)
      expect(db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
      applyOutlineEdit(ctx, { ops: rows.map((r) => ({ kind: 'restore', blockId: r.blockId, placementId: r.placementId, parentId: HOME, position: r.position })) })
      expect(count()).toBe(601)
    })
  })

  it('past 500 rows held, the oldest step’s rows go and the newest stays whole', () => {
    withCtx((ctx) => {
      const first = rowsToMake(300, 'a5')
      const second = rowsToMake(300, present(first[first.length - 1]).position)
      applyOutlineEdit(ctx, { ops: making(first) })
      applyOutlineEdit(ctx, { ops: making(second) })
      applyOutlineEdit(ctx, { ops: unmaking(second) })
      applyOutlineEdit(ctx, { ops: unmaking(first) })
      const heldOf = (rows: Made) => rows.filter((r) => isHeld(ctx.db, r.blockId)).length
      expect(heldOf(first)).toBe(300)
      expect(heldOf(second)).toBe(200)
    })
  })

  // A refused write kept what it took for a redo, and the paste's guard read
  // the row, still there, as held: the paste's undo left it (backlog #157).
  it('holds nothing a rolled-back undo took, so the paste\'s undo still takes the row', () => {
    withCtx((ctx) => {
      const row = createBlock(ctx, 'pasted', null, HOME, 'zz')
      expect(() =>
        ctx.db.transaction(() => {
          takeAwayMade(ctx, row.block.id)
          throw new Error('refused')
        })(),
      ).toThrow('refused')
      expect(isHeld(ctx.db, row.block.id)).toBe(false)
      undoPasteRows(ctx, { created: [{ blockId: row.block.id, placementId: row.placement.id }], placed: [], restored: [], replaced: null, tagBlocks: [] })
      expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(row.block.id)).toBeUndefined()
      expect(isHeld(ctx.db, row.block.id)).toBe(true)
    })
  })

  it('reads every table of the index it must: each owned, kept from those, or none of a made row', () => {
    withCtx((ctx) => {
      const tables = ctx.db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{ name: string; sql: string }>
      const virtual = tables.filter((t) => t.sql.startsWith('CREATE VIRTUAL')).map((t) => t.name)
      const owned = new Set(OWNED.map(([t]) => t))
      const unseen = tables
        .map((t) => t.name)
        .filter((name) => !virtual.some((v) => name.startsWith(`${v}_`)))
        .filter((name) => !owned.has(name) && !KEPT_FROM.has(name) && !ELSEWHERE.has(name))
      expect(unseen).toEqual([])
    })
  })
})

// A row an undo takes away that a Template's copies name as their source
// (backlog 01a1fb66-1a50): the paste work's walk took a pasted Template row
// away for good and left the copies it had seeded naming nothing. A Delete
// of a Template row takes the copies nobody edited with it, and leaves the
// others naming it in the trash (`cascadeTrashTemplateCopies`, spec §8.1):
// the undo takes those copies away with it for good, and with a copy edited
// sends the row to the trash as a Delete does.
describe('a Template row an undo takes away', () => {
  const TAG = 'ta000000-0000-4000-a000-0000000000b1'
  const TEMPLATE = 'ta000000-0000-4000-a000-0000000000b2'
  const WEBSITE = 'ta000000-0000-4000-a000-0000000000b3'
  const SHOP = 'ta000000-0000-4000-a000-0000000000b4'
  const withTemplate =
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
    `** Home\n${drawer(HOME)}*** Website  :proj:\n${drawer(WEBSITE)}*** Shop  :proj:\n${drawer(SHOP)}` +
    `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** proj\n${drawer(TAG)}` +
    `**** Template\n${drawer(TEMPLATE, ':KIND: template\n')}`

  /** Blocks whose Template mark names a block the index doesn't hold. */
  const dangling = (db: Database) =>
    db.prepare('SELECT id FROM blocks WHERE template_source_id IS NOT NULL AND template_source_id NOT IN (SELECT id FROM blocks)').pluck().all()
  const copiesOf = (db: Database, source: string) =>
    db.prepare('SELECT id FROM blocks WHERE template_source_id = ? ORDER BY rowid').pluck().all(source) as string[]
  const copyUnder = (db: Database, parent: string, source: string) =>
    db.prepare('SELECT b.id FROM blocks b JOIN placements p ON p.block_id = b.id WHERE p.parent_id = ? AND b.template_source_id = ?').pluck().get(parent, source) as string
  const trashed = (db: Database, id: string) => db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
  const paste = (ctx: Ctx) =>
    pasteRows(ctx, { target: { kind: 'end', parentId: TEMPLATE }, payload: null, text: '* Checklist\n** A step\n', asClones: false })

  it('undone with its paste: the copies it seeded go with it for good, and the redo brings them back as they were', () => {
    withCtx((ctx) => {
      const before = index(ctx.db)
      const pasted = paste(ctx)
      const row = present(pasted.rows[0]).blockId
      expect(copiesOf(ctx.db, row)).toHaveLength(2)
      const after = index(ctx.db)
      undoPasteRows(ctx, pasted.receipt)
      expect(dangling(ctx.db)).toEqual([])
      expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
      expect(index(ctx.db)).toEqual(before)
      redoPasteRows(ctx, pasted.receipt)
      expect(index(ctx.db)).toEqual(after)
      // Undone again: the same.
      undoPasteRows(ctx, pasted.receipt)
      expect(index(ctx.db)).toEqual(before)
    }, withTemplate)
  })

  it('a row typed into a Template, undone: its copies go with it, and come back with the redo', () => {
    withCtx((ctx) => {
      const before = index(ctx.db)
      const row = createBlock(ctx, 'Checklist', null, TEMPLATE, 'a0').block.id
      expect(copiesOf(ctx.db, row)).toHaveLength(2)
      const after = index(ctx.db)
      expect(takeAwayMade(ctx, row)).toBe('taken')
      expect(index(ctx.db)).toEqual(before)
      bringBack(ctx, row)
      expect(index(ctx.db)).toEqual(after)
    }, withTemplate)
  })

  it('with a copy someone built on: to the trash as a Delete takes it, the edited copy naming it there', () => {
    withCtx((ctx) => {
      const pasted = paste(ctx)
      const row = present(pasted.rows[0]).blockId
      const edited = copyUnder(ctx.db, WEBSITE, row)
      const untouched = copyUnder(ctx.db, SHOP, row)
      createBlock(ctx, 'A row of mine', null, edited, 'z0')
      undoPasteRows(ctx, pasted.receipt)
      expect(trashed(ctx.db, row)).toBe(true)
      expect(trashed(ctx.db, untouched)).toBe(true)
      expect(trashed(ctx.db, edited)).toBe(false)
      expect(ctx.db.prepare('SELECT template_source_id FROM blocks WHERE id = ?').pluck().get(edited)).toBe(row)
      expect(dangling(ctx.db)).toEqual([])
    }, withTemplate)
  })

  it('with a copy in the trash: to the trash as a Delete takes it, so the trashed copy names a row there', () => {
    withCtx((ctx) => {
      const pasted = paste(ctx)
      const row = present(pasted.rows[0]).blockId
      trashBlock(ctx, copyUnder(ctx.db, SHOP, row))
      undoPasteRows(ctx, pasted.receipt)
      expect(trashed(ctx.db, row)).toBe(true)
      expect(dangling(ctx.db)).toEqual([])
    }, withTemplate)
  })
})
