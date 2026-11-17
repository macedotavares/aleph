// The Trash view (TV1, docs/plans/trash-view.md), from the index (EA4,
// docs/plans/ea4-trash-from-the-index.md): a trashed block keeps its rows
// across a relaunch, its trash file brings them to a fresh index, and the
// view lists them with no History; Restore brings the block back to the
// file; Delete for good forgets it; a block with nothing to show is left out
// and dropped at the next open; duplicates from one place show as one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFolderText, writeFolderText } from '../org-sync/test-support.js'
import { addPropertyValue, addTag, addTagProperty, createBlock, createPropertyDefinition, deleteTag, findOrCreateTagBlock, getBlockProperties } from './blocks.js'
import { countBlockMentions, createPlacement, getBlockReferences, getChildren } from './placements.js'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { dissolveLibraryNode } from './library-dissolve.js'
import { restoreBlock, trashBlock } from './trash.js'
import { deleteForGood, emptyTrash, readTrashWindows } from './trash-view.js'
import { setAssetWidth } from './asset-widths.js'
import { pruneWorkspaceIndexes } from '../workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from '../workspace-session.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const HOME = '00000000-0000-0000-0000-000000000008'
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
  writeFolderText(join(root, 'workspace'), ORG)
  org = join(root, 'workspace', 'home.org')
})

afterEach(() => {
  session?.close()
  session = null
  rmSync(root, { recursive: true, force: true })
})

/** A session with no History: the Trash never reads one. */
function start(): WorkspaceSession {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1')
  s.open({ path: org, dir: join(root, 'workspace'), status: 'ready' })
  session = s
  return s
}

/** Close, writing what is pending, and open again. */
function relaunch(): WorkspaceSession {
  session?.close()
  session = null
  return start()
}

const trashFile = () => join(root, 'workspace', '.aleph', 'trash.org')
const held = (s: WorkspaceSession, id: string) => s.getCtx()!.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined

