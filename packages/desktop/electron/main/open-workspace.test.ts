// Opening a workspace: each row of the launch table in
// docs/plans/p1-index-outlives-launch.md, At launch.

import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DB_FILENAME, INDEX_VERSION, openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { syncWorkspace } from './org-sync/sync.js'
import { hashText, markIndexDirty, readOrgFileState, recordOrgFile } from './org-file-state.js'
import type { OutsideEditQuestion } from './outside-edit.js'
import { openWorkspaceIndex, type OpenOptions } from './open-workspace.js'
import type { Ctx } from './services/context.js'
import { updateBlock } from './services/blocks.js'
import { trashBlock } from './services/trash.js'

const NOTE = 'aa000000-0000-4000-a000-000000000001'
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

  it('lets the file win when both changed, and keeps the index’s version aside', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      updateBlock(marking(first), NOTE, 'Typed a second before the crash', null)
      first.close()
      writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
      const { db, path } = open(dir, org, options())
      expect(path).toBe('rebuilt')
      expect(contentOf(db, NOTE)).toBe('Edited in Emacs')
      const unsaved = readdirSync(dir).filter(f => f.startsWith('aleph-'))
      expect(unsaved).toHaveLength(1)
      expect(readFileSync(join(dir, unsaved[0]!), 'utf8')).toContain('Typed a second before the crash')
      db.close()
    })
  })

  it('asks before loading a file changed outside Aleph, saying whether Aleph holds edits', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      updateBlock(marking(first), NOTE, 'Typed a second before the crash', null)
      first.close()
      writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
      const asked: OutsideEditQuestion[] = []
      const { db, path } = open(dir, org, options({ askOutsideEdit: q => (asked.push(q), 'load') }))
      expect(asked).toHaveLength(1)
      expect(asked[0]).toMatchObject({ orgPath: org, unsaved: true })
      expect(path).toBe('rebuilt')
      expect(contentOf(db, NOTE)).toBe('Edited in Emacs')
      expect(existsSync(asked[0]!.keptAs.aleph)).toBe(true)
      db.close()
    })
  })

  it('keeps Aleph’s version over a file changed outside Aleph when asked to, and keeps the file’s aside', () => {
    withDirs((dir, org) => {
      open(dir, org, options()).db.close()
      writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
      const asked: OutsideEditQuestion[] = []
      const opts = options({ askOutsideEdit: q => (asked.push(q), 'keep') })
      const { db, path } = open(dir, org, opts)
      expect(asked[0]).toMatchObject({ unsaved: false })
      expect(path).toBe('recovered')
      expect(opts.loads()).toBe(0)
      expect(contentOf(db, NOTE)).toBe('A note worth keeping')
      expect(readFileSync(org, 'utf8')).toContain('A note worth keeping')
      expect(readFileSync(asked[0]!.keptAs.file, 'utf8')).toContain('Edited in Emacs')
      expect(readOrgFileState(db)?.sha256).toBe(hashText(readFileSync(org, 'utf8')))
      db.close()
    })
  })

  it('asks nothing when the file is as Aleph wrote it, or when asked to rebuild', () => {
    withDirs((dir, org) => {
      const ask = () => {
        throw new Error('asked')
      }
      open(dir, org, options()).db.close()
      open(dir, org, options({ askOutsideEdit: ask })).db.close()
      writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
      const { db, path } = open(dir, org, options({ askOutsideEdit: ask, rebuild: true }))
      expect(path).toBe('rebuilt')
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

  it('keeps the trash list and the graph’s node positions through a rebuild', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      first.prepare("INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 1.5, 2.5, 0)").run(NOTE)
      first.close()
      const { db } = open(dir, org, options({ rebuild: true }))
      expect(db.prepare('SELECT x FROM graph_node_positions WHERE node_id = ?').pluck().get(NOTE)).toBe(1.5)
      db.close()
    })
  })

  it('rebuilds an index at another version, keeping its trash list and graph positions', () => {
    withDirs((dir, org) => {
      const first = open(dir, org, options()).db
      first.prepare("INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 1.5, 2.5, 0)").run(NOTE)
      first.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 7)').run('gone-0000')
      // As an index from before the baseline reads: its tables, version 0.
      first.pragma('user_version = 0')
      first.close()
      const opts = options()
      const { db, path } = open(dir, org, opts)
      expect(path).toBe('rebuilt')
      expect(opts.loads()).toBe(1)
      expect(db.pragma('user_version', { simple: true })).toBe(INDEX_VERSION)
      expect(db.prepare('SELECT x FROM graph_node_positions WHERE node_id = ?').pluck().get(NOTE)).toBe(1.5)
      expect(db.prepare('SELECT trashed_at FROM trash WHERE block_id = ?').pluck().get('gone-0000')).toBe(7)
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
