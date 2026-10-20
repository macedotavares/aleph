// The workspace's copies in `.aleph/` (V2, docs/plans/v2-self-contained-workspace.md):
// each file's shape read back, what a read leaves out, the text, the write;
// and the session's writes, which reconcile a file changed outside first.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { setAssetWidth } from './services/asset-widths.js'
import { saveGraphPositions } from './services/graph.js'
import { trashBlock } from './services/trash.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import {
  addToTrashFile,
  POSITIONS,
  readCopy,
  readRecords,
  TRASH,
  WIDTHS,
  WorkspaceCopies,
  writeCopyText,
  type Copy,
} from './workspace-files.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const A = 'aa000000-0000-4000-a000-000000000001'
const B = 'bb000000-0000-4000-a000-000000000002'
const C = 'cc000000-0000-4000-a000-000000000003'
const D = 'dd000000-0000-4000-a000-000000000004'
const E = 'ee000000-0000-4000-a000-000000000005'
const HOME = '00000000-0000-0000-0000-000000000008'
const h = (lvl: number, title: string, id: string) =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-20 Tue 09:00]\n:END:\n`
const ORG = h(1, 'Root', '00000000-0000-0000-0000-000000000001') + h(2, 'Home', HOME) + h(3, 'A', A) + h(3, 'B', B) + h(3, 'E', E)

let root: string
const dbs: Database[] = []
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-workspace-files-'))
})

afterEach(() => {
  session?.close()
  session = null
  for (const db of dbs.splice(0)) if (db.open) db.close()
  rmSync(root, { recursive: true, force: true })
  vi.restoreAllMocks()
})

const fileOf = (name: string) => join(root, '.aleph', name)
const put = (name: string, text: string) => {
  mkdirSync(join(root, '.aleph'), { recursive: true })
  writeFileSync(fileOf(name), text)
}
const read = <R>(copy: Copy<R>) => readCopy(root, copy, 5)
const json = (name: string) => JSON.parse(readFileSync(fileOf(name), 'utf8')) as Record<string, unknown>

/** An index of ORG, the workspace folder being `root`. */
function index(): Database {
  const db = openDatabase(join(root, 'index'))
  loadWorkspace(db, ORG)
  dbs.push(db)
  return db
}
const trash = (db: Database, id: string, at: number) =>
  db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(id, at)
const trashList = (db: Database) =>
  db.prepare('SELECT block_id FROM trash ORDER BY block_id').pluck().all() as string[]

describe('the copies’ files', () => {
  it('reads each shape back from the text it writes', () => {
    writeCopyText(root, TRASH.name, TRASH.render([{ block_id: B, trashed_at: 2 }, { block_id: A, trashed_at: 1 }]))
    expect(read(TRASH)).toMatchObject({
      kind: 'read',
      rows: [
        { block_id: A, trashed_at: 1 },
        { block_id: B, trashed_at: 2 },
      ],
    })
    writeCopyText(
      root,
      POSITIONS.name,
      POSITIONS.render([
        { node_id: A, x: 10, y: -20, updated_at: 1 },
        { node_id: 'tag:person', x: 3, y: 4, updated_at: 1 },
      ]),
    )
    // A read's rows take the time of the read.
    expect(read(POSITIONS)).toMatchObject({
      kind: 'read',
      rows: [
        { node_id: A, x: 10, y: -20, updated_at: 5 },
        { node_id: 'tag:person', x: 3, y: 4, updated_at: 5 },
      ],
    })
    writeCopyText(
      root,
      WIDTHS.name,
      WIDTHS.render([
        { block_id: A, path: 'assets/shot.png', width: 320, updated_at: 1 },
        { block_id: A, path: 'assets/other.png', width: 200, updated_at: 1 },
        { block_id: B, path: 'assets/b.png', width: 90, updated_at: 1 },
      ]),
    )
    expect(read(WIDTHS)).toMatchObject({
      kind: 'read',
      rows: [
        { block_id: A, path: 'assets/other.png', width: 200, updated_at: 5 },
        { block_id: A, path: 'assets/shot.png', width: 320, updated_at: 5 },
        { block_id: B, path: 'assets/b.png', width: 90, updated_at: 5 },
      ],
    })
  })

  it('writes stable text: sorted by key, one key a line, positions in whole pixels', () => {
    const rows = [
      { block_id: B, trashed_at: 2 },
      { block_id: A, trashed_at: 1 },
    ]
    expect(TRASH.render(rows)).toBe(`{\n  "${A}": 1,\n  "${B}": 2\n}\n`)
    expect(TRASH.render([...rows].reverse())).toBe(TRASH.render(rows))
    expect(
      POSITIONS.render([
        { node_id: 'tag:zeta', x: 1.4, y: -2.6, updated_at: 0 },
        { node_id: A, x: -0.2, y: 3, updated_at: 0 },
      ]),
    ).toBe(`{\n  "${A}": [0, 3],\n  "tag:zeta": [1, -3]\n}\n`)
    expect(
      WIDTHS.render([
        { block_id: A, path: 'assets/b.png', width: 200, updated_at: 0 },
        { block_id: A, path: 'assets/a.png', width: 320.4, updated_at: 0 },
      ]),
    ).toBe(`{\n  "${A}": {"assets/a.png": 320, "assets/b.png": 200}\n}\n`)
    expect(TRASH.render([])).toBe('{}\n')
  })

  it('leaves out what a file can’t hold: ids that aren’t UUIDs, numbers that aren’t finite, anchors in the trash', () => {
    put(TRASH.name, `{"${A}": 1, "not-a-uuid": 2, "${B}": 1e999, "${HOME}": 3, "${C}": "4"}`)
    expect(read(TRASH)).toMatchObject({ kind: 'read', rows: [{ block_id: A, trashed_at: 1 }] })
    put(POSITIONS.name, `{"${A}": [1, 2], "tag:": [1, 2], "x": [1, 2], "${B}": [1], "${C}": [1, 1e999], "tag:t": [3, 4]}`)
    expect(read(POSITIONS)).toMatchObject({
      kind: 'read',
      rows: [
        { node_id: A, x: 1, y: 2 },
        { node_id: 'tag:t', x: 3, y: 4 },
      ],
    })
    put(WIDTHS.name, `{"${A}": {"assets/a.png": 300, "": 1, "assets/b.png": null}, "nope": {"assets/c.png": 3}, "${B}": 5}`)
    expect(read(WIDTHS)).toMatchObject({ kind: 'read', rows: [{ block_id: A, path: 'assets/a.png', width: 300 }] })
    // What a file can't hold is never written either.
    expect(TRASH.render([{ block_id: 'not-a-uuid', trashed_at: 1 }, { block_id: HOME, trashed_at: 1 }])).toBe('{}\n')
  })

  it('reads a missing file as missing, and a half-written or foreign one as unreadable', () => {
    expect(read(TRASH)).toEqual({ kind: 'missing' })
    put(TRASH.name, `{"${A}": 1,`)
    expect(read(TRASH).kind).toBe('unreadable')
    put(TRASH.name, '[1, 2]')
    expect(read(TRASH).kind).toBe('unreadable')
    // The settings' keys, none of which reads as a trash entry: another file's.
    put(TRASH.name, '{"name": "Notes", "emoji": "📓"}')
    expect(read(TRASH).kind).toBe('unreadable')
    put(TRASH.name, '{}\n')
    expect(read(TRASH)).toMatchObject({ kind: 'read', rows: [] })
  })

  it('writes through a temporary file renamed over the old one, and leaves nothing beside it', () => {
    writeCopyText(root, TRASH.name, '{}\n')
    writeCopyText(root, TRASH.name, TRASH.render([{ block_id: A, trashed_at: 1 }]))
    expect(readdirSync(join(root, '.aleph'))).toEqual([TRASH.name])
    expect(json(TRASH.name)).toEqual({ [A]: 1 })
    // A rename that fails takes its temporary file with it.
    mkdirSync(fileOf(WIDTHS.name))
    writeFileSync(join(fileOf(WIDTHS.name), 'in the way'), '')
    expect(() => writeCopyText(root, WIDTHS.name, '{}\n')).toThrow()
    expect(readdirSync(join(root, '.aleph')).sort()).toEqual([WIDTHS.name, TRASH.name].sort())
  })
})

describe('the session’s copies', () => {
  it('writes the trash list once it changed, and makes no file for an empty one', () => {
    const db = index()
    const copies = new WorkspaceCopies(db, root)
    copies.install()
    copies.writeTrash()
    expect(existsSync(fileOf(TRASH.name))).toBe(false)
    trash(db, D, 10)
    copies.writeTrash()
    expect(json(TRASH.name)).toEqual({ [D]: 10 })
    expect(readRecords(db).get(TRASH.name)?.sha256).toBe((read(TRASH) as { sha256: string }).sha256)
  })

  it('writes nothing when nothing changed', () => {
    const db = index()
    const copies = new WorkspaceCopies(db, root)
    copies.install()
    trash(db, D, 10)
    copies.writeTrash()
    rmSync(fileOf(TRASH.name))
    // Nothing heard since: no look at all.
    copies.writeTrash()
    expect(existsSync(fileOf(TRASH.name))).toBe(false)
    // A write that leaves the list as it was: compared, and nothing written.
    db.prepare('UPDATE trash SET trashed_at = trashed_at').run()
    copies.writeTrash()
    expect(existsSync(fileOf(TRASH.name))).toBe(false)
  })

  it('writes positions and widths a second after their last change, and at a flush', async () => {
    vi.useFakeTimers()
    try {
      const db = index()
      const copies = new WorkspaceCopies(db, root)
      copies.install()
      const position = db.prepare(
        'INSERT OR REPLACE INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, ?, ?, 0)',
      )
      position.run(A, 1, 2)
      await Promise.resolve()
      vi.advanceTimersByTime(600)
      // A second change restarts the wait.
      db.transaction(() => {
        position.run(A, 5, 6)
        position.run('tag:person', 7, 8)
      })()
      await Promise.resolve()
      vi.advanceTimersByTime(999)
      expect(existsSync(fileOf(POSITIONS.name))).toBe(false)
      vi.advanceTimersByTime(1)
      expect(json(POSITIONS.name)).toEqual({ [A]: [5, 6], 'tag:person': [7, 8] })

      db.prepare("INSERT INTO asset_widths (block_id, path, width, updated_at) VALUES (?, 'assets/a.png', 300, 0)").run(B)
      await Promise.resolve()
      // A flush writes it now, and the wait ends.
      copies.flushLayout()
      expect(json(WIDTHS.name)).toEqual({ [B]: { 'assets/a.png': 300 } })
      expect(vi.getTimerCount()).toBe(0)
      copies.close()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reconciles a trash list changed outside before writing: the file wins, with this Mac’s newer entries, and a block the index holds keeps its place', () => {
    const db = index()
    const copies = new WorkspaceCopies(db, root)
    copies.install()
    // E is trashed in this session, its rows held for undo.
    trash(db, E, 10)
    copies.writeTrash(100)
    // Another writer adds C, which this index doesn't hold, and B, which is
    // live here.
    put(TRASH.name, TRASH.render([{ block_id: E, trashed_at: 10 }, { block_id: C, trashed_at: 50 }, { block_id: B, trashed_at: 60 }]))
    trash(db, A, 200)
    copies.writeTrash(300)
    expect(trashList(db)).toEqual([A, C, E])
    expect(json(TRASH.name)).toEqual({ [A]: 200, [C]: 50, [E]: 10 })

    // Another writer empties C, and E, which this index still holds.
    put(TRASH.name, TRASH.render([{ block_id: A, trashed_at: 200 }]))
    trash(db, D, 400)
    copies.writeTrash(500)
    expect(trashList(db)).toEqual([A, D, E])
    expect(json(TRASH.name)).toEqual({ [A]: 200, [D]: 400, [E]: 10 })
  })

  it('replaces an unreadable file at its next write', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const db = index()
    const copies = new WorkspaceCopies(db, root)
    copies.install()
    put(TRASH.name, `{"${A}": 1,`)
    trash(db, D, 10)
    copies.writeTrash()
    expect(json(TRASH.name)).toEqual({ [D]: 10 })
  })

  it('stops hearing once closed', async () => {
    const db = index()
    const copies = new WorkspaceCopies(db, root)
    copies.install()
    copies.close()
    db.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 1, 2, 0)').run(A)
    await Promise.resolve()
    copies.flushLayout()
    expect(existsSync(fileOf(POSITIONS.name))).toBe(false)
    expect(db.prepare("SELECT COUNT(*) FROM sqlite_temp_master WHERE type = 'trigger'").pluck().get()).toBe(0)
  })
})

describe('a writer outside Aleph', () => {
  it('adds its entries to the trash list, making the file when there is none', () => {
    expect(addToTrashFile(root, [{ block_id: A, trashed_at: 1 }])).toBe(true)
    expect(addToTrashFile(root, [{ block_id: B, trashed_at: 2 }])).toBe(true)
    expect(json(TRASH.name)).toEqual({ [A]: 1, [B]: 2 })
  })

  it('leaves a list it can’t read as it is', () => {
    put(TRASH.name, `{"${A}": 1,`)
    expect(addToTrashFile(root, [{ block_id: B, trashed_at: 2 }])).toBe(false)
    expect(readFileSync(fileOf(TRASH.name), 'utf8')).toBe(`{"${A}": 1,`)
  })
})

describe('in a session', () => {
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
  async function until(check: () => boolean, ms = 4000): Promise<void> {
    const end = Date.now() + ms
    while (!check()) {
      if (Date.now() > end) throw new Error('timed out')
      await sleep(25)
    }
  }
  const ws = () => join(root, 'workspace')
  const org = () => join(ws(), 'notes.org')
  const copyIn = (name: string) => JSON.parse(readFileSync(join(ws(), '.aleph', name), 'utf8')) as unknown
  function start(): WorkspaceSession {
    mkdirSync(ws(), { recursive: true })
    if (!existsSync(org())) writeFileSync(org(), ORG)
    const s = createWorkspaceSession(join(root, 'app'), 'build-1')
    s.open({ path: org(), dir: ws(), status: 'ready' })
    session = s
    return s
  }

  it('writes the trash list with each save, and positions and widths a second after their change', async () => {
    const s = start()
    const ctx = s.getCtx()!
    trashBlock(ctx, E)
    saveGraphPositions(ctx, [{ nodeId: A, x: 1, y: 2 }])
    setAssetWidth(ctx, B, 'assets/b.png', 120)
    await until(() => existsSync(join(ws(), '.aleph', POSITIONS.name)) && existsSync(join(ws(), '.aleph', TRASH.name)))
    expect(Object.keys(copyIn(TRASH.name) as object)).toEqual([E])
    expect(copyIn(POSITIONS.name)).toEqual({ [A]: [1, 2] })
    expect(copyIn(WIDTHS.name)).toEqual({ [B]: { 'assets/b.png': 120 } })
  })

  it('writes positions and widths still waiting at quit', () => {
    const s = start()
    saveGraphPositions(s.getCtx()!, [{ nodeId: A, x: 3, y: 4 }])
    s.close()
    session = null
    expect(copyIn(POSITIONS.name)).toEqual({ [A]: [3, 4] })
  })

  it('reloads the trash list a writer outside Aleph added to, with the file it changed', async () => {
    const s = start()
    await sleep(250)
    // As `pnpm backlog` trashes B: its list first, then the file without it.
    addToTrashFile(ws(), [{ block_id: B, trashed_at: 5 }])
    const before = readFileSync(org(), 'utf8')
    const without = before.replace(/^\*\*\* B\n:PROPERTIES:\n[\s\S]*?:END:\n/m, '')
    expect(without).not.toBe(before)
    writeFileSync(org(), without)
    await until(() => s.getCtx()!.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(B) !== undefined)
    expect(s.getCtx()!.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(B)).toBeUndefined()
    expect(copyIn(TRASH.name)).toEqual({ [B]: 5 })
  })
})
