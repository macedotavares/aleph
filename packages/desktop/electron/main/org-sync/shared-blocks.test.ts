// The shared nodes' files and the index (docs/plans/shared-node.md, step
// 5): a load of a folder holding `shared/<id>.org` hangs each node under the
// Shared node and names its blocks in `shared_blocks`; a node whose home
// moves there is written in its own file from the next save; a link a shared
// row holds to a block the folder lacks makes no node (D10); and a workspace
// with no shared node loads and saves as it did.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_FILE, SHARED_BLOCK_ID, joinFolder, sharedFile, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { foundNodes, settleSharedNodes, writeManifests } from '../sharing/manifest.js'
import { renderFiles } from './file-scope.js'
import { stubLinksToGone } from './links-to-gone.js'
import { loadWorkspace } from './load.js'
import { fillSharedBlocks, sharedBlocksOf } from './shared-blocks.js'
import { renderFolder } from './sync.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-09-30 Wed 12:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000a001'
const FERRY = '019b5a10-0000-7000-8000-00000000a002'
const PACK = '019b5a10-0000-7000-8000-00000000a003'
const MAPS = '019b5a10-0000-7000-8000-00000000a004'
const NOTES = '019b5a10-0000-7000-8000-00000000a005'
const LIST = '019b5a10-0000-7000-8000-00000000a006'
const ELSEWHERE = '019b5a10-0000-7000-8000-00000000a0ff'

const h = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

/** A workspace with a trip plan under Home, three rows in it, and a row beside it; nothing shared. */
const PRIVATE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  h(4, `Pack [[id:${LIST}][Camping list]] and maps`, PACK) +
  h(5, 'The harbour map', MAPS) +
  h(3, 'Notes', NOTES) +
  h(3, 'Camping list', LIST)

let dir: string
let db: Database
let ctx: Ctx
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-shared-blocks-'))
  db = openDatabase(join(dir, 'index'))
  ctx = { db, requestOrgSync: () => {} }
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const load = (index: Database, files: ReadonlyMap<string, string>): void => {
  loadWorkspace(index, joinFolder(files).text, { zone: ZONE })
}
const shared = (index: Database): Record<string, string> =>
  Object.fromEntries(index.prepare('SELECT block_id, node_id FROM shared_blocks ORDER BY block_id').raw().all() as Array<[string, string]>)
const parentsOf = (index: Database, id: string): string[] =>
  index.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id').pluck().all(id) as string[]
const has = (index: Database, id: string): boolean => index.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined

describe('a workspace that shares nothing', () => {
  it('loads with no Shared node and no shared block, and renders the files it loaded', () => {
    load(db, splitText(PRIVATE, ZONE))
    expect(has(db, SHARED_BLOCK_ID)).toBe(false)
    expect(shared(db)).toEqual({})
    expect(db.prepare('SELECT COUNT(*) FROM shared_nodes').pluck().get()).toBe(0)
    expect(fillSharedBlocks(db)).toEqual({ joined: [], left: [] })
    const rendered = renderFolder(db).files
    expect([...rendered.keys()].filter((path) => path.startsWith('shared/'))).toEqual([])
    expect(rendered.get(HOME_FILE)).not.toContain('Shared')
    // And the files it renders load back to the same files.
    const again = openDatabase(join(dir, 'again'))
    try {
      load(again, rendered)
      expect(has(again, SHARED_BLOCK_ID)).toBe(false)
      expect(renderFolder(again).files).toEqual(rendered)
    } finally {
      again.close()
    }
  })
})

