// Which rows in the Trash went there from a node someone else shared (backlog #2287). Every name and row is invented:
// Bea shares "Trip plan" with Ana, whose index this is. "Choir trip" is a node of Ana's own that she shares, and "Notes"
// is hers alone.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { theirsNodes, type SharedRoom } from '../db/shared-rows.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { createPlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { trashedUnder } from './taken-out.js'
import { OWNED } from './taken-rows.js'
import { keptApart, theirsTrash } from './theirs-trash.js'
import { trashBlock } from './trash.js'
import { emptyTrash } from './trash-view.js'

const ZONE = hostTimeZone()
const STAMP = '[2027-01-01 Fri 09:00]'
const id = (n: number): string => `019b5a10-0000-7000-8000-${String(n).padStart(12, '0')}`
const [TRIP, FERRY, PACK, MAPS, CHOIR, SONGS, NOTES, OWN] = [1, 2, 3, 4, 5, 6, 7, 8].map(id) as [string, string, string, string, string, string, string, string]

const h = (lvl: number, title: string, block: string): string =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${block}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  h(4, 'Pack the maps', PACK) +
  h(5, 'The harbour map', MAPS) +
  h(3, 'Choir trip', CHOIR) +
  h(4, 'Choose the songs', SONGS) +
  h(3, 'Notes', NOTES) +
  h(4, 'My own words', OWN)

const room = (byte: string, theirs: boolean): SharedRoom => ({
  room: byte.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2027-01-01T09:00:00.000Z',
  owner: 'cd'.repeat(32),
  theirs,
  stay: 1,
})

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-theirs-trash-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  moveHomeToShared(ctx, TRIP, room('ab', true))
  moveHomeToShared(ctx, CHOIR, room('ef', false))
  db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOME_BLOCK_ID)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The rows go to the Trash as the sharing service sends them, each in turn. */
const trash = (...rows: string[]): void => {
  asSharing(db, () => {
    for (const row of rows) trashBlock(ctx, row)
  })
}

/** The answer, once it is the one an ending reads from the node's own rows (`trashedUnder`). */
function asked(): Map<string, string> {
  const out = theirsTrash(db, theirsNodes(db))
  const rows = db.prepare('SELECT block_id FROM shared_blocks WHERE node_id = ?').pluck().all(TRIP) as string[]
  expect([...out.keys()].sort()).toEqual(trashedUnder(db, rows).sort())
  return out
}

describe('the rows in the Trash from a node someone else shared', () => {
  it('are the row that went and the row under it', () => {
    trash(PACK)
    expect(asked()).toEqual(
      new Map([
        [PACK, TRIP],
        [MAPS, TRIP],
      ]),
    )
  })

  it('are both, where the row under it went first', () => {
    trash(MAPS, PACK)
    expect(asked()).toEqual(
      new Map([
        [PACK, TRIP],
        [MAPS, TRIP],
      ]),
    )
  })

  it('leave out a row filed in the Library', () => {
    db.prepare('INSERT INTO placements (id, parent_id, block_id, position, created_at) VALUES (?, ?, ?, ?, 0)').run('filed', LIBRARY_BLOCK_ID, PACK, 'a0')
    trash(PACK)
    expect(asked().has(PACK)).toBe(false)
  })

  it('leave out a row of a node the person shares, and one of the person’s own', () => {
    trash(SONGS, OWN)
    expect(asked()).toEqual(new Map())
  })

  it('are kept apart from the files while no place holds the node, and not once one does', () => {
    trash(PACK)
    expect(keptApart(db, theirsNodes(db))).toEqual({ apart: new Set([PACK, MAPS]), nodes: new Map([[TRIP, true]]) })
    createPlacement(ctx, TRIP, NOTES, positionAfterLast(db, NOTES))
    expect(keptApart(db, theirsNodes(db))).toEqual({ apart: new Set(), nodes: new Map([[TRIP, false]]) })
  })

  it('leave a mark each when they are deleted for good, at their root alone, and no other row leaves one', () => {
    trash(PACK, SONGS, OWN)
    emptyTrash(ctx)
    expect(db.prepare('SELECT node_id, block_id FROM shared_taken_out').all()).toEqual([{ node_id: TRIP, block_id: PACK }])
    expect(db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
  })

  it('live in tables with no binary column, so an entry written as JSON comes back as it was', () => {
    const binary = [...OWNED.map(([table]) => table), 'trash'].flatMap((table) =>
      (db.prepare('SELECT name FROM pragma_table_info(?) WHERE upper(type) LIKE ?').pluck().all(table, '%BLOB%') as string[]).map((name) => `${table}.${name}`),
    )
    expect(binary).toEqual([])
  })
})
