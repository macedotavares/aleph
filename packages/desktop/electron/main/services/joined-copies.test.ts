// The copies of shared nodes that stand one inside another, joined as the nodes were whichever ends first (backlog
// #2398, docs/plans/kept-copy.md). The index is Bea's, and every name and row is invented: Trip plan lists Notes, and
// Notes lists Camping list, each shared with her in a room of its own.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { endStay, type SharedRoom } from '../db/shared-rows.js'
import { loadWorkspace } from '../org-sync/load.js'
import { copyIdOf, takenOutIdOf } from '../sharing/kept-copy-id.js'
import { createBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { keepCopySteps } from './kept-copy.js'
import { createPlacement, movePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { createPropertyDefinition } from './property-definitions.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { fieldRowId } from './tag-fields.js'
import { trashBlock } from './trash.js'
import { deleteForGood } from './trash-view.js'
import { runSteps } from './write-line.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-12-30 Wed 09:00]'
const HOLIDAYS = '019b5a10-0000-7000-8000-00000000b010'
const DIARY = '019b5a10-0000-7000-8000-00000000b011'
const TRIP = '019b5a10-0000-7000-8000-00000000b001'
const FERRY = '019b5a10-0000-7000-8000-00000000b002'
const PACK = '019b5a10-0000-7000-8000-00000000b003'
const MAP = '019b5a10-0000-7000-8000-00000000b004'
const NOTES = '019b5a10-0000-7000-8000-00000000b005'
const OWN = '019b5a10-0000-7000-8000-00000000b021'
const BRING = '019b5a10-0000-7000-8000-00000000b022'
const CAMPING = '019b5a10-0000-7000-8000-00000000b030'
const TENT = '019b5a10-0000-7000-8000-00000000b031'
const BOATS = '019b5a10-0000-7000-8000-00000000b040'
const [SEARCH, TRAIL] = ['019b5a10-0000-7000-8000-00000000b050', '019b5a10-0000-7000-8000-00000000b051']

const roomOf = (byte: string, openedAt = '2026-12-30T09:00:00.000Z'): SharedRoom => ({
  room: byte.repeat(32),
  relay: 'wss://relay.example',
  openedAt,
  owner: 'ef'.repeat(32),
  theirs: true,
  stay: 1,
})
const ROOMS = new Map([
  [TRIP, roomOf('ab')],
  [NOTES, roomOf('cd')],
  [CAMPING, roomOf('12')],
  [BOATS, roomOf('34')],
])

const h = (lvl: number, title: string, id: string): string =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Holidays', HOLIDAYS) +
  h(4, 'Trip plan', TRIP) +
  h(5, `Book the ferry, see [[id:${NOTES}][Notes]] and [[id:${OWN}][My own words]]`, FERRY) +
  h(5, 'Pack the maps', PACK) +
  h(6, 'The harbour map', MAP) +
  h(3, 'Notes', NOTES) +
  h(4, 'My own words', OWN) +
  h(4, `Bring [[id:${TENT}][Air the tent]]`, BRING) +
  h(3, 'Camping list', CAMPING) +
  h(4, 'Air the tent', TENT)

interface World {
  db: Database
  ctx: Ctx
  /** The field "Book the ferry" holds "My own words" in. */
  next: string
}

const open: Array<{ dir: string; db: Database }> = []
afterEach(() => {
  for (const { dir, db } of open.splice(0)) {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

/** Notes placed in Trip plan and Camping list in Notes, `before` run, then the three shared and the field given. */
function world(before: (w: World) => void = () => {}): World {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-joined-copies-'))
  const db = openDatabase(dir)
  open.push({ dir, db })
  const ctx: Ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  createPlacement(ctx, NOTES, PACK, positionAfterLast(db, PACK))
  createPlacement(ctx, CAMPING, OWN, positionAfterLast(db, OWN))
  const w = { db, ctx, next: createPropertyDefinition(ctx, 'Next', 'text', false).id }
  before(w)
  for (const node of [TRIP, NOTES, CAMPING]) share(w, node)
  asSharing(db, () => addPropertyValue(ctx, { id: fieldRowId(FERRY, w.next), blockId: FERRY, propertyId: w.next }, '', OWN))
  return w
}

function share(w: World, node: string, room = present(ROOMS.get(node))): void {
  asSharing(w.db, () => moveHomeToShared(w.ctx, node, room))
}

/** `node` ends for Bea in `room`, in one write that makes her copy. */
function end(w: World, node: string, room = present(ROOMS.get(node))): void {
  w.db.transaction(() => {
    asSharing(w.db, () => {
      endStay(w.db, node, room.room, room.stay, false)
      runSteps(keepCopySteps(w.ctx, node, (id) => copyIdOf(room.room, room.stay, id), true))
    })
  })()
}

/** The id the row `id` of `node` has in Bea's copy. */
const copy = (node: string, id: string, { room, stay } = present(ROOMS.get(node))): string => copyIdOf(room, stay, id)

const all = (w: World, sql: string, ...bound: string[]): unknown[] =>
  w.db
    .prepare(sql)
    .pluck()
    .all(...bound)
const textOf = (w: World, id: string): unknown => all(w, 'SELECT content FROM blocks WHERE id = ?', id)[0]
const listOf = (w: World, parent: string): unknown[] => all(w, 'SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid', parent)
const heldBy = (w: World, id: string): unknown[] =>
  all(w, 'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties p ON p.id = v.property_id WHERE p.block_id = ?', id)
const privates = (w: World): unknown[] => all(w, 'SELECT block_id FROM private_places')

/** A search, a trail and a row of Trip plan made at a row of Notes, each naming "My own words". */
function nameOwn({ db, ctx }: World): void {
  createBlock(ctx, 'What links to it', null, FERRY, 'a1', { id: SEARCH })
  db.prepare('INSERT INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, 0)').run(
    SEARCH,
    JSON.stringify({ kind: 'relation', relation: 'links-to', target: OWN }),
  )
  createBlock(ctx, 'From the map to my words', null, FERRY, 'a2', { id: TRAIL })
  db.prepare("INSERT INTO block_trails (block_id, from_id, from_label, to_id, to_label, updated_at) VALUES (?, ?, '', ?, '', 0)").run(TRAIL, MAP, OWN)
  db.prepare('UPDATE blocks SET made_at = ? WHERE id = ?').run(OWN, MAP)
}

/** What the index says, each table's rows in one order, the field's definition under a fixed word: its id differs per world. */
function state({ db, next }: World): Record<string, string[]> {
  const rows = (sql: string): string[] => (db.prepare(sql).raw().all() as unknown[][]).map((row) => JSON.stringify(row).replaceAll(next, 'the field')).sort()
  return {
    blocks: rows('SELECT id, content, kind, made_at FROM blocks'),
    places: rows(`SELECT parent_id, block_id, position FROM placements WHERE parent_id IS NOT '${LIBRARY_BLOCK_ID}'`),
    library: rows(`SELECT block_id FROM placements WHERE parent_id = '${LIBRARY_BLOCK_ID}'`),
    values: rows('SELECT p.block_id, v.value, v.ref_block_id FROM block_property_values v JOIN block_properties p ON p.id = v.property_id'),
    queries: rows('SELECT block_id, query_json FROM block_search_queries'),
    trails: rows('SELECT block_id, from_id, to_id FROM block_trails'),
    links: rows('SELECT source_kind, kind, target, sole FROM block_links'),
    privates: rows('SELECT parent_id, block_id FROM private_places'),
  }
}

const ORDERS = [
  [TRIP, NOTES, CAMPING],
  [TRIP, CAMPING, NOTES],
  [NOTES, TRIP, CAMPING],
  [NOTES, CAMPING, TRIP],
  [CAMPING, NOTES, TRIP],
  [CAMPING, TRIP, NOTES],
]

describe('the copies of three shared nodes, one inside the other', () => {
  it.each([
    ['at Home too', true],
    ['in the nodes alone', false],
  ])('are joined alike in every order, Notes and Camping list placed %s', (_, atHome) => {
    const states = ORDERS.map((order) => {
      const w = world(nameOwn)
      if (!atHome) asSharing(w.db, () => w.db.prepare('DELETE FROM placements WHERE parent_id = ? AND block_id IN (?, ?)').run(HOME_BLOCK_ID, NOTES, CAMPING))
      for (const node of order) end(w, node)
      expect(listOf(w, copy(TRIP, PACK))).toEqual([copy(TRIP, MAP), copy(NOTES, NOTES)])
      expect(listOf(w, copy(NOTES, OWN))).toEqual([copy(CAMPING, CAMPING)])
      expect(textOf(w, copy(TRIP, FERRY))).toBe(`Book the ferry, see [[id:${copy(NOTES, NOTES)}][Notes]] and [[id:${copy(NOTES, OWN)}][My own words]]`)
      expect(textOf(w, copy(NOTES, BRING))).toBe(`Bring [[id:${copy(CAMPING, TENT)}][Air the tent]]`)
      expect(heldBy(w, copy(TRIP, FERRY))).toEqual([copy(NOTES, OWN)])
      expect(privates(w)).toEqual([])
      return state(w)
    })
    for (const [i, one] of states.entries()) expect(one, `order ${String(i)}`).toEqual(states[0])
  })
})

describe('the copy of Trip plan, made after Notes ended', () => {
  it('has a query, a trail’s end and a row’s `made_at` name the copy of the row of Notes they named', () => {
    const w = world(nameOwn)
    end(w, NOTES)
    end(w, TRIP)
    const own = copy(NOTES, OWN)
    const query = all(w, 'SELECT query_json FROM block_search_queries WHERE block_id = ?', copy(TRIP, SEARCH))[0]
    expect(JSON.parse(String(query))).toMatchObject({ target: own })
    expect(w.db.prepare('SELECT from_id, to_id FROM block_trails WHERE block_id = ?').get(copy(TRIP, TRAIL))).toEqual({ from_id: copy(TRIP, MAP), to_id: own })
    expect(all(w, 'SELECT made_at FROM blocks WHERE id = ?', copy(TRIP, MAP))).toEqual([own])
  })

  it('links to the copy of Notes in the Trash, and gives it no place', () => {
    const w = world()
    end(w, NOTES)
    trashBlock(w.ctx, copy(NOTES, NOTES))
    end(w, TRIP)
    expect(textOf(w, copy(TRIP, FERRY))).toContain(`[[id:${copy(NOTES, NOTES)}]`)
    expect(listOf(w, copy(TRIP, PACK))).toEqual([copy(TRIP, MAP)])
    expect(privates(w)).toEqual([])
  })

  it('goes on naming Notes by its old id where its copy was deleted for good', () => {
    const w = world()
    end(w, NOTES)
    trashBlock(w.ctx, copy(NOTES, NOTES))
    deleteForGood(w.ctx, [copy(NOTES, NOTES)])
    end(w, TRIP)
    expect(textOf(w, copy(TRIP, FERRY))).toContain(`[[id:${NOTES}]`)
    expect(listOf(w, copy(TRIP, PACK))).toEqual([copy(TRIP, MAP)])
  })

  /** Notes back in the index with a place at Home, as a node shared again arrives. */
  function notesBack(w: World): void {
    w.db.prepare("INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, 'Notes', 0, 0)").run(NOTES)
    asSharing(w.db, () => createPlacement(w.ctx, NOTES, HOME_BLOCK_ID, positionAfterLast(w.db, HOME_BLOCK_ID)))
  }

  it('names the copy of the latest stay, where Notes was shared again and ended again', () => {
    const w = world()
    end(w, NOTES)
    notesBack(w)
    const later = roomOf('01', '2026-12-31T09:00:00.000Z')
    share(w, NOTES, later)
    end(w, NOTES, later)
    end(w, TRIP)
    const latest = copy(NOTES, NOTES, later)
    expect(textOf(w, copy(NOTES, NOTES))).toBe('Notes')
    expect(textOf(w, copy(TRIP, FERRY))).toContain(`[[id:${latest}][Notes]]`)
    expect(listOf(w, copy(TRIP, PACK))).toEqual([copy(TRIP, MAP), latest])
  })

  it('lists Notes itself where it is live again with a place at Home', () => {
    const w = world()
    end(w, NOTES)
    notesBack(w)
    end(w, TRIP)
    expect(listOf(w, copy(TRIP, PACK))).toEqual([copy(TRIP, MAP), NOTES])
    expect(textOf(w, copy(TRIP, FERRY))).toContain(`[[id:${NOTES}]`)
  })

  it('leaves a label Bea wrote for Notes in a note of hers as it is', () => {
    const w = world(({ ctx }) => {
      createBlock(ctx, `Read [[id:${NOTES}][what I wrote down]]`, null, HOLIDAYS, 'a9', { id: DIARY })
    })
    end(w, NOTES)
    const hers = `Read [[id:${copy(NOTES, NOTES)}][what I wrote down]]`
    expect(textOf(w, DIARY)).toBe(hers)
    end(w, TRIP)
    expect(textOf(w, DIARY)).toBe(hers)
  })
})

// backlog #2435: Bea moves "My own words" out of Notes, which gives it an id of its own, and Trip plan goes on naming the old one.
describe('the copy of Trip plan, which names a row Bea moved out of Notes', () => {
  const moved = (n: number): string => takenOutIdOf(present(ROOMS.get(NOTES)).room, 1, OWN, n)
  /** The row without Camping list under it, so what leaves is the row alone. */
  const alone = ({ db }: World): void => {
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(CAMPING, OWN)
  }
  const moveOut = ({ db, ctx }: World): void => {
    // The world filed the row in the Library before Notes was shared; a row of a node shared with her has the one place.
    asSharing(db, () => db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(OWN, LIBRARY_BLOCK_ID))
    const place = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(OWN, NOTES) as string
    movePlacement(ctx, place, HOLIDAYS, positionAfterLast(db, HOLIDAYS))
  }
  /** Another member puts the row back in Notes under its old id. */
  const putBack = ({ db, ctx }: World): void => {
    asSharing(db, () => createBlock(ctx, 'My own words', null, NOTES, 'a8', { id: OWN }))
  }
  const names = (w: World, own: string): void => {
    expect(textOf(w, copy(TRIP, FERRY))).toContain(`[[id:${own}][My own words]]`)
    expect(heldBy(w, copy(TRIP, FERRY))).toEqual([own])
  }

  it.each([
    ['while Notes is still shared', [TRIP]],
    ['once Notes ended too', [NOTES, TRIP]],
  ])('names it by the id it has now, %s', (_, order) => {
    const w = world((made) => {
      nameOwn(made)
      alone(made)
    })
    moveOut(w)
    expect(textOf(w, FERRY)).toContain(`[[id:${OWN}]`)
    for (const node of order) end(w, node)
    names(w, moved(0))
    expect(w.db.prepare('SELECT to_id FROM block_trails WHERE block_id = ?').pluck().get(copy(TRIP, TRAIL))).toBe(moved(0))
  })

  it('names the row that left last, where it was put back and moved out again', () => {
    const w = world(alone)
    moveOut(w)
    putBack(w)
    moveOut(w)
    expect([textOf(w, moved(0)), textOf(w, moved(1))]).toEqual(['My own words', 'My own words'])
    end(w, TRIP)
    names(w, moved(1))
  })

  it('names the copy of the row, where it was put back and Notes then ended', () => {
    const w = world(alone)
    moveOut(w)
    putBack(w)
    end(w, NOTES)
    end(w, TRIP)
    expect(textOf(w, moved(0))).toBe('My own words')
    names(w, copy(NOTES, OWN))
  })
})

describe('rows of Trip plan in the Trash', () => {
  it.each([
    ['Trip plan first', [TRIP, NOTES]],
    ['Notes first', [NOTES, TRIP]],
  ])('keep their field and their list, %s', (_, order) => {
    const w = world()
    asSharing(w.db, () => {
      trashBlock(w.ctx, FERRY)
      trashBlock(w.ctx, PACK)
    })
    for (const node of order) end(w, node)
    const trash = all(w, 'SELECT block_id FROM trash')
    expect(trash).toEqual(expect.arrayContaining([copy(TRIP, FERRY), copy(TRIP, PACK)]))
    expect(all(w, 'SELECT block_id FROM trash WHERE block_id NOT IN (SELECT id FROM blocks)')).toEqual([])
    expect(heldBy(w, copy(TRIP, FERRY))).toEqual([copy(NOTES, OWN)])
    expect(listOf(w, copy(TRIP, PACK))).toContain(copy(NOTES, NOTES))
    expect(privates(w)).toEqual([])
  })
})

describe('a shared node whose only row is Notes', () => {
  it('lists the copy of Notes in its own copy', () => {
    const w = world(({ db, ctx }) => {
      createBlock(ctx, 'Boats', null, HOME_BLOCK_ID, positionAfterLast(db, HOME_BLOCK_ID), { id: BOATS })
      createPlacement(ctx, NOTES, BOATS, 'a0')
    })
    share(w, BOATS)
    end(w, NOTES)
    end(w, BOATS)
    expect(listOf(w, copy(BOATS, BOATS))).toEqual([copy(NOTES, NOTES)])
  })
})