describe('the Trash view', () => {
  it('lists a trashed block after a relaunch with its rows, from the index, and restores it', () => {
    let s = start()
    trashBlock(s.getCtx()!, NOTE)
    s.flush()
    expect(readFolderText(join(root, 'workspace'))).not.toContain(NOTE)
    expect(readFileSync(trashFile(), 'utf8')).toContain(`:ID: ${NOTE}`)
    s = relaunch()
    const ctx = s.getCtx()!
    // Held across the open, rows and all.
    expect(held(s, NOTE)).toBe(true)
    expect(held(s, CHILD)).toBe(true)

    const entries = readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows
    expect(entries).toHaveLength(1)
    expect(entries[0]!.ids).toEqual([NOTE])
    expect(entries[0]!.entry.block.content).toBe('A note worth keeping')
    expect(entries[0]!.entry.ancestors.map(a => a.blockId)).toContain(HOME)
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])

    // The list keeps an id the index no longer holds: no foreign key (v44).
    expect(ctx.db.prepare("SELECT sql FROM sqlite_master WHERE name = 'trash'").pluck().get()).not.toMatch(/REFERENCES/)
    restoreBlock(ctx, NOTE)
    s.flush()
    const text = readFolderText(join(root, 'workspace'))
    expect(text).toContain(`:ID: ${NOTE}`)
    expect(text).toContain(`:ID: ${CHILD}`)
    expect(text.indexOf(NOTE)).toBeLessThan(text.indexOf(OTHER))
    expect(readFileSync(trashFile(), 'utf8')).toBe('')
  })

  it('forgets a block deleted for good, and empties', () => {
    let s = start()
    trashBlock(s.getCtx()!, NOTE)
    trashBlock(s.getCtx()!, OTHER)
    s.flush()
    s = relaunch()
    const ctx = s.getCtx()!
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids[0])).toEqual([OTHER, NOTE])
    deleteForGood(ctx, [NOTE])
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids[0])).toEqual([OTHER])
    expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id IN (?, ?)').get(NOTE, CHILD)).toBeUndefined()
    expect(ctx.db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([OTHER])
    emptyTrash(ctx)
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows).toEqual([])
    s.flush()
    expect(readFileSync(trashFile(), 'utf8')).toBe('')
  })

  it('shows a tagged row deleted everywhere under the page it stood on, and Restore puts it back there, after a relaunch too', () => {
    let s = start()
    addTag(s.getCtx()!, NOTE, 'tarefa')
    dissolveLibraryNode(s.getCtx()!, NOTE, true)
    s.flush()
    s = relaunch()
    const ctx = s.getCtx()!
    const entry = readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.find(e => e.ids[0] === NOTE)!
    // The page it was deleted from, ahead of the Library that also held it.
    expect(entry.entry.ancestors.map(a => a.blockId)).toContain(HOME)
    expect(entry.entry.ancestors.map(a => a.blockId)).not.toContain(LIBRARY_BLOCK_ID)
    restoreBlock(ctx, NOTE)
    expect(getChildren(ctx, HOME).map(c => c.block.id)).toContain(NOTE)
  })

  it('names the Library as the place of a node whose only place it was', () => {
    const s = start()
    const ctx = s.getCtx()!
    addTag(ctx, NOTE, 'tarefa')
    // Keep plain copies leaves a copy on Home: the node keeps the Library alone.
    dissolveLibraryNode(ctx, NOTE)
    const entry = readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.find(e => e.ids[0] === NOTE)!
    expect(entry.entry.ancestors.map(a => a.blockId)).toContain(LIBRARY_BLOCK_ID)
  })

  it("lists a trashed block's rows under it, for the view to open", () => {
    const s = start()
    const ctx = s.getCtx()!
    trashBlock(ctx, NOTE)
    expect(getChildren(ctx, HOME).map(c => c.block.id)).not.toContain(NOTE)
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])
  })

  it('leaves out a block with nothing to show, which the next open drops', () => {
    let s = start()
    let ctx = s.getCtx()!
    // A block with no place: a field's own value block, trashed when its
    // value went; and an id the index never held.
    ctx.db.prepare("INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, '4', NULL, 1, 1)").run('ae000000-0000-4000-a000-000000000077')
    const insert = ctx.db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)')
    insert.run('ae000000-0000-4000-a000-000000000077', Date.now())
    insert.run('ae000000-0000-4000-a000-000000000099', Date.now())
    trashBlock(ctx, OTHER)
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids[0])).toEqual([OTHER])
    s = relaunch()
    ctx = s.getCtx()!
    expect(ctx.db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([OTHER])
    expect(held(s, 'ae000000-0000-4000-a000-000000000077')).toBe(false)
  })

  // 2026-10-15, 00:01: a trashed row held a place of twelve Library nodes,
  // and Empty trash took every row under them (TASKS.md, Org file & data
  // integrity). A node with a place elsewhere is not the trashed block's,
  // and nor is anything under it.
  it('Delete for good keeps the rows of a node the trashed block only held a place of', () => {
    const s = start()
    const ctx = s.getCtx()!
    const holder = createBlock(ctx, 'testing', null, HOME, 'zz')
    createPlacement(ctx, NOTE, holder.block.id, 'a0', true)
    trashBlock(ctx, holder.block.id)
    deleteForGood(ctx, [holder.block.id])
    expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(holder.block.id)).toBeUndefined()
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])
    s.flush()
    expect(readFolderText(join(root, 'workspace'))).toContain(`:ID: ${CHILD}`)
  })

  it('Empty trash keeps them too after a relaunch, the place it held kept as a placement line', () => {
    let s = start()
    let ctx = s.getCtx()!
    const holder = createBlock(ctx, 'testing', null, HOME, 'zz')
    createPlacement(ctx, NOTE, holder.block.id, 'a0', true)
    trashBlock(ctx, holder.block.id)
    s.flush()
    // The note lives in the org file; the trash file holds the place.
    expect(readFileSync(trashFile(), 'utf8')).toContain(`[[ref:${NOTE}]`)
    s = relaunch()
    ctx = s.getCtx()!
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids[0])).toEqual([holder.block.id])
    expect(getChildren(ctx, holder.block.id).map(c => c.block.id)).toEqual([NOTE])
    emptyTrash(ctx)
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows).toEqual([])
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])
    s.flush()
    const text = readFolderText(join(root, 'workspace'))
    expect(text).toContain(`:ID: ${NOTE}`)
    expect(text).toContain(`:ID: ${CHILD}`)
  })

  // V2, EA4: the folder carries the trash. A workspace that left the recents
  // lost its index; opened again, its Trash is the folder's `trash.org`.
  it('lists, restores and empties from the folder’s trash file, in a fresh index', () => {
    let s = start()
    trashBlock(s.getCtx()!, NOTE)
    trashBlock(s.getCtx()!, OTHER)
    s.flush()
    session?.close()
    session = null
    pruneWorkspaceIndexes(join(root, 'app'), [])
    s = start()
    const ctx = s.getCtx()!
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids[0]).sort()).toEqual([NOTE, OTHER])
    expect(getChildren(ctx, NOTE).map(c => c.block.id)).toEqual([CHILD])
    restoreBlock(ctx, NOTE)
    emptyTrash(ctx)
    s.flush()
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows).toEqual([])
    const text = readFolderText(join(root, 'workspace'))
    expect(text).toContain(`:ID: ${NOTE}`)
    expect(text).toContain(`:ID: ${CHILD}`)
    expect(text).not.toContain(`:ID: ${OTHER}`)
    expect(readFileSync(trashFile(), 'utf8')).toBe('')
    expect(existsSync(join(root, 'workspace', '.aleph', 'trash.json'))).toBe(false)
  })

  it('takes the widths of what Delete for good and Empty trash delete', () => {
    let s = start()
    let ctx = s.getCtx()!
    setAssetWidth(ctx, NOTE, 'assets/a.png', 300)
    setAssetWidth(ctx, CHILD, 'assets/c.png', 100)
    setAssetWidth(ctx, OTHER, 'assets/b.png', 200)
    trashBlock(ctx, NOTE)
    trashBlock(ctx, OTHER)
    s = relaunch()
    ctx = s.getCtx()!
    const widths = () => ctx.db.prepare('SELECT block_id FROM asset_widths ORDER BY 1').pluck().all()
    // In the trash, each keeps its width for a restore, the rows under it too.
    expect(widths()).toEqual([NOTE, CHILD, OTHER])
    deleteForGood(ctx, [NOTE])
    expect(widths()).toEqual([OTHER])
    emptyTrash(ctx)
    expect(widths()).toEqual([])
  })

  it('leaves an empty node out, and shows duplicates from one place as one', () => {
    const s = start()
    const ctx = s.getCtx()!
    const empty = createBlock(ctx, '', null, HOME, 'zz')
    const a = createBlock(ctx, 'Call Ana', null, HOME, 'zza')
    const b = createBlock(ctx, 'Call Ana', null, HOME, 'zzb')
    trashBlock(ctx, empty.block.id)
    trashBlock(ctx, a.block.id)
    trashBlock(ctx, b.block.id)
    const entries = readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows
    expect(entries).toHaveLength(1)
    expect(entries[0]!.ids.sort()).toEqual([a.block.id, b.block.id].sort())
  })

  it('lists a row trashed under a trashed one with it, and one under a live row of its own', () => {
    const s = start()
    const ctx = s.getCtx()!
    // CHILD goes first, then NOTE above it: CHILD is NOTE's, listed under it.
    trashBlock(ctx, CHILD)
    trashBlock(ctx, NOTE)
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids[0])).toEqual([NOTE])
    // A row under OTHER, which lives on: an entry of its own.
    const under = createBlock(ctx, 'under another', null, OTHER, 'a0')
    trashBlock(ctx, under.block.id)
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids[0])).toEqual([under.block.id, NOTE])
  })

  // 2026-10-22: deleting a tag put two fields it bound in the trash, listed
  // inside the tag, where Restore couldn't reach them.
  it('lists a field in the trash as an entry of its own, even under a trashed tag', () => {
    const s = start()
    const ctx = s.getCtx()!
    const tags = createBlock(ctx, 'a tag', null, HOME, 'zz')
    const field = createBlock(ctx, 'a field', null, HOME, 'zzz')
    ctx.db.prepare("INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?, 'text', 0, 0, 0)").run(field.block.id)
    createPlacement(ctx, field.block.id, tags.block.id, 'a0', true)
    trashBlock(ctx, field.block.id)
    trashBlock(ctx, tags.block.id)
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids[0])).toEqual([tags.block.id, field.block.id])
  })

  // 2026-10-22: deleting a tag put the fields its Fields bound in the trash.
  it('deleting a tag leaves the fields it binds, bound to the other tags, after a relaunch too', () => {
    let s = start()
    let ctx = s.getCtx()!
    const field = createPropertyDefinition(ctx, 'subject', 'free', false)
    for (const tag of ['kept', 'gone']) {
      findOrCreateTagBlock(ctx, tag, Date.now())
      addTagProperty(ctx, tag, field.id)
    }
    // A row that carried the tag, with a value in its field.
    const carrier = createBlock(ctx, 'Lunch notes', null, HOME, 'zz')
    addTag(ctx, carrier.block.id, 'gone')
    const subject = getBlockProperties(ctx, carrier.block.id).find(p => p.propertyId === field.id)!
    addPropertyValue(ctx, subject, 'Ana', null)
    const kept = () => getBlockProperties(ctx, carrier.block.id).find(p => p.propertyId === field.id)?.values.map(v => v.value)
    deleteTag(ctx, 'gone')
    const bound = () => ctx.db.prepare('SELECT tag FROM tag_properties WHERE property_id = ? ORDER BY tag').pluck().all(field.id)
    expect(bound()).toEqual(['kept'])
    expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(field.id)).toBeUndefined()
    // The row keeps the field and its value, as the delete's confirmation says.
    expect(kept()).toEqual(['Ana'])
    s = relaunch()
    ctx = s.getCtx()!
    expect(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.entry.block.content)).toEqual(['gone'])
    expect(bound()).toEqual(['kept'])
    expect(kept()).toEqual(['Ana'])
    expect(readFolderText(join(root, 'workspace'))).toContain(`:ID: ${field.id}`)
  })

  // A row inside a trashed block is the trash's: a search, References and a
  // reference count leave it out, after a relaunch as before it.
  it('holds the rows under a trashed block, and lets them go with a restore', () => {
    let s = start()
    let ctx = s.getCtx()!
    const held = () => ctx.db.prepare('SELECT block_id, root_id FROM trash WHERE root_id IS NOT NULL').all()
    trashBlock(ctx, NOTE)
    expect(held()).toEqual([{ block_id: CHILD, root_id: NOTE }])
    s = relaunch()
    ctx = s.getCtx()!
    expect(held()).toEqual([{ block_id: CHILD, root_id: NOTE }])
    restoreBlock(ctx, NOTE)
    expect(held()).toEqual([])
    expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
  })

  // The case EA4 settled (your answer of 2026-10-22, the thorough option): a
  // meeting's notes go to the trash, a row under them mentioning Ana. Until
  // EA4 the next open dropped the row; since, the trash holds it, and Ana's
  // References and count leave it out from the delete on.
  it('leaves a row the trash holds out of References and the reference count, across a relaunch', () => {
    let s = start()
    let ctx = s.getCtx()!
    const mentions = createBlock(ctx, `Lunch with [[id:${OTHER}][Another]]`, null, CHILD, 'a0')
    const listed = () => getBlockReferences(ctx, OTHER, 50, 0, 50, 0, 50, 0, null).mentionedIn.map(m => m.block.id)
    expect(countBlockMentions(ctx, OTHER)).toBe(1)
    expect(listed()).toEqual([mentions.block.id])
    trashBlock(ctx, NOTE)
    expect(countBlockMentions(ctx, OTHER)).toBe(0)
    expect(listed()).toEqual([])
    s = relaunch()
    ctx = s.getCtx()!
    expect(countBlockMentions(ctx, OTHER)).toBe(0)
    expect(listed()).toEqual([])
    restoreBlock(ctx, NOTE)
    expect(countBlockMentions(ctx, OTHER)).toBe(1)
  })
})
