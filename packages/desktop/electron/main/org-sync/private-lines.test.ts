// The lines a shared node's file holds to nodes the folder lacks (docs/plans/private-rows.md, steps 4 and 5): a load and
// a reload keep each as a private place, where the line stands, and nothing else of the index names it.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_FILE, joinFolder, sharedFile, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone } from '@aleph/shared'
import { filesReload } from '../../../test-support/reload-harness.js'
import { listRowsApart, listRowsKept } from '../../../test-support/list-rows.js'
import { openDatabase } from '../db/index.js'
import { privateUnder } from '../services/private-places.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { loadWorkspace } from './load.js'
import { reloadByFiles } from './reload-files.js'
import { renderFolder } from './sync.js'

const ZONE = hostTimeZone()
const NOW = Date.UTC(2026, 9, 28, 12)
const STAMP = '[2026-09-30 Wed 12:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000a001'
const FERRY = '019b5a10-0000-7000-8000-00000000a002'
const PACK = '019b5a10-0000-7000-8000-00000000a003'
const TIDE = '019b5a10-0000-7000-8000-00000000a004'
const NOTES = '019b5a10-0000-7000-8000-00000000a005'
/** Two nodes of another member's, which the folder holds nothing of. */
const LACKED = '019b5a10-0000-7000-8000-00000000b001'
const OTHER = '019b5a10-0000-7000-8000-00000000b002'

const h = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const line = (id: string) => `* [[id:${id}][private node]]\n`
const TRIP_FILE = sharedFile(TRIP)

const WORKSPACE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  h(4, 'Pack', PACK) +
  h(4, 'Check the tide', TIDE) +
  h(3, 'Notes', NOTES)

