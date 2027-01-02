// A row that leaves a shared node takes ids of its own (docs/plans/moved-out-row.md, step 3): the take-out in the
// move and the restore that make a row the person's own, and the take-back an undo runs.
//
// Every name and every row is invented: Ana shares "Trip plan", which holds "Book the ferry" with "The harbour map"
// under it, and "Pack the maps", with Bea, whose index this is. Bea's Notes are her own.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone, present, type MovedPlacement } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { markTakenOut, type SharedRoom } from '../db/shared-rows.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderFolder } from '../org-sync/sync.js'
import { takenOutIdOf } from '../sharing/kept-copy-id.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { getChildren } from './child-rows.js'
import type { Ctx } from './context.js'
import { settleCounts } from './kept-counts.js'
import { settleDayRows } from './day-rows.js'
import { settleGraph } from './graph-kept.js'
import { settlePins } from './place-pins.js'
import { createPlacement, movePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { createPropertyDefinition } from './property-definitions.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { fieldRowId, settleOwedFields } from './tag-fields.js'
import { OWNED } from './taken-rows.js'
import { settleMarks, withTakeBack, type MarkReading } from './taken-out.js'
import { applyOutlineEdit } from './outline-edit.js'
import { restoreBlock, restoreBlocks, trashBlock, trashBlocks } from './trash.js'
import { restoreFromTrash, unrestoreFromTrash } from './trash-relink.js'
import { theirsTrash } from './theirs-trash.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-12-30 Wed 09:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000c001'
const FERRY = '019b5a10-0000-7000-8000-00000000c002'
const MAP = '019b5a10-0000-7000-8000-00000000c003'
const PACK = '019b5a10-0000-7000-8000-00000000c004'
const NOTES = '019b5a10-0000-7000-8000-00000000c005'
/** A node of Bea's under Home, with a line of it under "Book the ferry". */
const GARDEN = '019b5a10-0000-7000-8000-00000000c006'
/** Another node shared with Bea, "Weekend", and its row "Read the ferry times". */
const WEEKEND = '019b5a10-0000-7000-8000-00000000c007'
const TIMES = '019b5a10-0000-7000-8000-00000000c008'

/** The room of Trip plan, and the stay of it Bea holds. */
const THEIRS: SharedRoom = {
  room: 'ab'.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2026-12-30T09:00:00.000Z',
  owner: 'cd'.repeat(32),
  theirs: true,
  stay: 2,
}
const idOf = (id: string, n = 0): string => takenOutIdOf(THEIRS.room, THEIRS.stay, id, n)

const h = (lvl: number, title: string, id: string): string =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  h(5, 'The harbour map', MAP) +
  h(4, 'Pack the maps', PACK) +
  h(3, 'Notes', NOTES) +
  h(3, 'Garden plan', GARDEN)

let dir: string
let db: Database
let ctx: Ctx

const placesOf = (id: string): string[] => db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(id) as string[]
const placeOf = (id: string, parent: string): string =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, parent) as string
const contentOf = (id: string): string | undefined => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const has = (id: string): boolean => db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
const trashed = (): string[] => db.prepare('SELECT block_id FROM trash ORDER BY 1').pluck().all() as string[]
const sharedOf = (node: string): string[] => db.prepare('SELECT block_id FROM shared_blocks WHERE node_id = ? ORDER BY 1').pluck().all(node) as string[]
const marks = (): unknown[] => db.prepare('SELECT node_id, block_id FROM shared_taken_out').raw().all()
const childrenOf = (id: string): string[] => getChildren(ctx, id).map(({ block }) => block.id)

/** Bea's move of "Book the ferry" out of Trip plan, to the end of `parent`, as a gesture makes it. */
const moveFerry = (parent = NOTES): MovedPlacement => movePlacement(ctx, placeOf(FERRY, TRIP), parent, positionAfterLast(db, parent))

/** The tables that keep a mark by the old id for good: the person's other computers read there what left (step 2). */
const MARKS = new Set(['shared_taken_out', 'shared_stays', 'shared_stays_ended'])