describe('a node whose home moves to the Shared node', () => {
  beforeEach(() => {
    load(db, splitText(PRIVATE, ZONE))
  })

  it('is written in its own file, with a link line where it stood, and names its blocks', () => {
    const joined = moveHomeToShared(ctx, TRIP)
    expect(joined.sort()).toEqual([TRIP, FERRY, PACK, MAPS].sort())
    expect(shared(db)).toEqual({ [TRIP]: TRIP, [FERRY]: TRIP, [PACK]: TRIP, [MAPS]: TRIP })
    expect(parentsOf(db, TRIP)).toEqual([SHARED_BLOCK_ID, HOME_BLOCK_ID].sort())
    expect(parentsOf(db, SHARED_BLOCK_ID)).toEqual([ROOT_BLOCK_ID])
    // One place in the outline: no clone, so the Library doesn't file it.
    expect(parentsOf(db, TRIP)).not.toContain(LIBRARY_BLOCK_ID)
    const { files, written } = renderFolder(db)
    const file = files.get(sharedFile(TRIP)) ?? ''
    expect(file.startsWith(`:PROPERTIES:\n:ID: ${TRIP}\n`)).toBe(true)
    expect(file).toContain('#+title: Trip plan')
    expect(file).toContain('* Book the ferry')
    expect(file).toContain('** The harbour map')
    const home = files.get(HOME_FILE) ?? ''
    expect(home).toContain(`* [[id:${TRIP}][Trip plan]]\n`)
    expect(home).not.toContain('Book the ferry')
    expect(home).not.toContain('* Shared')
    expect(written.has(SHARED_BLOCK_ID)).toBe(true)
    // The files alone give the same file, and a second share is refused.
    expect(renderFiles(db, [sharedFile(TRIP), HOME_FILE])).toEqual(
      new Map([
        [sharedFile(TRIP), file],
        [HOME_FILE, home],
      ]),
    )
    expect(() => moveHomeToShared(ctx, TRIP)).toThrow(/shared already/u)
    expect(() => moveHomeToShared(ctx, FERRY)).toThrow(/shared already/u)
  })

  it('loads back as the index holds it', () => {
    moveHomeToShared(ctx, TRIP)
    const files = renderFolder(db).files
    const again = openDatabase(join(dir, 'again'))
    try {
      load(again, files)
      expect(shared(again)).toEqual(shared(db))
      expect(parentsOf(again, TRIP)).toEqual(parentsOf(db, TRIP))
      expect(renderFolder(again).files).toEqual(files)
    } finally {
      again.close()
    }
  })

  it('keeps a row that lives elsewhere out of the shared blocks, as its file writes it a link line', () => {
    // The camping list lives under Home, and stands in the trip plan too.
    db.prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES ('p-list', ?, ?, 'zz', 1)").run(LIST, TRIP)
    moveHomeToShared(ctx, TRIP)
    expect(Object.keys(shared(db))).not.toContain(LIST)
    expect(renderFolder(db).files.get(sharedFile(TRIP))).toContain(`* [[id:${LIST}][Camping list]]\n`)
  })

  it('takes a second node in the order of the ids, whichever was shared first', () => {
    moveHomeToShared(ctx, NOTES)
    moveHomeToShared(ctx, TRIP)
    expect(db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid').pluck().all(SHARED_BLOCK_ID)).toEqual([TRIP, NOTES])
    expect(parentsOf(db, SHARED_BLOCK_ID)).toEqual([ROOT_BLOCK_ID])
  })

  it('writes a change to a shared row in the shared file alone', () => {
    moveHomeToShared(ctx, TRIP)
    const before = renderFolder(db).files
    updateBlock(ctx, FERRY, 'Book the early ferry', null)
    const after = renderFolder(db).files
    expect([...after].filter(([path, text]) => before.get(path) !== text).map(([path]) => path)).toEqual([sharedFile(TRIP)])
    expect(renderFiles(db, [sharedFile(TRIP)])?.get(sharedFile(TRIP))).toBe(after.get(sharedFile(TRIP)))
  })

  it('gives a file no node takes for a node that left the Shared node', () => {
    moveHomeToShared(ctx, TRIP)
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, SHARED_BLOCK_ID)
    expect(renderFiles(db, [sharedFile(TRIP)])).toEqual(new Map([[sharedFile(TRIP), null]]))
    expect(fillSharedBlocks(db).left.sort()).toEqual([TRIP, FERRY, PACK, MAPS].sort())
    const { files, written } = renderFolder(db)
    expect(files.has(sharedFile(TRIP))).toBe(false)
    // The Shared node, holding nothing, is left out of the files, for the next open to drop.
    expect(written.has(SHARED_BLOCK_ID)).toBe(false)
    expect(files.get(HOME_FILE)).toContain('** Book the ferry')
  })
})

describe('a link a shared row holds to a block the folder lacks (D10)', () => {
  const withLink = (): Map<string, string> => {
    const files = splitText(PRIVATE, ZONE)
    load(db, files)
    moveHomeToShared(ctx, TRIP)
    const out = new Map(renderFolder(db).files)
    out.set(sharedFile(TRIP), (out.get(sharedFile(TRIP)) ?? '').replace('* Book the ferry', `* Book the ferry with [[id:${ELSEWHERE}][Bea’s tickets]]`))
    return out
  }

  it('makes no node at a load, where the same link in a file of the member’s makes one in the Library', () => {
    const files = withLink()
    const again = openDatabase(join(dir, 'again'))
    const third = openDatabase(join(dir, 'third'))
    try {
      load(again, files)
      expect(has(again, ELSEWHERE)).toBe(false)
      expect(again.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(FERRY)).toBe(`Book the ferry with [[id:${ELSEWHERE}][Bea’s tickets]]`)
      // And none when the link's block goes for good, or a merge writes the row.
      expect(stubLinksToGone(again, 1, [ELSEWHERE], 'linked')).toEqual([])
      expect(stubLinksToGone(again, 1, [FERRY], 'linking')).toEqual([])
      expect(has(again, ELSEWHERE)).toBe(false)
      // The same link from a row of the member's own.
      files.set(HOME_FILE, (files.get(HOME_FILE) ?? '').replace('* Notes', `* Notes on [[id:${ELSEWHERE}][Bea’s tickets]]`))
      load(third, files)
      expect(parentsOf(third, ELSEWHERE)).toEqual([LIBRARY_BLOCK_ID])
    } finally {
      again.close()
      third.close()
    }
  })
})

