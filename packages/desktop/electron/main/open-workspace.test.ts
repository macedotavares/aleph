// Opening a workspace: each row of the launch table in
// docs/plans/p1-index-outlives-launch.md, At launch; and each row of the
// rules for the folder's copies in docs/plans/v2-self-contained-workspace.md.

import { describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DB_FILENAME, INDEX_VERSION, openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { syncWorkspace } from './org-sync/sync.js'
import { hashText, markIndexDirty, readOrgFileState, recordOrgFile } from './org-file-state.js'
import { openWorkspaceIndex, type OpenOptions } from './open-workspace.js'
import type { Ctx } from './services/context.js'
import { updateBlock } from './services/blocks.js'
import { trashBlock } from './services/trash.js'
import { WorkspaceCopies } from './workspace-files.js'

const NOTE = 'aa000000-0000-4000-a000-000000000001'
// Blocks the file doesn't hold, in the order their ids sort.
const GONE = 'b1000000-0000-4000-a000-000000000001'
const GONE_2 = 'b2000000-0000-4000-a000-000000000002'
const GONE_3 = 'b3000000-0000-4000-a000-000000000003'
const GONE_4 = 'b4000000-0000-4000-a000-000000000004'
const ORG = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2026-09-29 Tue 09:00]
:END:
** Home
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000008
:CREATED: [2026-09-29 Tue 09:00]
:END:
*** A note worth keeping
:PROPERTIES:
:ID: ${NOTE}
:CREATED: [2026-09-29 Tue 09:00]
:END:
`

function withDirs<T>(fn: (dir: string, org: string) => T): T {
  const root = mkdtempSync(join(tmpdir(), 'aleph-open-workspace-'))
  try {
    const org = join(root, 'notes.org')
    writeFileSync(org, ORG)
    return fn(join(root, 'index'), org)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/** Counts the loads, so a case can say whether the open ran one. */
function options(extra: Partial<OpenOptions> = {}): OpenOptions & { loads: () => number } {
  let loads = 0
  return {
    load: (db, content) => {
      loads += 1
      loadWorkspace(db, content)
    },
    build: 'build-1',
    loads: () => loads,
    ...extra,
  }
}

function open(dir: string, org: string, opts: OpenOptions): { db: Database; path: string } {
  const opened = openWorkspaceIndex(dir, org, opts)
  if (!opened.ok) throw opened.error
  return opened
}

const contentOf = (db: Database, id: string) =>
  db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined

/** A service context whose writes mark the index, as the session's does. */
const marking = (db: Database): Ctx => ({ db, requestOrgSync: () => markIndexDirty(db) })

/** The folder's copy `name`, as JSON. */
const copyOf = (org: string, name: string) =>
  JSON.parse(readFileSync(join(dirname(org), '.aleph', name), 'utf8')) as Record<string, unknown>
/** `value` as the folder's copy `name`, written by another Mac. */
const putCopy = (org: string, name: string, value: unknown) => {
  mkdirSync(join(dirname(org), '.aleph'), { recursive: true })
  writeFileSync(join(dirname(org), '.aleph', name), `${JSON.stringify(value)}\n`)
}
/** The copies written as a session's save and quit write them. */
const writeCopies = (db: Database, org: string, now?: number) => {
  const copies = new WorkspaceCopies(db, dirname(org))
  copies.writeTrash(now)
  copies.flushLayout(now)
}
const trash = (db: Database, id: string, at: number) =>
  db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(id, at)
const trashOf = (db: Database) => db.prepare('SELECT block_id, trashed_at FROM trash ORDER BY block_id').all()
const positionsOf = (db: Database) => db.prepare('SELECT node_id, x, y FROM graph_node_positions ORDER BY node_id').all()
const widthsOf = (db: Database) => db.prepare('SELECT block_id, path, width FROM asset_widths ORDER BY block_id, path').all()

describe('opening a workspace', () => {
  it('builds an index the first time, writes the file, and records it', () => {
    withDirs((dir, org) => {
      const opts = options()
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('rebuilt')
      expect(opts.loads()).toBe(1)
      expect(contentOf(db, NOTE)).toBe('A note worth keeping')
      expect(readOrgFileState(db)).toMatchObject({ dirty: false, build: 'build-1' })
      db.close()
    })
  })

  it('opens the index as it was when the file is as Aleph wrote it', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      const before = readFileSync(org, 'utf8')
      const opts = options()
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('kept')
      expect(opts.loads()).toBe(0)
      expect(contentOf(db, NOTE)).toBe('A note worth keeping')
      expect(readFileSync(org, 'utf8')).toBe(before)
      db.close()
    })
  })

  it('rebuilds from the file when it changed outside Aleph', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
      const opts = options()
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('rebuilt')
      expect(opts.loads()).toBe(1)
      expect(contentOf(db, NOTE)).toBe('Edited in Emacs')
      db.close()
    })
  })

  it('writes an edit the file lacks when Aleph stopped before its last write', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      updateBlock(marking(first), NOTE, 'Typed a second before the crash', null)
      first.close()
      const opts = options()
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('recovered')
      expect(opts.loads()).toBe(0)
      expect(readFileSync(org, 'utf8')).toContain('Typed a second before the crash')
      expect(readOrgFileState(db)?.dirty).toBe(false)
      db.close()
    })
  })

  it('lets the file win when both changed, and keeps the index’s version in the history first', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      updateBlock(marking(first), NOTE, 'Typed a second before the crash', null)
      first.close()
      writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
      const recorded: Array<[string, string]> = []
      const { db, path } = open(dir, org, options({ history: { record: (text, writer) => recorded.push([writer, text]) } }))
      expect(path).toBe('rebuilt')
      expect(contentOf(db, NOTE)).toBe('Edited in Emacs')
      // Aleph's version, then the file as found: no question, nothing aside.
      expect(recorded.map(([writer]) => writer)).toEqual(['aleph', 'outside'])
      expect(recorded[0]![1]).toContain('Typed a second before the crash')
      expect(recorded[1]![1]).toContain('Edited in Emacs')
      expect(readdirSync(dir).filter(f => f.endsWith('.org'))).toEqual([])
      db.close()
    })
  })

  it('loads a file changed outside Aleph while it was closed, as an edit made outside', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
      const recorded: string[] = []
      const { db, path } = open(dir, org, options({ history: { record: (_text, writer) => recorded.push(writer) } }))
      expect(path).toBe('rebuilt')
      expect(recorded).toEqual(['outside'])
      expect(contentOf(db, NOTE)).toBe('Edited in Emacs')
      expect(readOrgFileState(db)?.sha256).toBe(hashText(readFileSync(org, 'utf8')))
      db.close()
    })
  })

  it('loads the text it is given in place of the file’s, and writes the file only then', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      const merged = readFileSync(org, 'utf8').replace('A note worth keeping', 'Merged in Aleph')
      const { db, path } = open(dir, org, options({ rebuild: true, content: merged }))
      expect(path).toBe('rebuilt')
      expect(contentOf(db, NOTE)).toBe('Merged in Aleph')
      expect(readFileSync(org, 'utf8')).toContain('Merged in Aleph')
      db.close()
    })
  })

  it('rebuilds an index another build loaded, after writing what it held', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      updateBlock(marking(first), NOTE, 'Typed a second before the crash', null)
      first.close()
      const opts = options({ build: 'build-2' })
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('rebuilt')
      expect(opts.loads()).toBe(1)
      expect(contentOf(db, NOTE)).toBe('Typed a second before the crash')
      expect(readOrgFileState(db)?.build).toBe('build-2')
      db.close()
    })
  })

  it('rebuilds when asked, whatever the record says', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      const opts = options({ rebuild: true })
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('rebuilt')
      expect(opts.loads()).toBe(1)
      db.close()
    })
  })

  it('rebuilds an index with no record of the file', () => {
    withDirs((dir, org) => {
      const bare = openDatabase(dir)
      bare.close()
      const { db, path } = open(dir, org, options())
      expect(path).toBe('rebuilt')
      db.close()
    })
  })

  it('builds a corrupt index again from the file', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      writeFileSync(join(dir, DB_FILENAME), 'this is not a database, not any more')
      const { db, path } = open(dir, org, options())
      expect(path).toBe('rebuilt')
      expect(contentOf(db, NOTE)).toBe('A note worth keeping')
      db.close()
    })
  })

  it('keeps the trash list, positions and widths through a rebuild, and gives the folder their copies', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      trash(first, GONE, 7)
      first.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 10, 20, 0)').run(NOTE)
      first.prepare("INSERT INTO asset_widths (block_id, path, width, updated_at) VALUES (?, 'assets/a.png', 300, 0)").run(NOTE)
      first.close()
      const { db } = open(dir, org, options({ rebuild: true }))
      expect(trashOf(db)).toEqual([{ block_id: GONE, trashed_at: 7 }])
      expect(positionsOf(db)).toEqual([{ node_id: NOTE, x: 10, y: 20 }])
      expect(widthsOf(db)).toEqual([{ block_id: NOTE, path: 'assets/a.png', width: 300 }])
      // None had a file yet: the open wrote each.
      expect(copyOf(org, 'trash.json')).toEqual({ [GONE]: 7 })
      expect(copyOf(org, 'graph-positions.json')).toEqual({ [NOTE]: [10, 20] })
      expect(copyOf(org, 'image-widths.json')).toEqual({ [NOTE]: { 'assets/a.png': 300 } })
      db.close()
    })
  })

  // The windows key rows, and their collapse state, by placement (LR1: a
  // reload is a rebuild, and the rows stay mounted through it).
  it('keeps each placement’s id through a rebuild', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      const ids = first.prepare('SELECT block_id, parent_id, id FROM placements ORDER BY block_id').all()
      first.close()
      const { db } = open(dir, org, options({ rebuild: true }))
      expect(db.prepare('SELECT block_id, parent_id, id FROM placements ORDER BY block_id').all()).toEqual(ids)
      db.close()
    })
  })

  it('rebuilds an index at another version, keeping its trash list and graph positions', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      first.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 10, 20, 0)').run(NOTE)
      trash(first, GONE, 7)
      // As an index from before the baseline reads: its tables, version 0.
      first.pragma('user_version = 0')
      first.close()
      const opts = options()
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('rebuilt')
      expect(opts.loads()).toBe(1)
      expect(db.pragma('user_version', { simple: true })).toBe(INDEX_VERSION)
      expect(positionsOf(db)).toEqual([{ node_id: NOTE, x: 10, y: 20 }])
      expect(trashOf(db)).toEqual([{ block_id: GONE, trashed_at: 7 }])
      // And the folder has them, for an open with no index at all.
      expect(copyOf(org, 'trash.json')).toEqual({ [GONE]: 7 })
      expect(copyOf(org, 'graph-positions.json')).toEqual({ [NOTE]: [10, 20] })
      db.close()
    })
  })

  it('drops a trashed block with what hung under it, as a load of the file would', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      const ctx = marking(first)
      first.prepare(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES ('child-1', 'Under the note', NULL, 0, 0)",
      ).run()
      first.prepare(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES ('pl-child-1', 'child-1', ?, 'a0', 0)",
      ).run(NOTE)
      trashBlock(ctx, NOTE)
      const { text, written } = syncWorkspace(first, org)
      recordOrgFile(first, text, written, 'build-1')
      first.close()

      const { db, path } = open(dir, org, options())
      expect(path).toBe('kept')
      expect(contentOf(db, NOTE)).toBeUndefined()
      expect(contentOf(db, 'child-1')).toBeUndefined()
      // The trash list keeps it, by id and time: the Trash view reads it back
      // from history (TV1, docs/plans/trash-view.md).
      expect(db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([NOTE])
      expect(db.prepare('SELECT COUNT(*) FROM org_unwritten').pluck().get()).toBe(0)
      db.close()
    })
  })

  it("stops, and leaves the file and the old index alone, when the file won't load", () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      const written = readFileSync(org, 'utf8')
      const opened = openWorkspaceIndex(dir, org, options({
        rebuild: true,
        load: () => {
          throw new Error('the parser tripped')
        },
      }))
      expect(opened.ok).toBe(false)
      expect(readFileSync(org, 'utf8')).toBe(written)
      expect(existsSync(join(dir, `${DB_FILENAME}.new`))).toBe(false)
      const { db, path } = open(dir, org, options())
      expect(path).toBe('kept')
      expect(contentOf(db, NOTE)).toBe('A note worth keeping')
      db.close()
    })
  })

  it('stops when the file itself can’t be read', () => {
    withDirs((dir, org) => {
      expect(openWorkspaceIndex(dir, `${org}.gone`, options()).ok).toBe(false)
    })
  })
})

describe('the folder’s copies at an open (V2)', () => {
  it('as recorded: the index stands, and a copy the index moved ahead of is written', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      trash(first, GONE, 7)
      writeCopies(first, org)
      // Trashed a second before Aleph stopped: the copy lacks it.
      trash(first, GONE_2, 8)
      first.close()
      const { db, path } = open(dir, org, options())
      expect(path).toBe('kept')
      expect(trashOf(db)).toEqual([
        { block_id: GONE, trashed_at: 7 },
        { block_id: GONE_2, trashed_at: 8 },
      ])
      expect(copyOf(org, 'trash.json')).toEqual({ [GONE]: 7, [GONE_2]: 8 })
      db.close()
    })
  })

  it('changed outside since this Mac wrote it: the file wins, and the trash keeps this Mac’s newer entries', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      trash(first, GONE, 7)
      trash(first, GONE_2, 8)
      first.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 10, 20, 0)').run(NOTE)
      writeCopies(first, org, 100)
      // Trashed after that write, and never written.
      trash(first, GONE_3, 200)
      first.close()
      // Another Mac emptied GONE_2, trashed GONE_4, and moved the node.
      putCopy(org, 'trash.json', { [GONE]: 7, [GONE_4]: 50 })
      putCopy(org, 'graph-positions.json', { [NOTE]: [30, 40] })
      const { db, path } = open(dir, org, options())
      expect(path).toBe('kept')
      expect(trashOf(db)).toEqual([
        { block_id: GONE, trashed_at: 7 },
        { block_id: GONE_3, trashed_at: 200 },
        { block_id: GONE_4, trashed_at: 50 },
      ])
      expect(positionsOf(db)).toEqual([{ node_id: NOTE, x: 30, y: 40 }])
      expect(copyOf(org, 'trash.json')).toEqual({ [GONE]: 7, [GONE_3]: 200, [GONE_4]: 50 })
      db.close()
    })
  })

  it('never recorded, as on a new Mac or in a moved folder: a fresh index takes the copies, less what nothing holds', () => {
    withDirs((dir, org) => {
      putCopy(org, 'trash.json', { [GONE]: 7, [NOTE]: 9 })
      putCopy(org, 'graph-positions.json', { [NOTE]: [1, 2], [GONE_2]: [3, 4], 'tag:x': [5, 6] })
      putCopy(org, 'image-widths.json', {
        [NOTE]: { 'assets/a.png': 300 },
        [GONE]: { 'assets/b.png': 200 },
        [GONE_2]: { 'assets/c.png': 100 },
      })
      const { db, path } = open(dir, org, options())
      expect(path).toBe('rebuilt')
      // The file holds NOTE: its entry goes, and the note stays.
      expect(trashOf(db)).toEqual([{ block_id: GONE, trashed_at: 7 }])
      expect(contentOf(db, NOTE)).toBe('A note worth keeping')
      // Positions wait for the graph's own prune.
      expect(positionsOf(db)).toEqual([
        { node_id: NOTE, x: 1, y: 2 },
        { node_id: GONE_2, x: 3, y: 4 },
        { node_id: 'tag:x', x: 5, y: 6 },
      ])
      // A width goes with its block when neither the index nor the trash has it.
      expect(widthsOf(db)).toEqual([
        { block_id: NOTE, path: 'assets/a.png', width: 300 },
        { block_id: GONE, path: 'assets/b.png', width: 200 },
      ])
      expect(copyOf(org, 'trash.json')).toEqual({ [GONE]: 7 })
      expect(copyOf(org, 'image-widths.json')).toEqual({ [NOTE]: { 'assets/a.png': 300 }, [GONE]: { 'assets/b.png': 200 } })
      db.close()
    })
  })

  it('missing: the index stands, and the file is written again', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      trash(first, GONE, 7)
      writeCopies(first, org)
      first.close()
      rmSync(join(dirname(org), '.aleph', 'trash.json'))
      const { db, path } = open(dir, org, options())
      expect(path).toBe('kept')
      expect(trashOf(db)).toEqual([{ block_id: GONE, trashed_at: 7 }])
      expect(copyOf(org, 'trash.json')).toEqual({ [GONE]: 7 })
      db.close()
    })
  })

  it('unreadable: the index stands, the failure is logged, and the next write replaces it', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      withDirs((dir, org) => {
        const first = open(dir, org, options()).db
        trash(first, GONE, 7)
        writeCopies(first, org)
        first.close()
        const file = join(dirname(org), '.aleph', 'trash.json')
        writeFileSync(file, `{"${GONE}": 7,`)
        const { db } = open(dir, org, options())
        expect(trashOf(db)).toEqual([{ block_id: GONE, trashed_at: 7 }])
        expect(readFileSync(file, 'utf8')).toBe(`{"${GONE}": 7,`)
        expect(errors.mock.calls.some(call => String(call[0]).includes('trash.json'))).toBe(true)
        // The session's first save.
        writeCopies(db, org)
        expect(copyOf(org, 'trash.json')).toEqual({ [GONE]: 7 })
        db.close()
      })
    } finally {
      errors.mockRestore()
    }
  })

  it('a trash list changed outside for a block the index holds rebuilds it, and a block the file holds stays', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      putCopy(org, 'trash.json', { [NOTE]: 9 })
      const opts = options()
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('rebuilt')
      expect(opts.loads()).toBe(1)
      expect(trashOf(db)).toEqual([])
      expect(contentOf(db, NOTE)).toBe('A note worth keeping')
      expect(copyOf(org, 'trash.json')).toEqual({})
      db.close()
    })
  })

  it('reconciles at Rebuild Index and at a reload, as at a launch', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      first.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 10, 20, 0)').run(NOTE)
      writeCopies(first, org)
      first.close()
      putCopy(org, 'graph-positions.json', { [NOTE]: [30, 40] })
      const rebuilt = open(dir, org, options({ rebuild: true })).db
      expect(positionsOf(rebuilt)).toEqual([{ node_id: NOTE, x: 30, y: 40 }])
      rebuilt.close()
      putCopy(org, 'graph-positions.json', { [NOTE]: [50, 60] })
      const merged = readFileSync(org, 'utf8').replace('A note worth keeping', 'Merged in Aleph')
      const reloaded = open(dir, org, options({ rebuild: true, content: merged })).db
      expect(positionsOf(reloaded)).toEqual([{ node_id: NOTE, x: 50, y: 60 }])
      reloaded.close()
    })
  })

  it('writes nothing into the folder for copies with nothing in them', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      open(dir, org, options({ rebuild: true })).db.close()
      expect(existsSync(join(dirname(org), '.aleph'))).toBe(false)
    })
  })
})