/** The index's tables, the virtual ones and the marks left out, whose rows hold any of `ids`, once the kept tables are brought up to their logs. */
function tablesNaming(ids: readonly string[]): string[] {
  settleCounts(db)
  settleDayRows(db)
  settleGraph(db)
  settlePins(db)
  settleOwedFields(db)
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE 'CREATE VIRTUAL%' ORDER BY name").pluck().all() as string[]
  return tables.filter((table) => {
    if (MARKS.has(table)) return false
    const rows = JSON.stringify(db.prepare(`SELECT * FROM "${table}"`).raw().all())
    return ids.some((id) => rows.includes(id))
  })
}

/**
 * The tables a person's rows live in, with the Trash, the links, the sharing rows and the marks: each one's rows,
 * sorted, without the times a write stamps (a Trash entry's, a mark's) and a mark's own id, which each take-out draws
 * anew.
 */
function baseRows(): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const table of [...OWNED.map(([t]) => t), 'trash', 'block_links', 'shared_nodes', 'shared_rooms', 'shared_blocks', 'shared_taken_out']) {
    const rows = db.prepare(`SELECT * FROM "${table}"`).all() as Array<Record<string, unknown>>
    const drawn = table === 'shared_taken_out' ? 'id' : null
    out[table] = rows
      .map(({ trashed_at: _at, taken_at: _taken, ...row }) => JSON.stringify(row, (key, value: unknown) => (key === drawn ? undefined : value)))
      .sort()
  }
  return out
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-taken-out-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('a row moved out of a shared node', () => {
  beforeEach(() => {
    moveHomeToShared(ctx, TRIP, THEIRS)
  })

  it('takes ids of its own with the row under it, and the old ids leave the index and stay out of the Trash', () => {
    const moved = moveFerry()
    expect(moved.takenOut?.root).toEqual([FERRY, idOf(FERRY)])
    expect(moved.blockId).toBe(idOf(FERRY))
    expect(moved.parentId).toBe(NOTES)
    expect(moved.id).toBe(present(moved.takenOut).place[1])
    expect(childrenOf(NOTES)).toEqual([idOf(FERRY)])
    expect(childrenOf(idOf(FERRY))).toEqual([idOf(MAP)])
    expect([contentOf(idOf(FERRY)), contentOf(idOf(MAP))]).toEqual(['Book the ferry', 'The harbour map'])
    expect(childrenOf(TRIP)).toEqual([PACK])
    expect([has(FERRY), has(MAP)]).toEqual([false, false])
    expect(tablesNaming([FERRY, MAP])).toEqual([])
    expect(trashed()).toEqual([])
    // The copy is Bea's own: no shared node holds it, and the move is marked for her other computers.
    expect(sharedOf(TRIP)).toEqual([TRIP, PACK].sort())
    expect(marks()).toEqual([[TRIP, FERRY]])
    expect(moved.takenOut?.blocks).toEqual([
      [FERRY, idOf(FERRY)],
      [MAP, idOf(MAP)],
    ])
    updateBlock(ctx, idOf(FERRY), 'Book the early ferry', null)
    expect(contentOf(idOf(FERRY))).toBe('Book the early ferry')
  })

  it('saves files that a full load of them gives again', () => {
    moveFerry()
    const { files } = renderFolder(db)
    expect([...files.values()].filter((text) => text.includes(FERRY) || text.includes(MAP))).toEqual([])
    const again = mkdtempSync(join(tmpdir(), 'aleph-taken-out-load-'))
    const loaded = openDatabase(again)
    try {
      loadWorkspace(loaded, joinFolder(files).text, { zone: ZONE })
      expect(renderFolder(loaded).files).toEqual(files)
    } finally {
      loaded.close()
      rmSync(again, { recursive: true, force: true })
    }
  })

  it('keeps every id when it moves inside the node', () => {
    const moved = movePlacement(ctx, placeOf(PACK, TRIP), FERRY, positionAfterLast(db, FERRY))
    expect(moved.takenOut).toBeUndefined()
    expect(childrenOf(FERRY)).toEqual([MAP, PACK])
    expect(marks()).toEqual([])
  })

  it('gives new ids to a row she sent to the Trash from under it, and keeps the id of a line of her own node under it', () => {
    const sun = createBlock(ctx, 'Bring sunscreen', null, FERRY, positionAfterLast(db, FERRY)).block.id
    trashBlock(ctx, sun)
    moveFerry()
    expect(has(sun)).toBe(false)
    expect(trashed()).toEqual([idOf(sun)])
    expect(placesOf(idOf(sun))).toEqual([idOf(FERRY)])
    restoreBlock(ctx, idOf(sun))
    expect(childrenOf(idOf(FERRY))).toEqual([idOf(MAP), idOf(sun)])
  })

  it('takes ids of its own into another shared node too, and stands there', () => {
    shareWeekend(null)
    const moved = movePlacement(ctx, placeOf(FERRY, TRIP), TIMES, positionAfterLast(db, TIMES))
    expect(moved.blockId).toBe(idOf(FERRY))
    expect(childrenOf(TIMES)).toEqual([idOf(FERRY)])
    expect(sharedOf(WEEKEND)).toEqual(expect.arrayContaining([idOf(FERRY), idOf(MAP)]))
    expect(sharedOf(WEEKEND)).not.toContain(FERRY)
    // Only Weekend's own row still names the old id, for everyone in it.
    expect(has(FERRY)).toBe(false)
    expect(tablesNaming([MAP])).toEqual([])
  })

  it('is taken back out of another shared node by an undo, under its old ids, with no second take-out', () => {
    shareWeekend(null)
    const at = db.prepare('SELECT position FROM placements WHERE block_id = ?').pluck().get(FERRY) as string
    const t = present(movePlacement(ctx, placeOf(FERRY, TRIP), TIMES, positionAfterLast(db, TIMES)).takenOut)
    const back = movePlacement(ctx, t.place[1], TRIP, at, false, false, undefined, t)
    expect(back.blockId).toBe(FERRY)
    expect(back.takenOut).toBeUndefined()
    expect(childrenOf(TRIP)).toEqual([FERRY, PACK])
    expect(childrenOf(FERRY)).toEqual([MAP])
    expect(childrenOf(TIMES)).toEqual([])
    expect(sharedOf(WEEKEND)).not.toContain(FERRY)
    expect(marks()).toEqual([])
  })

  it('makes the same ids from the same start, and other ids once the row came back into the node another way', () => {
    const made = (): Record<string, string[]> => {
      let rows: Record<string, string[]> = {}
      try {
        db.transaction(() => {
          moveFerry()
          rows = baseRows()
          throw new Error('rolled back')
        })()
      } catch {
        // why: the start stays as it was for the next run.
      }
      return rows
    }
    const first = made()
    expect(first['blocks']?.some((row) => row.includes(idOf(FERRY)))).toBe(true)
    expect(made()).toEqual(first)
    moveFerry()
    // Ana restored the row, and it reached Bea's index in Trip plan again, as the node's document brings it.
    comesBack()
    const again = moveFerry(GARDEN)
    expect(again.blockId).toBe(idOf(FERRY, 1))
    expect(childrenOf(NOTES)).toEqual([idOf(FERRY)])
    expect(childrenOf(GARDEN)).toEqual([idOf(FERRY, 1)])
  })

  it('is taken back by an undo: every table as it was, with the text typed in the copy and the row added under it since', () => {
    const before = baseRows()
    const at = db.prepare('SELECT position FROM placements WHERE block_id = ?').pluck().get(FERRY) as string
    const t = present(moveFerry().takenOut)
    updateBlock(ctx, idOf(FERRY), 'Book the early ferry', null)
    const added = createBlock(ctx, 'Check the timetable', null, idOf(FERRY), positionAfterLast(db, idOf(FERRY))).block.id
    const back = movePlacement(ctx, t.place[1], TRIP, at, false, false, undefined, t)
    expect(back.blockId).toBe(FERRY)
    expect(back.id).toBe(t.place[0])
    expect(contentOf(FERRY)).toBe('Book the early ferry')
    expect(childrenOf(FERRY)).toEqual([MAP, added])
    expect(sharedOf(TRIP)).toEqual([TRIP, FERRY, MAP, PACK, added].sort())
    expect(tablesNaming([idOf(FERRY), idOf(MAP)])).toEqual([])
    // Each table as it was, but the rows the test typed: the ferry's text, and the row added with its place.
    const typed = [added]
    const after = baseRows()
    for (const [table, rows] of Object.entries(before)) {
      const kept = (list: readonly string[]): string[] => list.filter((row) => !typed.some((part) => row.includes(part)) && !row.startsWith(`{"id":"${FERRY}"`))
      expect([table, kept(present(after[table]))]).toEqual([table, kept(rows)])
    }
    // And a redo takes it out again under the same new ids.
    expect(moveFerry().blockId).toBe(idOf(FERRY))
  })

  it('refuses the undo, and writes nothing, when the row came back into the node meanwhile', () => {
    const t = present(moveFerry().takenOut)
    comesBack()
    const before = baseRows()
    expect(() => movePlacement(ctx, t.place[1], TRIP, 'a0', false, false, undefined, t)).toThrow('The row is back in its shared node another way.')
    expect(baseRows()).toEqual(before)
  })

  it('takes nothing out with the guard lifted, as a take of another member’s change writes', () => {
    db.transaction(() => {
      asSharing(db, () => moveFerry())
    })()
    expect(childrenOf(NOTES)).toEqual([FERRY])
    expect(marks()).toEqual([])
  })
})