let dir: string
let opened: Database[]
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-private-lines-'))
  opened = []
})
afterEach(() => {
  for (const db of opened) db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** An index of its own over `files`, as an open of the folder loads them. */
function loaded(files: ReadonlyMap<string, string>): Database {
  const db = openDatabase(join(dir, `index-${opened.length}`))
  opened.push(db)
  loadWorkspace(db, joinFolder(files).text, { zone: ZONE, now: NOW })
  return db
}

/** The folder's files with "Trip plan" shared, its own file changed by `change`. */
function folder(change: (text: string) => string = (text) => text): Map<string, string> {
  const db = loaded(splitText(WORKSPACE, ZONE))
  moveHomeToShared({ db, requestOrgSync: () => {} }, TRIP)
  return edited(renderFolder(db).files, TRIP_FILE, change)
}

/** `files` with one of them changed, which has to change. */
function edited(files: ReadonlyMap<string, string>, path: string, change: (text: string) => string): Map<string, string> {
  return new Map([...files, [path, change(files.get(path) ?? '')]])
}

/** `text` with `line` put before the heading titled `title`. */
const before = (title: string, added: string) => (text: string) => {
  expect(text).toContain(`* ${title}\n`)
  return text.replace(`* ${title}\n`, `${added}* ${title}\n`)
}

const has = (db: Database, id: string): boolean => db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
const parentsOf = (db: Database, id: string): string[] =>
  db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id').pluck().all(id) as string[]

/** The list under `parent` as a person reads it: its rows and its private places together, a private one marked. */
const listOf = (db: Database, parent: string): string[] =>
  db
    .prepare(
      `SELECT name FROM (SELECT block_id AS name, position FROM placements WHERE parent_id = @parent
         UNION ALL SELECT 'private ' || block_id, position FROM private_places WHERE parent_id = @parent) ORDER BY position`,
    )
    .pluck()
    .all({ parent }) as string[]

/** What an index holds that a reload could leave otherwise than a load: every list in order, the blocks and the shared ones. */
const heldBy = (db: Database) => ({
  lists: Object.fromEntries(
    (db.prepare('SELECT parent_id FROM placements WHERE parent_id IS NOT NULL UNION SELECT parent_id FROM private_places').pluck().all() as string[]).map(
      (parent) => [parent, listOf(db, parent)],
    ),
  ),
  blocks: db.prepare('SELECT id, content FROM blocks ORDER BY id').raw().all(),
  shared: db.prepare('SELECT block_id, node_id FROM shared_blocks ORDER BY block_id').raw().all(),
  counts: listRowsKept(db),
})

describe('a load of a shared file with a line to a node the folder lacks', () => {
  it('keeps one private place where the line stands, and no block, no row counted and no Library entry', () => {
    const db = loaded(folder(before('Pack', line(LACKED))))
    expect(listOf(db, TRIP)).toEqual([FERRY, `private ${LACKED}`, PACK, TIDE])
    expect(privateUnder(db, TRIP).map((place) => place.block_id)).toEqual([LACKED])
    expect(has(db, LACKED)).toBe(false)
    expect(parentsOf(db, LACKED)).toEqual([])
    expect(db.prepare('SELECT rows FROM list_rows WHERE parent_id = ?').pluck().get(TRIP)).toBe(3)
    expect(listRowsApart(db)).toBe('')
  })

  it('keeps it under a row of the node, and in each list that holds the line', () => {
    const db = loaded(folder((text) => before('Pack', `*${line(LACKED)}${line(LACKED)}`)(text)))
    expect(listOf(db, FERRY)).toEqual([`private ${LACKED}`])
    expect(listOf(db, TRIP)).toEqual([FERRY, `private ${LACKED}`, PACK, TIDE])
  })

  it('gives the node its place where a text of the person’s own links it, since that link makes it a node', () => {
    const files = edited(folder(before('Pack', line(LACKED))), HOME_FILE, (text) =>
      text.replace('* Notes\n', `* Notes on [[id:${LACKED}][the camping list]]\n`),
    )
    const db = loaded(files)
    expect(has(db, LACKED)).toBe(true)
    expect(listOf(db, TRIP)).toEqual([FERRY, LACKED, PACK, TIDE])
    expect(parentsOf(db, LACKED)).toEqual([LIBRARY_BLOCK_ID, TRIP].sort())
    expect(db.prepare('SELECT COUNT(*) FROM private_places').pluck().get()).toBe(0)
  })
})

describe('a reload of a shared file with lines to nodes the folder lacks builds what a load builds', () => {
  const withLine = () => folder(before('Pack', line(LACKED)))
  const withNode = (text: string) => `${text}${text.endsWith('\n') ? '' : '\n'}${h(1, 'Camping list', LACKED)}`
  const cases: Array<[what: string, from: () => Map<string, string>, path: string, change: (text: string) => string]> = [
    ['added', () => folder(), TRIP_FILE, before('Pack', line(LACKED))],
    ['added beside another', withLine, TRIP_FILE, before('Pack', line(OTHER))],
    ['moved', withLine, TRIP_FILE, (text) => before('Check the tide', line(LACKED))(text.replace(line(LACKED), ''))],
    ['moved under a row', withLine, TRIP_FILE, (text) => before('Pack', `*${line(LACKED)}`)(text.replace(line(LACKED), ''))],
    ['removed', withLine, TRIP_FILE, (text) => text.replace(line(LACKED), '')],
    ['left alone, with a row retitled', withLine, TRIP_FILE, (text) => text.replace('* Pack\n', '* Pack the maps\n')],
    ['left alone, with a row added right after it', withLine, TRIP_FILE, before('Pack', h(1, 'Buy rope', '019b5a10-0000-7000-8000-00000000a009'))],
    ['left alone, with a row added at the end', withLine, TRIP_FILE, (text) => `${text}${h(1, 'Buy rope', '019b5a10-0000-7000-8000-00000000a009')}`],
    ['whose node a file of the person’s own brings', withLine, HOME_FILE, withNode],
    [
      'whose node a text of the person’s own links',
      withLine,
      HOME_FILE,
      (text) => text.replace('* Notes\n', `* Notes on [[id:${LACKED}][the camping list]]\n`),
    ],
    [
      'of a row that goes',
      () => folder(before('Pack', `*${line(LACKED)}`)),
      TRIP_FILE,
      (text) => text.replace(/^\* Book the ferry\n[\s\S]*?(?=^\* Pack\n)/mu, ''),
    ],
  ]
  it.each(cases)('a line %s', (_what, from, path, change) => {
    const files = from()
    const after = edited(files, path, change)
    expect(after.get(path)).not.toBe(files.get(path))
    const db = loaded(files)
    reloadByFiles(db, filesReload(files, after, { before: '', after: '' }), { now: NOW })
    expect(heldBy(db)).toEqual(heldBy(loaded(after)))
    expect(listRowsApart(db)).toBe('')
  })

  it('a node’s own heading gone leaves a private place where its line stands', () => {
    // As a save writes them: the node stands in two places, so the Library is its home and its heading is in a file of pages.
    const files = renderFolder(loaded(edited(folder(before('Pack', line(LACKED))), HOME_FILE, withNode))).files
    const [home] = [...files].find(([, text]) => text.includes(`:ID: ${LACKED}\n`)) ?? ['']
    expect(home).not.toBe(HOME_FILE)
    const heading = new RegExp(`^\\* Camping list\\n:PROPERTIES:\\n:ID: ${LACKED}\\n[\\s\\S]*?:END:\\n`, 'mu')
    expect(files.get(home)).toMatch(heading)
    const after = edited(files, home, (text) => text.replace(heading, ''))
    const db = loaded(files)
    expect(listOf(db, TRIP)).toEqual([FERRY, LACKED, PACK, TIDE])
    reloadByFiles(db, filesReload(files, after, { before: '', after: '' }), { now: NOW })
    expect(listOf(db, TRIP)).toEqual([FERRY, `private ${LACKED}`, PACK, TIDE])
    expect(heldBy(db)).toEqual(heldBy(loaded(after)))
  })
})
