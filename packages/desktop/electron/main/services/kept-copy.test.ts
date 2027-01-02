// The copy a member keeps of a node someone else shared, once it ends for them (docs/plans/kept-copy.md, step 2): the
// node's rows made again under ids of their own, the person's notes pointed at them, and the shared node gone whole.
//
// Every name and every row is invented: Ana shares "Trip plan", which holds "Book the ferry", with Bea, whose index
// this is.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID, joinFolder, readUnlinked, readValueFrom, sharedFile, splitText, unlinkedColumn, valueFromColumn } from '@aleph/org'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { type SharedRoom } from '../db/shared-rows.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderFolder } from '../org-sync/sync.js'
import { copyIdOf } from '../sharing/kept-copy-id.js'
import { updateBlock, createBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { getChildren } from './child-rows.js'
import type { Ctx } from './context.js'
import { pinBlock } from './favorites.js'
import { dropSharedNode, keepCopySteps, keptByIndex } from './kept-copy.js'
import { createPropertyDefinition } from './property-definitions.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { OWNED, readTaken, insertTaken, type Row } from './taken-rows.js'
import { fieldRowId, settleOwedFields } from './tag-fields.js'
import { settleCounts } from './kept-counts.js'
import { settleDayRows } from './day-rows.js'
import { settleGraph } from './graph-kept.js'
import { settlePins } from './place-pins.js'
import { restoreBlock, trashBlock } from './trash.js'
import { runSteps } from './write-line.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-12-30 Wed 09:00]'
const HOLIDAYS = '019b5a10-0000-7000-8000-00000000b010'
const TRIP = '019b5a10-0000-7000-8000-00000000b001'
const FERRY = '019b5a10-0000-7000-8000-00000000b002'
const MAP = '019b5a10-0000-7000-8000-00000000b003'
const BAGS = '019b5a10-0000-7000-8000-00000000b004'
const NOTES = '019b5a10-0000-7000-8000-00000000b005'

/** The room of the node Ana shared with Bea, and the grant that began Bea's stay in it. */
const THEIRS: SharedRoom = {
  room: 'ab'.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2026-12-30T09:00:00.000Z',
  owner: 'cd'.repeat(32),
  theirs: true,
  stay: 1,
}
const STAY = 3
const idOf = (id: string): string => copyIdOf(THEIRS.room, STAY, id)

const h = (lvl: number, title: string, id: string): string =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

/**
 * Bea's Holidays holding Trip plan, whose rows are a row with a row under it and a row that links to it, and her Notes
 * beside. No row of the node carries a tag: a tagged row is filed in the Library, so its heading is written there and
 * it is no block of a shared node, and the guard refuses a tag on one.
 */
const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Holidays', HOLIDAYS) +
  h(4, 'Trip plan', TRIP) +
  h(5, 'Book the ferry', FERRY) +
  h(6, 'The harbour map', MAP) +
  h(5, `Pack the bags before [[id:${FERRY}][Book the ferry]]`, BAGS) +
  h(3, 'Notes', NOTES)

let dir: string
let db: Database
let ctx: Ctx
/** The field Ana gave "Book the ferry" before she shared the node. */
let price: string

const placesOf = (id: string): string[] => db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(id) as string[]
const sharedOf = (node: string): string[] => db.prepare('SELECT block_id FROM shared_blocks WHERE node_id = ? ORDER BY 1').pluck().all(node) as string[]
const contentOf = (id: string): string | undefined => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const keep = (rows = true, ids: (id: string) => string = idOf): void => {
  db.transaction(() => {
    asSharing(db, () => {
      runSteps(keepCopySteps(ctx, TRIP, ids, rows))
    })
  })()
}

/**
 * The tables that keep a stay of a node by its id after the node is gone: the person's other computers read there that
 * the stay was held and that it ended (docs/plans/accepted-stay.md, 6.2), and a mark stays for good.
 */
const STAYS = new Set(['shared_stays', 'shared_stays_ended'])

/**
 * The index's tables, the virtual ones and the stays left out, whose rows hold any of `ids`, once the kept counts,
 * days, graph, pins and fields are brought up to their logs, as every read brings them first.
 */
function tablesNaming(ids: readonly string[]): string[] {
  settleCounts(db)
  settleDayRows(db)
  settleGraph(db)
  settlePins(db)
  settleOwedFields(db)
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE 'CREATE VIRTUAL%' ORDER BY name").pluck().all() as string[]
  return tables.filter((table) => {
    if (STAYS.has(table)) return false
    const rows = JSON.stringify(db.prepare(`SELECT * FROM "${table}"`).raw().all())
    return ids.some((id) => rows.includes(id))
  })
}

/**
 * The tables a person's rows live in, with the Trash, the links and the sharing rows: each one's rows, those that
 * name none of `ids` alone when given.
 */
function baseRows(ids: readonly string[] = []): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {}
  for (const table of [...OWNED.map(([t]) => t), 'trash', 'block_links', 'shared_nodes', 'shared_rooms', 'shared_blocks', 'private_places']) {
    const rows = db.prepare(`SELECT * FROM "${table}"`).raw().all() as unknown[][]
    out[table] = rows
      .filter((row) => !ids.some((id) => JSON.stringify(row).includes(id)))
      .map((row) => JSON.stringify(row))
      .sort()
  }
  return out
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-kept-copy-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  price = createPropertyDefinition(ctx, 'Price', 'text', false).id
  addPropertyValue(ctx, { id: fieldRowId(FERRY, price), blockId: FERRY, propertyId: price }, '30 euros', null)
  moveHomeToShared(ctx, TRIP, THEIRS)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('keptByIndex', () => {
  it('keeps a placed node, and nothing of a node only opened', () => {
    expect(keptByIndex(db, TRIP)).toBe(true)
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOLIDAYS)
    expect(keptByIndex(db, TRIP)).toBe(false)
  })

  it('keeps a node only pinned, or one a row, a field or a search of the person’s names', () => {
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOLIDAYS)
    const unplaced = db.transaction((make: () => void) => {
      make()
      const kept = keptByIndex(db, TRIP)
      throw Object.assign(new Error('rolled back'), { kept })
    })
    const asked = (make: () => void): boolean => {
      try {
        unplaced(make)
      } catch (error) {
        return (error as { kept: boolean }).kept
      }
      return false
    }
    expect(asked(() => pinBlock(ctx, TRIP))).toBe(true)
    expect(asked(() => updateBlock(ctx, NOTES, `Notes on [[id:${MAP}][The harbour map]]`, null))).toBe(true)
    expect(asked(() => addPropertyValue(ctx, { id: fieldRowId(NOTES, price), blockId: NOTES, propertyId: price }, 'Book the ferry', FERRY))).toBe(true)
    expect(asked(() => searchNaming(FERRY))).toBe(true)
    expect(asked(() => trailTo(FERRY))).toBe(true)
    // A row in the Trash keeps nothing: the ending takes it with the node (#2287).
    expect(
      asked(() => {
        trashBlock(ctx, MAP)
      }),
    ).toBe(false)
    // Nor does what such a row says of the node's other rows: it is the node's, and no note of hers.
    expect(
      asked(() => {
        asSharing(db, () => updateBlock(ctx, MAP, `For [[id:${BAGS}][Pack the bags]]`, null))
        trashBlock(ctx, MAP)
      }),
    ).toBe(false)
    // A note of hers that links to it does.
    expect(
      asked(() => {
        updateBlock(ctx, NOTES, `Notes on [[id:${MAP}][The harbour map]]`, null)
        trashBlock(ctx, MAP)
      }),
    ).toBe(true)
    // The node's own links to its rows keep nothing.
    expect(asked(() => undefined)).toBe(false)
  })
})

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