describe('a row restored from the Trash', () => {
  beforeEach(() => {
    moveHomeToShared(ctx, TRIP, THEIRS)
  })

  it('keeps its id when its place in the node stands', () => {
    trashBlock(ctx, MAP)
    expect(restoreBlock(ctx, MAP).takenOut).toBeUndefined()
    expect(childrenOf(FERRY)).toEqual([MAP])
  })

  it('keeps its id when its parent in the node is in the Trash: it goes back to that parent there, and returns to the node with it', () => {
    trashBlock(ctx, MAP)
    trashBlock(ctx, FERRY)
    expect(restoreBlock(ctx, MAP).takenOut).toBeUndefined()
    expect(trashed()).toEqual([FERRY, MAP].sort())
    restoreBlock(ctx, FERRY)
    expect(childrenOf(FERRY)).toEqual([MAP])
    expect(sharedOf(TRIP)).toContain(MAP)
  })

  it('lands in the Library under ids of its own when the restore brings it back outside the node, and its parent comes back without it', () => {
    pinnedInTrash()
    const restored = restoreBlock(ctx, MAP)
    expect(restored.takenOut?.root).toEqual([MAP, idOf(MAP)])
    expect(placesOf(idOf(MAP))).toEqual([FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID].sort())
    expect(has(MAP)).toBe(false)
    expect(trashed()).toEqual([FERRY])
    expect(tablesNaming([MAP])).toEqual([])
    // A restore is no move: the other computers hear of the new row, and nothing of a mark.
    expect(marks()).toEqual([])
    restoreBlock(ctx, FERRY)
    expect(childrenOf(FERRY)).toEqual([])
    expect(childrenOf(TRIP)).toEqual([FERRY, PACK])
  })

  it('answers the take-out from the Trash’s Restore, and its undo leaves every table as a restore and its undo leave them, but the Library’s entry', () => {
    pinnedInTrash()
    // The same restore and its undo with the guard lifted, which take nothing out, rolled back.
    let plain: Record<string, string[]> = {}
    try {
      db.transaction(() => {
        asSharing(db, () => {
          restoreFromTrash(ctx, MAP)
          trashBlock(ctx, MAP)
        })
        plain = baseRows()
        throw new Error('rolled back')
      })()
    } catch {
      // why: the start stays as it was for the restore below.
    }
    const t = present(restoreFromTrash(ctx, MAP).takenOut)
    expect(t.root).toEqual([MAP, idOf(MAP)])
    expect(t.dropped?.map(({ parentId }) => parentId)).toEqual([FERRY])
    expect(t.places.find(([old]) => old === t.filed)?.[1]).toBe(placeOf(idOf(MAP), LIBRARY_BLOCK_ID))
    withTakeBack(ctx, t, idOf(MAP), (id) => {
      trashBlock(ctx, id)
    })
    // The plain pair keeps the entry its restore filed in the Library, as an undo keeps the filing of a row of the
    // person's own. A row of the node with that place would be the person's own in the Trash, and a redo would take
    // nothing out, so the take-back takes it away (backlog #2446): the two differ by that one place.
    const inLibrary = (row: string): boolean => {
      const place = JSON.parse(row) as Record<string, unknown>
      return place['block_id'] === MAP && place['parent_id'] === LIBRARY_BLOCK_ID
    }
    expect((plain['placements'] ?? []).filter(inLibrary)).toHaveLength(1)
    expect(baseRows()).toEqual({ ...plain, placements: (plain['placements'] ?? []).filter((row) => !inLibrary(row)) })
  })

  // docs/plans/moved-out-row.md, section 6.6 and cases 7, 11 and 21: an undo brings back the state before the step,
  // and a redo takes the row out again under the same new ids (backlog #2446).
  it('goes back to the Trash as the node’s entry on the Restore’s undo, as before it, and the redo takes it out under the same new ids, twice', () => {
    pinnedInTrash()
    const before = baseRows()
    expect(theirsTrash(db, [TRIP]).get(MAP)).toBe(TRIP)
    for (let round = 0; round < 2; round++) {
      const t = present(restoreFromTrash(ctx, MAP).takenOut)
      expect(t.blocks).toEqual([[MAP, idOf(MAP)]])
      expect(placesOf(idOf(MAP))).toEqual([FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID].sort())
      expect(has(MAP)).toBe(false)
      withTakeBack(ctx, t, idOf(MAP), (id) => {
        unrestoreFromTrash(ctx, { blockId: id, relinked: null, from: null })
      })
      expect(baseRows()).toEqual(before)
      expect(theirsTrash(db, [TRIP]).get(MAP)).toBe(TRIP)
      expect(has(idOf(MAP))).toBe(false)
    }
  })

  it('answers the take-out from a run’s restore, and the run’s trash with it takes the row back to the Trash as the node’s entry, so both repeat under the same ids', () => {
    pinnedInTrash()
    trashBlock(ctx, PACK)
    const before = baseRows()
    for (let round = 0; round < 2; round++) {
      const taken = restoreBlocks(ctx, [MAP, PACK])
      expect(taken.map((t) => t.root)).toEqual([[MAP, idOf(MAP)]])
      expect(placesOf(idOf(MAP))).toContain(LIBRARY_BLOCK_ID)
      expect(childrenOf(TRIP)).toEqual([PACK])
      trashBlocks(ctx, [MAP, PACK], taken)
      expect(has(idOf(MAP))).toBe(false)
      expect(trashed()).toEqual([FERRY, MAP, PACK].sort())
      expect(baseRows()).toEqual(before)
      expect(theirsTrash(db, [TRIP]).get(MAP)).toBe(TRIP)
    }
  })

  it('answers the take-out from a delete’s undo made at the key, which accepts the row under its new id', () => {
    const place = placeOf(MAP, FERRY)
    const position = db.prepare('SELECT position FROM placements WHERE id = ?').pluck().get(place) as string
    pinnedInTrash()
    const answer = applyOutlineEdit(ctx, { ops: [{ kind: 'restore', blockId: MAP, placementId: place, parentId: FERRY, position }], asRecorded: true })
    expect(answer.receipts.map((r) => (r !== null && 'root' in r ? r.root : r))).toEqual([[MAP, idOf(MAP)]])
    expect(placesOf(idOf(MAP))).toContain(LIBRARY_BLOCK_ID)
    expect(has(MAP)).toBe(false)
  })

  it('keeps its id with the guard lifted', () => {
    pinnedInTrash()
    db.transaction(() => {
      asSharing(db, () => restoreBlock(ctx, MAP))
    })()
    expect(placesOf(MAP)).toContain(FAVORITES_BLOCK_ID)
  })
})

