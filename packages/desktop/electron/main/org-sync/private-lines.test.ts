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
import { createBlock, updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { movePlacement } from '../services/placement-edits.js'
import { dropPrivate, privateUnder, putPrivate } from '../services/private-places.js'
import { nodeText } from '../services/rows-clipboard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { renderFiles } from './file-scope.js'
import { loadWorkspace } from './load.js'
import { OrgWriter } from './org-writer.js'
import { reloadByFiles } from './reload-files.js'
import { loadSerializeData } from './serialize-data.js'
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

describe('a save of a shared file with private places', () => {
  it('writes each as its line where it stands, and a load and a save of that text write it again', () => {
    const files = folder((text) => `${before('Pack', `*${line(OTHER)}${line(LACKED)}`)(text)}${line(OTHER)}`)
    const rendered = renderFolder(loaded(files)).files
    expect(rendered.get(TRIP_FILE)).toBe(files.get(TRIP_FILE))
    expect(renderFolder(loaded(rendered)).files).toEqual(rendered)
  })

  it('leaves the lines out of what reads the model for anything but the files', () => {
    const db = loaded(folder(before('Pack', line(LACKED))))
    expect(loadSerializeData(db).children.get(TRIP)).toEqual([FERRY, LACKED, PACK, TIDE])
    const read = loadSerializeData(db, false)
    expect(read.children.get(TRIP)).toEqual([FERRY, PACK, TIDE])
    expect(read.blocks.has(LACKED)).toBe(false)
    const copied = nodeText({ db, requestOrgSync: () => {} }, TRIP)
    expect(copied).toContain('Pack')
    expect(copied).not.toContain(LACKED)
  })

  it('writes the line of a node whose block came with no home yet, and never its heading', () => {
    const db = loaded(folder(before('Pack', line(LACKED))))
    db.prepare("INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, 'Camping list', 1, 1)").run(LACKED)
    const text = renderFolder(db).files.get(TRIP_FILE)
    expect(text).toContain(`* [[id:${LACKED}][Camping list]]\n`)
    expect(text).not.toContain(`:ID: ${LACKED}`)
    expect(renderFiles(db, [TRIP_FILE])?.get(TRIP_FILE)).toBe(text)
  })

  it('writes the same text by what changed as it writes whole, after each change beside a line and of one', () => {
    const files = folder(before('Pack', line(LACKED)))
    const db = loaded(files)
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    const held = new Map<string, string>(renderFolder(db).files)
    const writer = new OrgWriter(db, null, (path) => held.get(path) ?? null)
    writer.install()
    const at = (id: string, parent = TRIP) =>
      db.prepare('SELECT position FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, parent) as string
    const placeOf = (id: string) => db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(id) as string
    const privateAt = () => privateUnder(db, TRIP)[0]?.position ?? ''
    /** What the writer saves for `change`, held to a whole render, and the trip's list as its file then reads. */
    const saved = (change: () => void): string[] => {
      change()
      const full = renderFolder(db).files
      for (const [path, text] of writer.render().files) {
        expect(text === null ? null : String(text), path).toBe(full.get(path) ?? null)
        if (text !== null) held.set(path, String(text))
      }
      expect(held.get(TRIP_FILE)).toBe(full.get(TRIP_FILE))
      return [...(full.get(TRIP_FILE) ?? '').matchAll(/^\* (.*)$/gmu)].map((match) => (match[1] ?? '').replace(/^\[\[id:([^\]]+)\].*$/u, '$1'))
    }
    const make = (content: string, named: { after: string } | { before: string }) => () => {
      createBlock(ctx, content, null, TRIP, '', named)
    }
    try {
      expect(
        saved(() => {
          updateBlock(ctx, PACK, 'Pack the maps', null)
        }),
      ).toEqual(['Book the ferry', LACKED, 'Pack the maps', 'Check the tide'])
      expect(saved(make('Above it', { after: at(FERRY) }))).toEqual(['Book the ferry', 'Above it', LACKED, 'Pack the maps', 'Check the tide'])
      expect(saved(make('Below it', { before: at(PACK) }))).toEqual(['Book the ferry', 'Above it', LACKED, 'Below it', 'Pack the maps', 'Check the tide'])
      expect(
        saved(() => {
          putPrivate(db, TRIP, LACKED, `${at(PACK)}V`)
        }),
      ).toEqual(['Book the ferry', 'Above it', 'Below it', 'Pack the maps', LACKED, 'Check the tide'])
      expect(
        saved(() => {
          putPrivate(db, TRIP, OTHER, `${privateAt()}V`)
        }),
      ).toEqual([...['Book the ferry', 'Above it', 'Below it', 'Pack the maps', LACKED, OTHER, 'Check the tide']])
      expect(
        saved(() => {
          movePlacement(ctx, placeOf(TIDE), FERRY, 'a0')
        }),
      ).toEqual(['Book the ferry', 'Above it', 'Below it', 'Pack the maps', LACKED, OTHER])
      expect(
        saved(() => {
          trashBlock(ctx, PACK)
        }),
      ).toEqual(['Book the ferry', 'Above it', 'Below it', LACKED, OTHER])
      expect(
        saved(() => {
          restoreBlock(ctx, PACK)
        }),
      ).toEqual(['Book the ferry', 'Above it', 'Below it', 'Pack the maps', LACKED, OTHER])
      expect(
        saved(() => {
          dropPrivate(db, TRIP, LACKED)
        }),
      ).toEqual(['Book the ferry', 'Above it', 'Below it', 'Pack the maps', OTHER])
    } finally {
      writer.uninstall()
    }
  })
})