describe('keepCopySteps', () => {
  it('makes a placed node the person’s own where it was placed, every row in order with its text and fields, and no row names an old id', () => {
    const old = sharedOf(TRIP)
    expect(old.length).toBe(5)
    const valueOf = (row: string): string =>
      db.prepare('SELECT ref_block_id FROM block_property_values WHERE property_id = ?').pluck().get(fieldRowId(row, price)) as string
    const oldValue = valueOf(FERRY)
    keep()
    expect(placesOf(idOf(TRIP))).toEqual([HOLIDAYS])
    expect(getChildren(ctx, idOf(TRIP)).map(({ block }) => [block.id, block.content])).toEqual([
      [idOf(FERRY), 'Book the ferry'],
      [idOf(BAGS), `Pack the bags before [[id:${idOf(FERRY)}][Book the ferry]]`],
    ])
    expect(getChildren(ctx, idOf(FERRY)).map(({ block }) => block.id)).toEqual([idOf(MAP)])
    // A defined field's row takes the id its row's copy reads it under, as a load and the workspace's document give it.
    const field = db.prepare('SELECT id, value FROM block_properties WHERE block_id = ? AND property_id = ?').get(idOf(FERRY), price)
    expect(field).toEqual({ id: fieldRowId(idOf(FERRY), price), value: '30 euros' })
    // The value's own block, a block of the node, is the copy's too.
    expect(valueOf(idOf(FERRY))).toBe(idOf(oldValue))
    expect(contentOf(idOf(oldValue))).toBe('30 euros')
    expect(tablesNaming(old)).toEqual([])
    expect(db.prepare('SELECT COUNT(*) FROM shared_blocks').pluck().get()).toBe(0)
    // The copy is the person's own: the guard lets them type in it at once.
    updateBlock(ctx, idOf(FERRY), 'Book the early ferry', null)
    expect(contentOf(idOf(FERRY))).toBe('Book the early ferry')
  })

  it('points a link from her own row, a field that names a row and a search whose query names it at the copy’s row', () => {
    updateBlock(ctx, NOTES, `Notes on [[id:${FERRY}][Book the ferry]]`, null)
    const next = createPropertyDefinition(ctx, 'Next', 'text', false).id
    addPropertyValue(ctx, { id: fieldRowId(NOTES, next), blockId: NOTES, propertyId: next }, 'Book the ferry', FERRY)
    const search = searchNaming(FERRY)
    keep()
    expect(contentOf(NOTES)).toBe(`Notes on [[id:${idOf(FERRY)}][Book the ferry]]`)
    expect(db.prepare('SELECT ref_block_id FROM block_property_values WHERE property_id = ?').pluck().get(fieldRowId(NOTES, next))).toBe(idOf(FERRY))
    expect(JSON.parse(db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(search) as string)).toMatchObject({
      target: idOf(FERRY),
    })
    // A query's links are every string it holds; the one that names a row names the copy's.
    const targets = db.prepare('SELECT DISTINCT target FROM block_links WHERE source_id IN (?, ?) ORDER BY 1').pluck().all(NOTES, search)
    expect(targets).toContain(idOf(FERRY))
    expect(targets).not.toContain(FERRY)
  })

  it('keeps the pin of a node pinned and never placed, and files the copy in the Library', () => {
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOLIDAYS)
    pinBlock(ctx, TRIP)
    keep()
    expect(placesOf(idOf(TRIP))).toEqual([FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID].sort())
    expect(placesOf(TRIP)).toEqual([])
  })

  it('brings a row she sent to the Trash from the node back under the copy’s row, its entry’s details naming the copy’s rows', () => {
    trashBlock(ctx, MAP)
    // What the entry keeps of what its going changed: a mention it made plain text, and the field its node left.
    const unlinked = unlinkedColumn({ mentions: [{ blockId: BAGS, before: `Pack the bags before [[id:${FERRY}][Book the ferry]]` }], values: [] })
    const valueFrom = valueFromColumn({ holderId: FERRY, fieldId: price, key: null })
    db.prepare('UPDATE trash SET unlinked = ?, value_from = ? WHERE block_id = ?').run(unlinked, valueFrom, MAP)
    keep()
    const details = db.prepare('SELECT unlinked, value_from FROM trash WHERE block_id = ?').get(idOf(MAP)) as { unlinked: string; value_from: string }
    expect(readUnlinked(details.unlinked)).toEqual({
      mentions: [{ blockId: idOf(BAGS), before: `Pack the bags before [[id:${idOf(FERRY)}][Book the ferry]]` }],
      values: [],
    })
    expect(readValueFrom(details.value_from)).toEqual({ holderId: idOf(FERRY), fieldId: price, key: null })
    // A row she sent to the Trash from the node is still the node's row, which the others hold under its old id, so it
    // takes a copy id with the node's rows (docs/plans/moved-out-row.md, decision 15).
    expect(db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([idOf(MAP)])
    expect(tablesNaming([MAP])).toEqual([])
    restoreBlock(ctx, idOf(MAP))
    expect(getChildren(ctx, idOf(FERRY)).map(({ block }) => [block.id, block.content])).toEqual([[idOf(MAP), 'The harbour map']])
  })

  it('points a trail of hers that ends at a row of the node at the copy’s row', () => {
    const trail = trailTo(FERRY)
    keep()
    expect(db.prepare('SELECT from_id, to_id FROM block_trails WHERE block_id = ?').get(trail)).toEqual({ from_id: NOTES, to_id: idOf(FERRY) })
  })

  it('derives every id of the copy, so another computer makes the same one, and none is an id of the shared node’s', () => {
    pinBlock(ctx, TRIP)
    // The row she sends to the Trash has a field, so its field row and its value's block go to the Trash with it.
    asSharing(db, () => addPropertyValue(ctx, { id: fieldRowId(MAP, price), blockId: MAP, propertyId: price }, '5 euros', null))
    trashBlock(ctx, MAP)
    const trashed = db.prepare('SELECT block_id FROM trash ORDER BY 1').pluck().all() as string[]
    expect(trashed.length).toBe(2)
    updateBlock(ctx, NOTES, `Notes on [[id:${FERRY}][Book the ferry]]`, null)
    const own = (blocks: readonly string[]): string[] =>
      db
        .prepare(
          `SELECT id FROM placements WHERE block_id IN (SELECT value FROM json_each(@b)) OR parent_id IN (SELECT value FROM json_each(@b))
           UNION SELECT id FROM block_properties WHERE block_id IN (SELECT value FROM json_each(@b))
           UNION SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id IN (SELECT value FROM json_each(@b))`,
        )
        .pluck()
        .all({ b: JSON.stringify(blocks) }) as string[]
    const old = [...sharedOf(TRIP), ...trashed]
    const before = own(old)
    /** The rows the copy leaves, made from this same start and rolled back, as a second computer of Bea's makes them. */
    const made = (): Record<string, unknown[]> => {
      let rows: Record<string, unknown[]> = {}
      try {
        db.transaction(() => {
          keep()
          rows = baseRows()
          throw new Error('rolled back')
        })()
      } catch {
        // why: the start stays as it was for the next run.
      }
      return rows
    }
    const first = made()
    expect(first['placements']?.length).toBeGreaterThan(0)
    expect(made()).toEqual(first)
    keep()
    const after = own(old.map(idOf))
    // Every place, field row and value comes back but the node's home under the Shared node, the Trash's rows' too.
    expect(after.length).toBe(before.length - 1)
    expect(after.filter((id) => before.includes(id))).toEqual([])
    expect(db.prepare('SELECT block_id FROM trash ORDER BY 1').pluck().all()).toEqual(trashed.map(idOf).sort())
    expect(tablesNaming(old)).toEqual([])
  })

  it('points a link between two rows inside the node inside the copy', () => {
    keep()
    expect(db.prepare('SELECT target FROM block_links WHERE source_id = ?').pluck().all(idOf(BAGS))).toEqual([idOf(FERRY)])
  })

  it('keeps a Graph position and an image width set on a row on the copy’s row', () => {
    db.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 12.5, -40, 0)').run(FERRY)
    db.prepare("INSERT INTO asset_widths (block_id, path, width, updated_at) VALUES (?, 'assets/ferry.png', 320, 0)").run(FERRY)
    keep()
    expect(db.prepare('SELECT x, y FROM graph_node_positions WHERE node_id = ?').get(idOf(FERRY))).toEqual({ x: 12.5, y: -40 })
    expect(db.prepare('SELECT width FROM asset_widths WHERE block_id = ?').pluck().get(idOf(FERRY))).toBe(320)
  })

  it('saves files that a full load of them gives again, with no file of the shared node', () => {
    updateBlock(ctx, NOTES, `Notes on [[id:${FERRY}][Book the ferry]]`, null)
    const old = sharedOf(TRIP)
    keep()
    const { files } = renderFolder(db)
    expect(files.has(sharedFile(TRIP))).toBe(false)
    expect(files.has(sharedFile(idOf(TRIP)))).toBe(false)
    expect([...files.values()].filter((text) => old.some((id) => text.includes(id)))).toEqual([])
    expect(files.get('home.org')).toContain(`:ID: ${idOf(FERRY)}`)
    const again = mkdtempSync(join(tmpdir(), 'aleph-kept-copy-load-'))
    const loaded = openDatabase(again)
    try {
      loadWorkspace(loaded, joinFolder(files).text, { zone: ZONE })
      expect(renderFolder(loaded).files).toEqual(files)
    } finally {
      loaded.close()
      rmSync(again, { recursive: true, force: true })
    }
  })

  // Backlog #2436: an empty node under that id would keep the node from arriving if Ana ever shared it.
  it('keeps a mention of a node Ana never shared, and a full load makes no node for it', () => {
    const camping = '019b5a10-0000-7000-8000-00000000b0ff'
    const mention = `Pack [[id:${camping}][private node]] and maps`
    asSharing(db, () => updateBlock(ctx, MAP, mention, null))
    keep()
    expect(contentOf(idOf(MAP))).toBe(mention)
    const again = mkdtempSync(join(tmpdir(), 'aleph-kept-copy-load-'))
    const loaded = openDatabase(again)
    try {
      loadWorkspace(loaded, joinFolder(renderFolder(db).files).text, { zone: ZONE })
      expect(loaded.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(idOf(MAP))).toBe(mention)
      expect(loaded.prepare('SELECT 1 FROM blocks WHERE id = ?').get(camping)).toBeUndefined()
    } finally {
      loaded.close()
      rmSync(again, { recursive: true, force: true })
    }
  })

  it('with the copy’s rows arrived already, writes no row and points a link only this computer held at the copy', () => {
    const old = sharedOf(TRIP)
    arriveCopy(old)
    // A link typed on this computer, offline, which the first computer never heard of.
    updateBlock(ctx, NOTES, `Notes on [[id:${FERRY}][Book the ferry]]`, null)
    const arrived = db
      .prepare('SELECT id, content, rowid FROM blocks WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id')
      .all(JSON.stringify(old.map(idOf)))
    const count = db.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number
    keep(false)
    expect(db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()).toBe(count - old.length)
    expect(
      db.prepare('SELECT id, content, rowid FROM blocks WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id').all(JSON.stringify(old.map(idOf))),
    ).toEqual(arrived)
    expect(contentOf(NOTES)).toBe(`Notes on [[id:${idOf(FERRY)}][Book the ferry]]`)
    expect(placesOf(idOf(TRIP))).toEqual([HOLIDAYS])
    expect(tablesNaming(old)).toEqual([])
  })

  it('with the copy’s rows arrived already, drops a row she sent to the Trash from the node whose copy came with them', () => {
    trashBlock(ctx, MAP)
    const old = sharedOf(TRIP)
    arriveCopy([...old, MAP])
    // Its Trash entry, as the other computer wrote it under the copy's id.
    const entry = db.prepare('SELECT * FROM trash WHERE block_id = ?').get(MAP) as Row
    const columns = Object.keys(entry)
    db.prepare(`INSERT INTO trash (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run({ ...entry, block_id: idOf(MAP) })
    const arrived = db.prepare('SELECT id, content, rowid FROM blocks WHERE id = ?').get(idOf(MAP))
    const count = db.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number
    keep(false)
    expect(db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()).toBe(count - old.length - 1)
    expect(db.prepare('SELECT id, content, rowid FROM blocks WHERE id = ?').get(idOf(MAP))).toEqual(arrived)
    expect(db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([idOf(MAP)])
    expect(tablesNaming([...old, MAP])).toEqual([])
  })

  it('with the copy’s rows arrived already, makes a row she sent to the Trash from the node under its copy’s id where its copy did not come', () => {
    trashBlock(ctx, MAP)
    const old = sharedOf(TRIP)
    arriveCopy(old)
    keep(false)
    expect(db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([idOf(MAP)])
    expect(contentOf(idOf(MAP))).toBe('The harbour map')
    expect(tablesNaming([...old, MAP])).toEqual([])
    restoreBlock(ctx, idOf(MAP))
    expect(getChildren(ctx, idOf(FERRY)).map(({ block }) => block.id)).toEqual([idOf(MAP)])
  })

  it('rolls the whole write back when its check fails', () => {
    const before = baseRows()
    // An id the copy keeps names the shared node still, which the check refuses.
    expect(() => {
      keep(true, (id) => (id === MAP ? MAP : idOf(id)))
    }).toThrow('The kept copy left a row naming the shared node.')
    expect(baseRows()).toEqual(before)
    expect(sharedOf(TRIP).length).toBe(5)
  })
})

/**
 * The copy's rows as another computer of Bea's made them and the workspace's document brought them here: each row
 * under its copy's id, its places, fields and values under ids of their own, as the document's applier mints them.
 */
function arriveCopy(old: readonly string[]): void {
  const taken = readTaken(db, TRIP, old)
  const fresh = new Map<string, string>()
  const ownIds = new Set(['placements', 'block_properties', 'block_property_values'])
  for (const [table, rows] of taken.tables) if (ownIds.has(table)) for (const row of rows) fresh.set(row['id'] as string, randomUUID())
  const swap = (value: Row[string]): Row[string] => {
    if (typeof value !== 'string') return value
    const whole = old.includes(value) ? idOf(value) : fresh.get(value)
    return whole ?? value.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, (id) => (old.includes(id) ? idOf(id) : id))
  }
  const copied = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([column, value]) => [column, swap(value)]))
  // The node's home under the Shared node is no place of the copy.
  const tables = taken.tables.map(([table, rows]): [string, Row[]] => [table, rows.filter((row) => row['parent_id'] !== SHARED_BLOCK_ID).map(copied)])
  insertTaken(db, { root: idOf(TRIP), tables })
}

describe('a row of another shared node that names the node', () => {
  const GUIDE = '019b5a10-0000-7000-8000-00000000b006'

  /** Holidays shared too, with Trip plan listed in it, and a row in it whose text, field, search and trail name rows of Trip plan. */
  function shareHolidays(): { search: string; trail: string } {
    createBlock(ctx, `Read of [[id:${FERRY}][Book the ferry]]`, null, HOLIDAYS, 'a9', { id: GUIDE })
    addPropertyValue(ctx, { id: fieldRowId(GUIDE, price), blockId: GUIDE, propertyId: price }, 'Book the ferry', FERRY)
    const [search, trail] = [searchNaming(FERRY), trailTo(FERRY)]
    db.prepare('UPDATE placements SET parent_id = ? WHERE block_id IN (?, ?)').run(GUIDE, search, trail)
    moveHomeToShared(ctx, HOLIDAYS, { ...THEIRS, room: 'ef'.repeat(32) })
    expect(sharedOf(HOLIDAYS)).toEqual(expect.arrayContaining([GUIDE, search, trail]))
    return { search, trail }
  }

  /** What Holidays' rows say, as everyone in it reads them. */
  function expectAsItWas({ search, trail }: { search: string; trail: string }): void {
    expect(contentOf(GUIDE)).toBe(`Read of [[id:${FERRY}][Book the ferry]]`)
    expect(db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(search)).toContain(FERRY)
    expect(db.prepare('SELECT to_id FROM block_trails WHERE block_id = ?').pluck().get(trail)).toBe(FERRY)
    // The node is gone here, so the field holds the line that names it, in a block of Holidays'.
    const value = db.prepare('SELECT ref_block_id FROM block_property_values WHERE property_id = ?').pluck().get(fieldRowId(GUIDE, price)) as string
    expect(contentOf(value)).toBe(`[[id:${FERRY}]]`)
    expect(sharedOf(HOLIDAYS)).toContain(value)
  }

  it('stays as it is when the person keeps a copy, which is filed in their Library when Trip plan stood there alone', () => {
    const named = shareHolidays()
    keep()
    expectAsItWas(named)
    expect(placesOf(idOf(TRIP))).toEqual([LIBRARY_BLOCK_ID])
    expect(sharedOf(HOLIDAYS)).not.toContain(idOf(TRIP))
    expect(contentOf(idOf(FERRY))).toBe('Book the ferry')
  })

  it('stays as it is from the Trash too, where it went from the other node, and comes back to it so', () => {
    const named = shareHolidays()
    trashBlock(ctx, GUIDE)
    expect(sharedOf(HOLIDAYS)).not.toContain(GUIDE)
    keep()
    restoreBlock(ctx, GUIDE)
    expect(placesOf(GUIDE)).toEqual([HOLIDAYS])
    expectAsItWas(named)
  })

  it('stays as it is when it went to the Trash before the row above it did', () => {
    const under = '019b5a10-0000-7000-8000-00000000b007'
    const text = `Then [[id:${FERRY}][Book the ferry]]`
    createBlock(ctx, 'After lunch', null, HOLIDAYS, 'b1', { id: GUIDE })
    createBlock(ctx, text, null, GUIDE, 'a0', { id: under })
    moveHomeToShared(ctx, HOLIDAYS, { ...THEIRS, room: 'ef'.repeat(32) })
    trashBlock(ctx, under)
    trashBlock(ctx, GUIDE)
    keep()
    restoreBlock(ctx, GUIDE)
    restoreBlock(ctx, under)
    expect(contentOf(under)).toBe(text)
    expect(sharedOf(HOLIDAYS)).toContain(under)
  })

  it.each([
    [
      'a copy is kept',
      (): void => {
        keep()
      },
    ],
    [
      'nothing is kept',
      (): void => {
        db.transaction(() => {
          asSharing(db, () => {
            dropSharedNode(ctx, TRIP)
          })
        })()
      },
    ],
  ])('keeps the node’s place in its list as a private place, in the write that ends the node, and %s', (_, end) => {
    shareHolidays()
    // A node Bea can't open, listed in Trip plan: her private place there goes with Trip plan's rows.
    db.prepare("INSERT INTO private_places (parent_id, block_id, position) VALUES (?, '019b5a10-0000-7000-8000-00000000b0ff', 'a5')").run(FERRY)
    const position = db.prepare('SELECT position FROM placements WHERE parent_id = ? AND block_id = ?').pluck().get(HOLIDAYS, TRIP)
    expect(position).toEqual(expect.any(String))
    end()
    expect(db.prepare('SELECT parent_id, block_id, position FROM private_places').all()).toEqual([{ parent_id: HOLIDAYS, block_id: TRIP, position }])
  })

  it('is the person’s own in the Trash when it went from their outline', () => {
    updateBlock(ctx, NOTES, `Notes on [[id:${FERRY}][Book the ferry]]`, null)
    shareHolidays()
    trashBlock(ctx, NOTES)
    keep()
    expect(contentOf(NOTES)).toBe(`Notes on [[id:${idOf(FERRY)}][Book the ferry]]`)
  })

  it('stays as it is when nothing is kept', () => {
    const named = shareHolidays()
    db.transaction(() => {
      asSharing(db, () => {
        dropSharedNode(ctx, TRIP)
      })
    })()
    expect(contentOf(FERRY)).toBeUndefined()
    expectAsItWas(named)
  })

  it('leaves files that a full load reads the field from again', () => {
    const named = shareHolidays()
    keep()
    const { files } = renderFolder(db)
    const again = mkdtempSync(join(tmpdir(), 'aleph-kept-copy-load-'))
    const loaded = openDatabase(again)
    try {
      loadWorkspace(loaded, joinFolder(files).text, { zone: ZONE })
      const value = loaded
        .prepare(
          'SELECT b.content FROM block_property_values v JOIN block_properties p ON p.id = v.property_id JOIN blocks b ON b.id = v.ref_block_id WHERE p.block_id = ?',
        )
        .pluck()
        .get(GUIDE)
      expect(value).toBe(`[[id:${FERRY}]]`)
      expect(loaded.prepare('SELECT 1 FROM blocks WHERE id = ?').get(FERRY)).toBeUndefined()
    } finally {
      loaded.close()
      rmSync(again, { recursive: true, force: true })
    }
    expectAsItWas(named)
  })
})

describe('dropSharedNode', () => {
  it('leaves no row of the node, and touches no row outside it', () => {
    const old = sharedOf(TRIP)
    const outside = baseRows(old)
    db.transaction(() => {
      asSharing(db, () => {
        dropSharedNode(ctx, TRIP)
      })
    })()
    expect(tablesNaming(old)).toEqual([])
    expect(baseRows(old)).toEqual(outside)
    expect(db.prepare('SELECT COUNT(*) FROM shared_nodes').pluck().get()).toBe(0)
    expect(db.prepare('SELECT COUNT(*) FROM shared_rooms').pluck().get()).toBe(0)
  })
})

/** A Trip plan of `count` rows under Holidays: groups of a row and nine rows under it, each group's first row linking to the group before. */
function bigSource(count: number): string {
  const rowId = (i: number): string => `019b5a10-0000-7000-8000-${String(i).padStart(12, '0')}`
  let text = h(1, 'Root', ROOT_BLOCK_ID) + h(2, 'Home', HOME_BLOCK_ID) + h(3, 'Holidays', HOLIDAYS) + h(4, 'Trip plan', TRIP)
  for (let i = 1; i < count; i++) {
    const head = i % 10 === 1
    const title = head && i > 10 ? `Stop ${String(i)}, after [[id:${rowId(i - 10)}][Stop ${String(i - 10)}]]` : `Stop ${String(i)}`
    text += h(head ? 5 : 6, title, rowId(i))
  }
  return text
}

/**
 * The copy of a node of `count` rows made in one transaction, as a long write runs it: the whole time, and the
 * longest stretch between two yields, a slice's work at most.
 */
function measure(count: number): { total: number; slice: number; yields: number; made: number } {
  const big = mkdtempSync(join(tmpdir(), 'aleph-kept-copy-big-'))
  const bdb = openDatabase(big)
  try {
    const bctx: Ctx = { db: bdb, requestOrgSync: () => {} }
    loadWorkspace(bdb, joinFolder(splitText(bigSource(count), ZONE)).text, { zone: ZONE })
    moveHomeToShared(bctx, TRIP, THEIRS)
    const blocks = bdb.prepare('SELECT block_id FROM shared_blocks WHERE node_id = ?').pluck().all(TRIP) as string[]
    let slice = 0
    let yields = 0
    const began = performance.now()
    bdb.transaction(() => {
      asSharing(bdb, () => {
        const steps = keepCopySteps(bctx, TRIP, idOf, true)
        let last = performance.now()
        for (let step = steps.next(); ; step = steps.next()) {
          const now = performance.now()
          slice = Math.max(slice, now - last)
          last = now
          if (step.done === true) break
          yields++
        }
      })
    })()
    const total = performance.now() - began
    const made = bdb
      .prepare('SELECT COUNT(*) FROM blocks WHERE id IN (SELECT value FROM json_each(?))')
      .pluck()
      .get(JSON.stringify(blocks.map(idOf))) as number
    expect(made).toBe(blocks.length)
    return { total: Math.round(total), slice: Math.round(slice), yields, made }
  } finally {
    bdb.close()
    rmSync(big, { recursive: true, force: true })
  }
}

// The plan's limits (docs/plans/kept-copy.md, step 2): 10 s in all at 5,000 rows, 250 ms a slice of 500. The numbers
// are logged, not held, since a busy machine's would fail the run for nothing of the code's; `ALEPH_KEEP_MEASURE`
// names a file they are added to, as the guard keeps no log of a run that passes.
const MEASURE = process.env['ALEPH_KEEP_MEASURE']
describe('the copy of a node of many rows', () => {
  it('is made in slices of 500 rows, at 500 and at 5,000 rows', { timeout: 300_000 }, () => {
    for (const count of [500, 5000]) {
      const measured = measure(count)
      const line = `kept copy of ${String(count)} rows: ${String(measured.total)} ms in all, ${String(measured.slice)} ms the longest slice, ${String(measured.yields)} yields`
      console.log(line)
      if (MEASURE !== undefined) appendFileSync(MEASURE, `${line}\n`)
      expect(measured.yields).toBeGreaterThanOrEqual(Math.ceil(count / EVERY_ROWS))
    }
  })
})

/** How many rows a slice of the write takes: `keepCopySteps` yields after each. */
const EVERY_ROWS = 500