/**
 * "The harbour map" and "Book the ferry" above it sent to the Trash, with a pin the index still holds of the map: a
 * place outside the Trash, which brings the map back live at its restore, and outside the node. The guard keeps a row
 * of a shared node from any second place, so the pin is set here by hand: it is the one state in which a restore
 * brings a row of a node back outside it.
 */
function pinnedInTrash(): void {
  trashBlock(ctx, MAP)
  trashBlock(ctx, FERRY)
  db.prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES ('pin-of-the-map', ?, ?, 'a0', 9e12, 0)").run(
    MAP,
    FAVORITES_BLOCK_ID,
  )
}

/** Ana's restore of "Book the ferry" into Trip plan, as the node's document brings it into Bea's index. */
function comesBack(): void {
  db.transaction(() => {
    asSharing(db, () => createBlock(ctx, 'Book the ferry', null, TRIP, 'a0', { id: FERRY }))
  })()
}

/** Weekend, a node someone else shared with Bea, whose row links to the ferry and, with `field`, holds it in that field. */
function shareWeekend(field: string | null): void {
  createBlock(ctx, 'Weekend', null, HOME_BLOCK_ID, positionAfterLast(db, HOME_BLOCK_ID), { id: WEEKEND })
  createBlock(ctx, `Read the ferry times for [[id:${FERRY}][Book the ferry]]`, null, WEEKEND, 'a0', { id: TIMES })
  if (field !== null) addPropertyValue(ctx, { id: fieldRowId(TIMES, field), blockId: TIMES, propertyId: field }, 'Book the ferry', FERRY)
  moveHomeToShared(ctx, WEEKEND, { ...THEIRS, room: 'ef'.repeat(32) })
}