describe('a link of the person’s own to a node someone else keeps private (#2436)', () => {
  const row = (label: string): string => `Notes on [[id:${ELSEWHERE}][${label}]]`
  const loadWith = (label: string): void => {
    load(db, splitText(PRIVATE.replace('* Notes', `* ${row(label)}`), ZONE))
  }

  it('makes no node at a load, nor when the link’s block goes for good or a merge writes the row, and keeps its words', () => {
    loadWith('private node')
    expect(has(db, ELSEWHERE)).toBe(false)
    expect(stubLinksToGone(db, 1, [ELSEWHERE], 'linked')).toEqual([])
    expect(stubLinksToGone(db, 1, [NOTES], 'linking')).toEqual([])
    expect(has(db, ELSEWHERE)).toBe(false)
    expect(db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTES)).toBe(row('private node'))
    expect(renderFolder(db).files.get(HOME_FILE)).toContain(row('private node'))
  })

  it('makes one under any other words, as a link to a node deleted for good does', () => {
    loadWith('Bea’s tickets')
    expect(parentsOf(db, ELSEWHERE)).toEqual([LIBRARY_BLOCK_ID])
  })
})

describe('the shared nodes an open lists', () => {
  it('gives each shared node a row, and its room as its manifest names it', () => {
    load(db, splitText(PRIVATE, ZONE))
    const folder = join(dir, 'folder')
    mkdirSync(join(folder, '.aleph', 'shared'), { recursive: true })
    settleSharedNodes(db, folder)
    expect(db.prepare('SELECT COUNT(*) FROM shared_nodes').pluck().get()).toBe(0)
    moveHomeToShared(ctx, TRIP)
    db.prepare('DELETE FROM shared_nodes').run()
    settleSharedNodes(db, folder)
    expect(db.prepare('SELECT * FROM shared_nodes').all()).toEqual([{ node_id: TRIP, role: null, state: 'found' }])
    expect(db.prepare('SELECT COUNT(*) FROM shared_rooms').pluck().get()).toBe(0)
    expect(foundNodes(db)).toEqual([])
    const facts = { v: 1, node: 'ab'.repeat(32), relay: 'wss://relay.example', opened_at: '2026-12-23T10:15:00Z' }
    // A manifest without a whole number for its stay is no manifest.
    for (const stay of [undefined, '2', 1.5, -1]) {
      writeFileSync(join(folder, '.aleph', 'shared', `${TRIP}.json`), JSON.stringify({ ...facts, stay }))
      settleSharedNodes(db, folder)
      expect(db.prepare('SELECT COUNT(*) FROM shared_rooms').pluck().get()).toBe(0)
    }
    writeFileSync(join(folder, '.aleph', 'shared', `${TRIP}.json`), JSON.stringify({ ...facts, stay: 2 }))
    settleSharedNodes(db, folder)
    expect(db.prepare('SELECT * FROM shared_rooms').all()).toEqual([
      { node_id: TRIP, room: 'ab'.repeat(32), relay: 'wss://relay.example', opened_at: '2026-12-23T10:15:00Z', owner: null, theirs: 0, stay: 2 },
    ])
    expect(db.prepare('SELECT state FROM shared_nodes WHERE node_id = ?').pluck().get(TRIP)).toBe('found')
    expect(foundNodes(db)).toEqual([{ node: TRIP, room: 'ab'.repeat(32), relay: 'wss://relay.example' }])
    // A manifest that doesn't read leaves the row as it is.
    writeFileSync(join(folder, '.aleph', 'shared', `${TRIP}.json`), '{ "v": 2 }')
    settleSharedNodes(db, folder)
    expect(db.prepare('SELECT relay FROM shared_rooms WHERE node_id = ?').pluck().get(TRIP)).toBe('wss://relay.example')
  })

  it('writes each manifest from its room where this computer writes the files, once, and never where another does', () => {
    load(db, splitText(PRIVATE, ZONE))
    const folder = join(dir, 'folder')
    const path = join(folder, '.aleph', 'shared', `${TRIP}.json`)
    // A folder that holds `home.org` is a workspace: a manifest is written into no other.
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'home.org'), '')
    moveHomeToShared(ctx, TRIP, { room: 'cd'.repeat(32), relay: 'wss://relay.example', openedAt: '2026-12-23T10:15:00Z', owner: null, theirs: false, stay: 0 })
    const written = new Set<string>()
    writeManifests(db, folder, false, written)
    expect(existsSync(path)).toBe(false)
    expect(written.size).toBe(0)
    writeManifests(db, folder, true, written)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      v: 1,
      node: 'cd'.repeat(32),
      relay: 'wss://relay.example',
      opened_at: '2026-12-23T10:15:00Z',
      stay: 0,
    })
    // The file is read no more once it holds the row.
    rmSync(path)
    writeManifests(db, folder, true, written)
    expect(existsSync(path)).toBe(false)
  })
})

describe('the blocks a shared node holds', () => {
  it('are read from the index as the writer cuts the files', () => {
    load(db, splitText(PRIVATE, ZONE))
    expect(sharedBlocksOf(db).size).toBe(0)
    moveHomeToShared(ctx, TRIP)
    expect([...sharedBlocksOf(db).keys()].sort()).toEqual([TRIP, FERRY, PACK, MAPS].sort())
  })
})
