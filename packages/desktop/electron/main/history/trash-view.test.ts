// The Trash view (TV1, docs/plans/trash-view.md): a trashed block's rows go
// at the next open, and the view reads them back from history; Restore
// brings the block back to the file; Delete for good forgets it; an empty
// node is left out, and duplicates from one place show as one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TrashProgress } from '@aleph/shared'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createBlock } from '../services/blocks.js'
import { createPlacement, getChildren } from '../services/placements.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { deleteForGood, emptyTrash, listTrashEntries } from '../services/trash-view.js'
import { setAssetWidth } from '../services/asset-widths.js'
import { pruneWorkspaceIndexes } from '../workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from '../workspace-session.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const GIT = fileURLToPath(new URL('../../../node_modules/dugite/git/bin/git', import.meta.url))
const HOME = '00000000-0000-0000-0000-000000000008'
// UUIDs, as the trash list's copy in the folder holds them (V2).
const NOTE = 'ae000000-0000-4000-a000-000000000001'
const CHILD = 'ae000000-0000-4000-a000-000000000002'
const OTHER = 'ae000000-0000-4000-a000-000000000003'
const h = (lvl: number, title: string, id: string) =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-08 Thu 09:00]\n:END:\n`
const ORG =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', HOME) +
  h(3, 'A note worth keeping', NOTE) +
  h(4, 'with a row under it', CHILD) +
  h(3, 'Another', OTHER)

let root: string
let org: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-trash-view-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  org = join(root, 'workspace', 'notes.org')
  writeFileSync(org, ORG)
})

afterEach(() => {
  session?.close()
  session = null
  rmSync(root, { recursive: true, force: true })
})

function start(): WorkspaceSession {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, undefined, undefined, GIT)
  s.open({ path: org, dir: join(root, 'workspace'), status: 'ready' })
  session = s
  return s
}

/** Close, committing what is pending, and open again: the trashed rows go. */
function relaunch(): WorkspaceSession {
  session?.close()
  session = null
  return start()
}

describe('the Trash view', () => {
  it('reads a trashed block back from history after a relaunch, and restores it', async () => {
    let s = start()
    trashBlock(s.getCtx()!, NOTE)
    s.flush()
    expect(readFileSync(org, 'utf8')).not.toContain(NOTE)
    s = relaunch()
    const ctx = s.getCtx()!
    expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(NOTE)).toBeUndefined()

    // The read says how far it is, for the view's line (third look, 2026-10-09).
    const progress: TrashProgress[] = []
    const entries = await listTrashEntries(ctx, p => progress.push(p))
    expect(progress).toEqual([
      { done: 0, total: 1 },
      { done: 1, total: 1 },
    ])
    expect(entries).toHaveLength(1)
    expect(entries[0]!.ids).toEqual([NOTE])
    expect(entries[0]!.entry?.block.content).toBe('A note worth keeping')
    expect(entries[0]!.entry?.ancestors.map(a => a.blockId)).toContain(HOME)
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])

    // The list keeps an id the index no longer holds: no foreign key (v44).
    expect(ctx.db.prepare("SELECT sql FROM sqlite_master WHERE name = 'trash'").pluck().get()).not.toMatch(/REFERENCES/)
    restoreBlock(ctx, NOTE)
    s.flush()
    const text = readFileSync(org, 'utf8')
    expect(text).toContain(`:ID: ${NOTE}`)
    expect(text).toContain(`:ID: ${CHILD}`)
    expect(text.indexOf(NOTE)).toBeLessThan(text.indexOf(OTHER))
  })

  it('forgets a block deleted for good, and empties', async () => {
    let s = start()
    trashBlock(s.getCtx()!, NOTE)
    trashBlock(s.getCtx()!, OTHER)
    s.flush()
    s = relaunch()
    const ctx = s.getCtx()!
    expect((await listTrashEntries(ctx)).map(e => e.ids[0])).toEqual([OTHER, NOTE])
    deleteForGood(ctx, [NOTE])
    expect((await listTrashEntries(ctx)).map(e => e.ids[0])).toEqual([OTHER])
    expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id IN (?, ?)').get(NOTE, CHILD)).toBeUndefined()
    emptyTrash(ctx)
    expect(await listTrashEntries(ctx)).toEqual([])
  })

  it("lists a trashed block's rows under it, for the view to open", () => {
    const s = start()
    const ctx = s.getCtx()!
    trashBlock(ctx, NOTE)
    expect(getChildren(ctx, HOME).map(c => c.block.id)).not.toContain(NOTE)
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])
  })

  it('leaves out a row with nothing to show, which Empty trash still takes', async () => {
    const s = start()
    const ctx = s.getCtx()!
    // A block no version holds: a field's own value block, trashed when its
    // value went; and an id the file never had.
    ctx.db.prepare("INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, '4', NULL, 1, 1)").run('ae000000-0000-4000-a000-000000000077')
    const insert = ctx.db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)')
    insert.run('ae000000-0000-4000-a000-000000000077', Date.now())
    insert.run('ae000000-0000-4000-a000-000000000099', Date.now())
    trashBlock(ctx, OTHER)
    // The lost id counts as read, so the line reaches its total.
    const progress: TrashProgress[] = []
    expect((await listTrashEntries(ctx, p => progress.push(p))).map(e => e.ids[0])).toEqual([OTHER])
    expect(progress).toEqual([
      { done: 0, total: 1 },
      { done: 1, total: 1 },
    ])
    // Known lost: the next listing reads nothing back.
    expect(await listTrashEntries(ctx, p => progress.push(p))).toHaveLength(1)
    expect(progress).toHaveLength(2)
    emptyTrash(ctx)
    expect(await listTrashEntries(ctx)).toEqual([])
    expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
  })

  // 2026-10-15, 00:01: a trashed row held a place of twelve Library nodes,
  // read back from history with it, and Empty trash took every row under
  // them (TASKS.md, Org file & data integrity). A node with a place
  // elsewhere is not the trashed block's, and nor is anything under it.
  it("Delete for good keeps the rows of a node the trashed block only held a place of", () => {
    const s = start()
    const ctx = s.getCtx()!
    const holder = createBlock(ctx, 'testing', null, HOME, 'zz')
    createPlacement(ctx, NOTE, holder.block.id, 'a0', true)
    trashBlock(ctx, holder.block.id)
    deleteForGood(ctx, [holder.block.id])
    expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(holder.block.id)).toBeUndefined()
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])
    s.flush()
    expect(readFileSync(org, 'utf8')).toContain(`:ID: ${CHILD}`)
  })

  it('Empty trash keeps them too once the trashed row is read back from history', async () => {
    let s = start()
    let ctx = s.getCtx()!
    const holder = createBlock(ctx, 'testing', null, HOME, 'zz')
    createPlacement(ctx, NOTE, holder.block.id, 'a0', true)
    // A version holds the row with its place of the note; the next trashes it.
    s = relaunch()
    ctx = s.getCtx()!
    trashBlock(ctx, holder.block.id)
    s = relaunch()
    ctx = s.getCtx()!
    expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(holder.block.id)).toBeUndefined()
    const entries = await listTrashEntries(ctx)
    expect(entries.map(e => e.ids[0])).toEqual([holder.block.id])
    // Read back with the place it held, for the view to open.
    expect(getChildren(ctx, holder.block.id).map(c => c.block.id)).toEqual([NOTE])
    emptyTrash(ctx)
    expect(await listTrashEntries(ctx)).toEqual([])
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])
    s.flush()
    const text = readFileSync(org, 'utf8')
    expect(text).toContain(`:ID: ${NOTE}`)
    expect(text).toContain(`:ID: ${CHILD}`)
  })

  // V2: the folder carries the list. A workspace that left the recents lost
  // its index and kept its history; opened again, its Trash is the list in
  // the folder's `.aleph/trash.json`.
  it('lists, restores and empties from the folder’s trash list, in a fresh index', async () => {
    let s = start()
    trashBlock(s.getCtx()!, NOTE)
    trashBlock(s.getCtx()!, OTHER)
    s.flush()
    const copy = join(root, 'workspace', '.aleph', 'trash.json')
    expect(Object.keys(JSON.parse(readFileSync(copy, 'utf8')) as object).sort()).toEqual([NOTE, OTHER])
    session?.close()
    session = null
    pruneWorkspaceIndexes(join(root, 'app'), [])
    s = start()
    const ctx = s.getCtx()!
    expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id IN (?, ?)').get(NOTE, OTHER)).toBeUndefined()
    expect((await listTrashEntries(ctx)).map(e => e.ids[0]).sort()).toEqual([NOTE, OTHER])
    restoreBlock(ctx, NOTE)
    emptyTrash(ctx)
    s.flush()
    expect(await listTrashEntries(ctx)).toEqual([])
    const text = readFileSync(org, 'utf8')
    expect(text).toContain(`:ID: ${NOTE}`)
    expect(text).toContain(`:ID: ${CHILD}`)
    expect(text).not.toContain(`:ID: ${OTHER}`)
    expect(JSON.parse(readFileSync(copy, 'utf8'))).toEqual({})
  })

  it('takes the widths of what Delete for good and Empty trash delete', () => {
    let s = start()
    let ctx = s.getCtx()!
    setAssetWidth(ctx, NOTE, 'assets/a.png', 300)
    setAssetWidth(ctx, OTHER, 'assets/b.png', 200)
    trashBlock(ctx, NOTE)
    trashBlock(ctx, OTHER)
    s = relaunch()
    ctx = s.getCtx()!
    const widths = () => ctx.db.prepare('SELECT block_id FROM asset_widths ORDER BY 1').pluck().all()
    // In the trash, each keeps its width for a restore.
    expect(widths()).toEqual([NOTE, OTHER])
    deleteForGood(ctx, [NOTE])
    expect(widths()).toEqual([OTHER])
    emptyTrash(ctx)
    expect(widths()).toEqual([])
  })

  it('leaves an empty node out, and shows duplicates from one place as one', async () => {
    const s = start()
    const ctx = s.getCtx()!
    const empty = createBlock(ctx, '', null, HOME, 'zz')
    const a = createBlock(ctx, 'Call Ana', null, HOME, 'zza')
    const b = createBlock(ctx, 'Call Ana', null, HOME, 'zzb')
    trashBlock(ctx, empty.block.id)
    trashBlock(ctx, a.block.id)
    trashBlock(ctx, b.block.id)
    const entries = await listTrashEntries(ctx)
    expect(entries).toHaveLength(1)
    expect(entries[0]!.ids.sort()).toEqual([a.block.id, b.block.id].sort())
  })
})