/** A trail of Bea's under Notes, from Notes to `target`. */
function trailTo(target: string): string {
  const trail = createBlock(ctx, 'Notes to the ferry', null, NOTES, 'a8').block.id
  db.prepare("INSERT INTO block_trails (block_id, from_id, from_label, to_id, to_label, updated_at) VALUES (?, ?, 'Notes', ?, 'Book the ferry', 0)").run(
    trail,
    NOTES,
    target,
  )
  return trail
}

/** A search row of Bea's under Notes whose query names `target`. */
function searchNaming(target: string): string {
  const search = createBlock(ctx, 'Ferry links', null, NOTES, 'a9').block.id
  db.prepare('INSERT INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, 0)').run(
    search,
    JSON.stringify({ kind: 'relation', relation: 'links-to', target }),
  )
  return search
}

describe('what names a row moved out', () => {
  it('points her link, her search, her trail and a row made at it at the new id, and leaves the rows of shared nodes as they were', () => {
    moveHomeToShared(ctx, TRIP, THEIRS)
    updateBlock(ctx, NOTES, `Notes on [[id:${FERRY}][Book the ferry]]`, null)
    const search = searchNaming(FERRY)
    const trail = trailTo(FERRY)
    db.prepare('UPDATE blocks SET made_at = ? WHERE id = ?').run(FERRY, GARDEN)
    shareWeekend(null)
    updateBlock(ctx, PACK, `Pack the maps before [[id:${FERRY}][Book the ferry]]`, null)
    moveFerry()
    expect(contentOf(NOTES)).toBe(`Notes on [[id:${idOf(FERRY)}][Book the ferry]]`)
    expect(JSON.parse(db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(search) as string)).toMatchObject({
      target: idOf(FERRY),
    })
    expect(db.prepare('SELECT to_id FROM block_trails WHERE block_id = ?').pluck().get(trail)).toBe(idOf(FERRY))
    expect(db.prepare('SELECT made_at FROM blocks WHERE id = ?').pluck().get(GARDEN)).toBe(idOf(FERRY))
    // Trip plan's row and Weekend's row say what they said, for everyone in them (backlog #2397).
    expect(contentOf(PACK)).toBe(`Pack the maps before [[id:${FERRY}][Book the ferry]]`)
    expect(contentOf(TIMES)).toBe(`Read the ferry times for [[id:${FERRY}][Book the ferry]]`)
  })

  // A field that holds a node gives it a place, which files it in the Library, and the guard moves no row of a shared
  // node with a second place out, even once the fields' rows are in the Trash. The Library's entry is taken away by
  // hand here, so the case holds what the take-out does should a row named by a field ever reach it.
  it('points the field of her row in the Trash that holds it at the new id, and a field of another shared node’s row keeps naming the old one', () => {
    moveHomeToShared(ctx, TRIP, THEIRS)
    const next = createPropertyDefinition(ctx, 'Next', 'text', false).id
    const errands = createBlock(ctx, 'Errands', null, NOTES, 'a0').block.id
    addPropertyValue(ctx, { id: fieldRowId(errands, next), blockId: errands, propertyId: next }, 'Book the ferry', FERRY)
    shareWeekend(next)
    trashBlock(ctx, errands)
    trashBlock(ctx, TIMES)
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(FERRY, LIBRARY_BLOCK_ID)
    expect(placesOf(FERRY)).toEqual([TRIP])
    moveFerry()
    const held = (row: string): string =>
      db.prepare('SELECT ref_block_id FROM block_property_values WHERE property_id = ?').pluck().get(fieldRowId(row, next)) as string
    expect(held(errands)).toBe(idOf(FERRY))
    // Weekend's field holds the line that names the old row, in a block of its own, and comes back with the row.
    expect(contentOf(held(TIMES))).toBe(`[[id:${FERRY}]]`)
    restoreBlock(ctx, TIMES)
    expect(sharedOf(WEEKEND)).toEqual(expect.arrayContaining([TIMES, held(TIMES)]))
    expect(contentOf(held(TIMES))).toBe(`[[id:${FERRY}]]`)
  })
})

