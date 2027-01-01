// A pin is a shortcut (docs/plans/network-1-people.md, 1b.1, points 5, 6 and 9; backlog #2245, answer 1): a node someone
// else shared that the person pinned and never placed stays out of their outline and out of their files. Its pin stays,
// written as a line that carries the node's title, and so does a link to it from a row of theirs (answer 2).
//
// Every name and every row is invented.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID, joinFolder, sharedFile, splitText } from '@aleph/org'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { setSharedRoom, type SharedRoom } from '../db/shared-rows.js'
import { renderFiles } from '../org-sync/file-scope.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderFolder } from '../org-sync/sync.js'
import { updateBlock } from './block-edits.js'
import { recentBlocks, searchBlocks } from './block-search.js'
import { getChildren, getChildUnder } from './child-rows.js'
import type { Ctx } from './context.js'
import { getPinnedBlocks, pinBlock, unpinBlock } from './favorites.js'
import { relabelOwnRows, writtenLabel } from './labels.js'
import { liveAmong } from './library-filing.js'
import { readChildrenWindow } from './list-window.js'
import { createPlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { restoreBlock, trashBlock } from './trash.js'
import { emptyTrash } from './trash-view.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { unplacedAmong, unplacedBlocks, unplacedNodes } from './shared-placed.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-12-30 Wed 09:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000b001'
const FERRY = '019b5a10-0000-7000-8000-00000000b002'
const MAPS = '019b5a10-0000-7000-8000-00000000b003'
const NOTES = '019b5a10-0000-7000-8000-00000000b004'
/** A node a row of the person's links to, whose heading the folder lacks: a load files it in the Library as a stub. */
const GARDEN = '019b5a10-0000-7000-8000-00000000b005'

const h = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

/** A trip plan under Home with a row and a row under it, and the person's Notes beside it, which link to a garden plan the folder lacks. */
const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  h(5, 'The harbour map', MAPS) +
  h(3, `Notes, with [[id:${GARDEN}][Garden plan]]`, NOTES)

/** The room of a node someone else shared with the person. */
const THEIRS: SharedRoom = {
  room: 'ab'.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2026-12-30T09:00:00.000Z',
  owner: 'cd'.repeat(32),
  theirs: true,
  stay: 1,
}

let dir: string
let db: Database
let ctx: Ctx

const placesOf = (id: string): string[] => db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(id) as string[]
/** The files of `files` whose text holds `needle`, by path. */
const holding = (files: ReadonlyMap<string, string>, needle: string): string[] => [...files].filter(([, text]) => text.includes(needle)).map(([path]) => path)

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-shared-placed-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('a node someone else shared, pinned and never placed', () => {
  beforeEach(() => {
    moveHomeToShared(ctx, TRIP, THEIRS)
    // Its place under Home goes, which leaves the Shared node as its home and no place: the node as it arrives from Network.
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOME_BLOCK_ID)
    pinBlock(ctx, TRIP)
  })

  it('`unplacedBlocks` names the node and each of its rows while no place holds it, and nothing once it is placed', () => {
    expect(unplacedBlocks(db)).toEqual(new Set([TRIP, FERRY, MAPS]))
    // It answers for the nodes it is handed: the trip, and not the notes, which Home holds.
    expect(unplacedAmong(db, [TRIP, NOTES])).toEqual(new Set([TRIP]))
    createPlacement(ctx, TRIP, NOTES, positionAfterLast(db, NOTES))
    expect(unplacedBlocks(db)).toEqual(new Set())
  })

  it('stays out of the outline’s lists and of search, and Favorites still lists it', () => {
    expect(placesOf(TRIP)).toEqual([FAVORITES_BLOCK_ID, SHARED_BLOCK_ID].sort())
    expect(unplacedNodes(db)).toEqual(new Set([TRIP]))
    expect(liveAmong(db, [TRIP, FERRY, MAPS])).toEqual(new Set())
    expect(searchBlocks(ctx, 'ferry').map(({ block }) => block.id)).toEqual([])
    expect(getPinnedBlocks(ctx).map(({ block }) => block.id)).toEqual([TRIP])
  })

  it('is found once it is placed, each of its rows with the shared node that holds it, and a row of the person’s own with none', () => {
    createPlacement(ctx, TRIP, NOTES, positionAfterLast(db, NOTES))
    const nodesOf = (query: string) => searchBlocks(ctx, query).map(({ block, sharedNode }) => [block.id, sharedNode])
    expect(nodesOf('ferry')).toContainEqual([FERRY, TRIP])
    expect(nodesOf('notes')).toContainEqual([NOTES, undefined])
    expect(recentBlocks(ctx).find(({ block }) => block.id === FERRY)?.sharedNode).toBe(TRIP)
  })

  it('offers no node called “Shared”, which is the Network page', () => {
    createPlacement(ctx, TRIP, NOTES, positionAfterLast(db, NOTES))
    updateBlock(ctx, MAPS, 'Shared taxi', null)
    db.prepare('UPDATE blocks SET updated_at = 9e12 WHERE id = ?').run(SHARED_BLOCK_ID)
    expect(searchBlocks(ctx, 'shared').map(({ block }) => block.id)).toEqual([MAPS])
    expect(recentBlocks(ctx).map(({ block }) => block.id)).not.toContain(SHARED_BLOCK_ID)
  })

  it('marks a pinned row and the Shared node’s row of a node someone else shared that isn’t placed, and neither once it is placed', () => {
    pinBlock(ctx, NOTES)
    /**
     * Each list's rows with their mark, by node: the pinned rows, the Shared node's, a window of the Shared node, and the
     * Shared node's row read alone, as a window reads a row whose facts changed (`readRows` in DataVersion.tsx).
     */
    const marks = () =>
      [
        getPinnedBlocks(ctx),
        getChildren(ctx, SHARED_BLOCK_ID),
        readChildrenWindow(ctx, { parentId: SHARED_BLOCK_ID, at: { index: 0 }, count: 10 }).rows,
        [getChildUnder(ctx, SHARED_BLOCK_ID, TRIP)].flatMap((row) => (row === null ? [] : [row])),
      ].map((rows) => rows.map((row) => [row.block.id, row.notPlaced === true]))
    expect(marks()).toEqual([
      [
        [TRIP, true],
        [NOTES, false],
      ],
      [[TRIP, true]],
      [[TRIP, true]],
      [[TRIP, true]],
    ])
    createPlacement(ctx, TRIP, NOTES, positionAfterLast(db, NOTES))
    expect(marks()).toEqual([
      [
        [TRIP, false],
        [NOTES, false],
      ],
      [[TRIP, false]],
      [[TRIP, false]],
      [[TRIP, false]],
    ])
  })

  it('is written as its pin’s line with its title, a link to it keeps its title too, and no file holds its heading or its rows', () => {
    updateBlock(ctx, NOTES, `Notes on [[id:${TRIP}][Trip plan]]`, null)
    const { files } = renderFolder(db)
    expect(files.get('favorites.org')).toContain(`[[id:${TRIP}][Trip plan]]`)
    expect(files.get('home.org')).toContain(`Notes on [[id:${TRIP}][Trip plan]]`)
    expect(files.has(sharedFile(TRIP))).toBe(false)
    for (const needle of [`:ID: ${TRIP}`, `:ID: ${FERRY}`, 'Book the ferry', 'The harbour map']) expect(holding(files, needle), needle).toEqual([])
    // Each file rendered alone, as a save by file renders it, writes what the whole render writes.
    for (const [path, text] of files) expect(renderFiles(db, [path])?.get(path) ?? null, path).toBe(text)
  })

  it('writes a pinned row of it as a link line with its text, and nothing of the row or what stands under it, once the node itself is unpinned', () => {
    // The window offers no pin of a row of a shared node, and the guard refuses one. A pin can still come from the files,
    // which a load reads as they stand, so the guard is lifted to make it.
    // The node's own pin goes first, so nothing but the row's pin reaches it.
    unpinBlock(ctx, TRIP)
    asSharing(db, () => pinBlock(ctx, FERRY))
    const { files } = renderFolder(db)
    expect(files.get('favorites.org')).toContain(`[[id:${FERRY}][Book the ferry]]`)
    for (const needle of [`:ID: ${FERRY}`, `:ID: ${MAPS}`, 'The harbour map']) expect(holding(files, needle), needle).toEqual([])
    for (const [path, text] of files) expect(renderFiles(db, [path])?.get(path) ?? null, path).toBe(text)
  })

  it('is a link line with its title in the trash file, under a row of the person’s sent to the Trash', () => {
    unpinBlock(ctx, TRIP)
    createPlacement(ctx, TRIP, NOTES, positionAfterLast(db, NOTES))
    trashBlock(ctx, NOTES)
    const { text } = renderTrash(db, renderFolder(db).written)
    expect(text).toContain(`[[id:${TRIP}][Trip plan]]`)
    for (const needle of [`:ID: ${TRIP}`, 'Book the ferry', 'The harbour map']) expect(text).not.toContain(needle)
  })

  it('is no row of the Trash when a row of the person’s that held its one place in the outline goes there, and outlives Empty trash', () => {
    // A node someone else shared never goes to the Trash (`settleTrashHeld`): the person's row takes its place there, the
    // node stays in Network with its rows, and deleting for good takes the person's row alone (docs/plans/network.md,
    // rule 20). Until 1b.3 the Trash held the node under the row, and Empty trash took the node and its rows.
    createPlacement(ctx, TRIP, NOTES, positionAfterLast(db, NOTES))
    trashBlock(ctx, NOTES)
    // The Trash holds the person's row alone: the node and its rows are no rows of it.
    expect(db.prepare('SELECT block_id FROM trash ORDER BY block_id').pluck().all()).toEqual([NOTES])
    expect(unplacedNodes(db)).toEqual(new Set([TRIP]))
    // Brought back, the row places the node again.
    restoreBlock(ctx, NOTES)
    expect(unplacedNodes(db)).toEqual(new Set())
    trashBlock(ctx, NOTES)
    emptyTrash(ctx)
    const kept = db.prepare('SELECT id FROM blocks WHERE id IN (?, ?, ?, ?) ORDER BY id').pluck().all(TRIP, FERRY, MAPS, NOTES)
    expect(kept).toEqual([TRIP, FERRY, MAPS].sort())
    expect(placesOf(TRIP)).toContain(SHARED_BLOCK_ID)
    expect(unplacedNodes(db)).toEqual(new Set([TRIP]))
  })
})

