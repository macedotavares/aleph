// The Trash's entries from a node someone else shared, put back after a rebuild (backlog #2287). Each case takes what a
// rebuild carries of an index, deletes the rows as a load of the files would leave them out, and puts them back. Every
// name and row is invented: Bea shares "Trip plan" with Ana, whose index this is, and Ana places it nowhere.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { OWNED, deleteTaken } from '../services/taken-rows.js'
import { keepTheirTrash, readTheirTrash } from '../services/theirs-trash.js'
import { trashBlock } from '../services/trash.js'
import { putTrashBack, trashBackOwed } from './trash-waiting.js'

const ZONE = hostTimeZone()
const STAMP = '[2027-01-01 Fri 09:00]'
const id = (n: number): string => `019b5a10-0000-7000-8000-${String(n).padStart(12, '0')}`
const [TRIP, FERRY, PACK, MAPS] = [id(1), id(2), id(3), id(4)]

const h = (lvl: number, title: string, block: string): string =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${block}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  h(4, 'Pack the maps', PACK) +
  h(5, 'The harbour map', MAPS)

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-trash-waiting-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  const room = { room: 'ab'.repeat(32), relay: 'wss://relay.example', openedAt: '2027-01-01T09:00:00.000Z', owner: 'cd'.repeat(32), theirs: true, stay: 1 }
  moveHomeToShared(ctx, TRIP, room)
  db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOME_BLOCK_ID)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const rows = (sql: string): string[] =>
  db
    .prepare(sql)
    .all()
    .map((row) => JSON.stringify(row))
    .sort()
/** Every row the tables an entry carries hold, with the Trash's and the shared blocks. */
const state = (): Record<string, string[]> =>
  Object.fromEntries([...OWNED.map(([table]) => table), 'trash', 'shared_blocks'].map((table) => [table, rows(`SELECT * FROM "${table}"`)]))
const waiting = (): number => db.prepare('SELECT COUNT(*) FROM shared_trash_waiting').pluck().get() as number

/** `gone` go to the Trash in turn, and the index is left as a rebuild leaves it: without them, the entries waiting. What it held before. */
function rebuilt(...gone: string[]): Record<string, string[]> {
  asSharing(db, () => {
    for (const row of gone) trashBlock(ctx, row)
  })
  const before = state()
  keepTheirTrash(db, readTheirTrash(db))
  deleteTaken(db, [PACK, MAPS])
  db.prepare('DELETE FROM trash').run()
  return before
}
const put = (): void => {
  asSharing(db, () => {
    db.transaction(putTrashBack)(ctx, TRIP)
  })
}

describe('an entry a rebuild carried', () => {
  it.each([
    ['a row with the row under it', [PACK]],
    ['a row, and the row under it deleted before it', [MAPS, PACK]],
  ])('comes back as it was, table by table: %s', (_, gone) => {
    const before = rebuilt(...gone)
    expect(waiting()).toBe(gone.length)
    expect(trashBackOwed(db)).toEqual([TRIP])
    put()
    expect(state()).toEqual(before)
    expect(waiting()).toBe(0)
    expect(trashBackOwed(db)).toEqual([])
  })

  it('is let go where the node lists the row again', () => {
    rebuilt(PACK)
    asSharing(db, () => createBlock(ctx, 'Pack the maps', null, TRIP, 'a9', { id: PACK }))
    put()
    expect(rows('SELECT block_id FROM trash')).toEqual([])
    expect(db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(PACK)).toEqual([TRIP])
    expect(waiting()).toBe(0)
  })

  it('is let go where the row it stood under is gone from the node', () => {
    rebuilt(MAPS)
    put()
    expect(rows('SELECT block_id FROM trash')).toEqual([])
    expect(db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(MAPS)).toBeUndefined()
    expect(waiting()).toBe(0)
  })

  it('takes the place of the empty node a load made in the Library for a link to it', () => {
    const before = rebuilt(PACK)
    db.prepare("INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, 'Pack the maps', 0, 0)").run(PACK)
    db.prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES ('stub', ?, ?, 'a0', 0)").run(PACK, LIBRARY_BLOCK_ID)
    put()
    expect(state()).toEqual(before)
  })
})