describe('a line of a node of hers under the row', () => {
  it('keeps its id, and stands under the new row', () => {
    createPlacement(ctx, GARDEN, FERRY, positionAfterLast(db, FERRY))
    moveHomeToShared(ctx, TRIP, THEIRS)
    moveFerry()
    expect(has(GARDEN)).toBe(true)
    expect(placesOf(GARDEN)).toContain(idOf(FERRY))
    expect(placesOf(GARDEN)).not.toContain(FERRY)
  })
})

/** A Trip plan whose first row holds `count - 1` rows: groups of a row and nine rows under it, each group's first row linking to the group before. */
function bigSource(count: number): string {
  const rowId = (i: number): string => `019b5a10-0000-7000-8000-${String(i).padStart(12, '0')}`
  let text = h(1, 'Root', ROOT_BLOCK_ID) + h(2, 'Home', HOME_BLOCK_ID) + h(3, 'Trip plan', TRIP) + h(4, 'Book the ferry', FERRY)
  for (let i = 1; i < count; i++) {
    const head = i % 10 === 1
    const title = head && i > 10 ? `Stop ${String(i)}, after [[id:${rowId(i - 10)}][Stop ${String(i - 10)}]]` : `Stop ${String(i)}`
    text += h(head ? 5 : 6, title, rowId(i))
  }
  return text + h(3, 'Notes', NOTES)
}