describe('a node someone else shared, adopted from a stub a load filed in the Library', () => {
  it('leaves the Library, which is no place of such a node, and no file holds its heading', () => {
    expect(placesOf(GARDEN)).toEqual([LIBRARY_BLOCK_ID])
    // The take brings its room first, then its home moves to the Shared node, as the document's applier and the sharing service do.
    setSharedRoom(db, GARDEN, THEIRS)
    moveHomeToShared(ctx, GARDEN)
    expect(placesOf(GARDEN)).toEqual([SHARED_BLOCK_ID])
    expect(unplacedNodes(db)).toEqual(new Set([GARDEN]))
    const { files } = renderFolder(db)
    expect(holding(files, `:ID: ${GARDEN}`)).toEqual([])
    expect(files.get('home.org')).toContain(`[[id:${GARDEN}][Garden plan]]`)
  })
})

describe('a rename of a node someone else shared, as its document brings it (#2281)', () => {
  const RENAMED = 'Trip plan, May'
  const WAY = '019b5a10-0000-7000-8000-00000000b006'
  const PACKING = '019b5a10-0000-7000-8000-00000000b007'
  const ABOUT = '019b5a10-0000-7000-8000-00000000b008'
  const link = (label: string) => `[[id:${TRIP}][${label}]]`
  const drawer = (id: string, extra: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
  /** The node names itself in a row, and has the other name it is renamed to. The person's Notes link to it and name it in a field, a trail starts at it, and a row names it in a field by the new name. */
  const NAMED =
    h(1, 'Root', ROOT_BLOCK_ID) +
    h(2, 'Home', HOME_BLOCK_ID) +
    `*** Trip plan\n${drawer(TRIP, `:ALIASES: "${RENAMED}"\n`)}` +
    h(4, `Book the ferry for ${link('Trip plan')}`, FERRY) +
    `*** Notes on ${link('Trip plan')}\n${drawer(NOTES, `:about: ${link('Trip plan')}\n`)}` +
    `*** A way there\n${drawer(WAY, `:KIND: trail\n:FROM: ${link('Trip plan')}\n:TO: [[id:${NOTES}][Notes]]\n`)}` +
    `*** Packing\n${drawer(PACKING, `:about: ${link(RENAMED)}\n`)}` +
    h(2, 'Properties', PROPERTIES_BLOCK_ID) +
    `*** about\n${drawer(ABOUT, ':TYPE: free\n')}`

  beforeEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
    dir = mkdtempSync(join(tmpdir(), 'aleph-shared-placed-'))
    db = openDatabase(dir)
    ctx = { db, requestOrgSync: () => {} }
    loadWorkspace(db, joinFolder(splitText(NAMED, ZONE)).text, { zone: ZONE })
    moveHomeToShared(ctx, TRIP, THEIRS)
  })

  const stored = (holder: string): string =>
    db
      .prepare('SELECT v.value FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?')
      .pluck()
      .get(holder) as string
  const valueId = (holder: string): string =>
    db.prepare('SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?').pluck().get(holder) as string
  const textOf = (id: string): string => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string

  it('relabels the person’s own mention, trail and values of it, and the mention in the node’s row, and none of its names', () => {
    // The Notes' field names the node by its name, so its label follows, stored empty; the Packing's is its own.
    expect([stored(NOTES), stored(PACKING)]).toEqual(['', RENAMED])
    const aliases = db.prepare('SELECT aliases FROM blocks WHERE id = ?').pluck().get(TRIP)
    // The projection's write, as `sharing/projection.ts` makes it.
    asSharing(db, () => updateBlock(ctx, TRIP, RENAMED, null, { labels: 'keep' }))
    const receipt = relabelOwnRows(db, TRIP, { content: 'Trip plan', kind: null }, { content: RENAMED, kind: null }, 1)

    expect(textOf(NOTES)).toBe(`Notes on ${link(RENAMED)}`)
    expect(db.prepare('SELECT from_label FROM block_trails WHERE block_id = ?').pluck().get(WAY)).toBe(RENAMED)
    // A value's label that follows is read from the node: it needs no write, and reads the new name.
    expect(stored(NOTES)).toBe('')
    expect(writtenLabel(db, valueId(NOTES))).toBe(RENAMED)
    // The Packing's label of its own is the new name now, so it follows from here on.
    expect(stored(PACKING)).toBe('')
    // The node's row that names it reads the new name too: its document holds the mention as the node's id alone,
    // which each computer labels from its own index (#2420). The node's other names are the members' and stay as they were.
    expect(textOf(FERRY)).toBe(`Book the ferry for ${link(RENAMED)}`)
    expect(db.prepare('SELECT aliases FROM blocks WHERE id = ?').pluck().get(TRIP)).toBe(aliases)
    expect(present(receipt).names).toBeNull()
    expect(
      present(receipt)
        .texts.map((t) => t.id)
        .sort(),
    ).toEqual([FERRY, NOTES].sort())
  })
})