/** The move out of a row that holds `count` rows with its own, timed: the whole write, in one transaction. */
function measure(count: number): { total: number; made: number } {
  const big = mkdtempSync(join(tmpdir(), 'aleph-taken-out-big-'))
  const bdb = openDatabase(big)
  try {
    const bctx: Ctx = { db: bdb, requestOrgSync: () => {} }
    loadWorkspace(bdb, joinFolder(splitText(bigSource(count), ZONE)).text, { zone: ZONE })
    moveHomeToShared(bctx, TRIP, THEIRS)
    const place = bdb.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(FERRY, TRIP) as string
    const began = performance.now()
    const moved = movePlacement(bctx, place, NOTES, positionAfterLast(bdb, NOTES))
    const total = performance.now() - began
    return { total: Math.round(total), made: present(moved.takenOut).blocks.length }
  } finally {
    bdb.close()
    rmSync(big, { recursive: true, force: true })
  }
}

// The plan's limit (docs/plans/moved-out-row.md, step 3): 250 ms for 500 rows. The numbers are logged, not held,
// since a busy machine's would fail the run for nothing of the code's; `ALEPH_TAKE_OUT_MEASURE` names a file they are
// added to, as the guard keeps no log of a run that passes.
const MEASURE = process.env['ALEPH_TAKE_OUT_MEASURE']
describe('a row of many rows moved out', () => {
  it('is taken out whole, at 500 and at 5,000 rows', { timeout: 300_000 }, () => {
    for (const count of [500, 5000]) {
      const measured = measure(count)
      const line = `take-out of ${String(count)} rows: ${String(measured.total)} ms`
      console.log(line)
      if (MEASURE !== undefined) appendFileSync(MEASURE, `${line}\n`)
      expect(measured.made).toBe(count)
    }
  })
})

// A mark records where in the node's document its row left (docs/plans/taken-out-marks.md, decisions 3 to 5 and 9): a
// mark with no point takes the document's point once the document holds no record of its row, and a stamped mark
// goes once the document includes its point and holds the row again. The reading here is a fake: the rows it holds,
// the point it reads, and the points it includes.
describe('a mark’s point', () => {
  const POINT = '[{"peer":"7","counter":3}]'
  const EARLIER = '[{"peer":"7","counter":1}]'
  const LATER = '[{"peer":"7","counter":9}]'
  const reading = (held: readonly string[], included: readonly string[] = [POINT, EARLIER]): MarkReading => ({
    has: (id) => held.includes(id),
    point: () => POINT,
    includes: (point) => included.includes(point),
  })
  const points = (): unknown[] => db.prepare('SELECT node_id, block_id, point FROM shared_taken_out ORDER BY node_id, block_id, point').raw().all()
  const stamped = (node: string, block: string, point: string): void => {
    markTakenOut(db, node, block, 1)
    db.prepare('UPDATE shared_taken_out SET point = ? WHERE node_id = ? AND block_id = ? AND point IS NULL').run(point, node, block)
  }

  it('stamps a mark with no point whose row the document holds no record of, and leaves one whose row it holds', () => {
    markTakenOut(db, TRIP, FERRY, 1)
    markTakenOut(db, TRIP, PACK, 1)
    expect(settleMarks(db, TRIP, reading([PACK]), [])).toBe(true)
    expect(points()).toEqual([
      [TRIP, FERRY, POINT],
      [TRIP, PACK, null],
    ])
  })

  it('leaves a mark of another node as it is', () => {
    markTakenOut(db, WEEKEND, TIMES, 1)
    expect(settleMarks(db, TRIP, reading([]), null)).toBe(false)
    expect(points()).toEqual([[WEEKEND, TIMES, null]])
  })

  it('drops a stamped mark whose point the document includes and whose row it holds again, and keeps the others', () => {
    stamped(TRIP, FERRY, EARLIER)
    stamped(TRIP, PACK, LATER)
    stamped(TRIP, MAP, EARLIER)
    expect(settleMarks(db, TRIP, reading([FERRY, PACK]), null)).toBe(true)
    // PACK's point isn't included (that copy hasn't seen the drop), and MAP's row isn't held: both stay.
    expect(points()).toEqual([
      [TRIP, MAP, EARLIER],
      [TRIP, PACK, LATER],
    ])
  })

  it('leaves a stamped mark of a row outside the rows it is given', () => {
    stamped(TRIP, FERRY, EARLIER)
    stamped(TRIP, PACK, EARLIER)
    expect(settleMarks(db, TRIP, reading([FERRY, PACK]), [PACK])).toBe(true)
    expect(points()).toEqual([[TRIP, FERRY, EARLIER]])
  })

  it('answers false when nothing changed', () => {
    stamped(TRIP, FERRY, EARLIER)
    markTakenOut(db, TRIP, PACK, 1)
    expect(settleMarks(db, TRIP, reading([PACK]), null)).toBe(false)
    expect(settleMarks(db, TRIP, reading([]), [])).toBe(true)
    expect(settleMarks(db, TRIP, reading([]), null)).toBe(false)
  })

  it('opens no transaction, and answers false, when the node has no marks', () => {
    markTakenOut(db, WEEKEND, TIMES, 1)
    const transaction = vi.spyOn(db, 'transaction')
    try {
      expect(settleMarks(db, TRIP, reading([]), null)).toBe(false)
      expect(settleMarks(db, TRIP, reading([]), [FERRY])).toBe(false)
      expect(transaction).not.toHaveBeenCalled()
    } finally {
      transaction.mockRestore()
    }
  })
})
