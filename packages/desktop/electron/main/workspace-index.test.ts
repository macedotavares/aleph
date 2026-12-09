// Each workspace's index folder (P1, docs/plans/p1-index-outlives-launch.md).

import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone } from '@aleph/shared'
import { loadWorkspace } from './org-sync/load.js'
import { openWorkspaceIndex, writeWorkspaceFiles } from './open-workspace.js'
import { setAssetWidth } from './services/asset-widths.js'
import { writeGraphPositions } from './services/graph.js'
import { trashBlock } from './services/trash.js'
import { writeFolderText } from './org-sync/test-support.js'
import { WorkspaceCopies } from './workspace-files.js'
import { PlacesCopy, placesHere } from './graph-places.js'
import { pruneWorkspaceIndexes, workspaceIndexDir, workspaceKey } from './workspace-index.js'

function withRoot<T>(fn: (root: string) => T): T {
  const root = mkdtempSync(join(tmpdir(), 'aleph-workspace-index-'))
  try {
    return fn(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('a workspace’s index folder', () => {
  it('is one key for one folder, however the path reaches it', () => {
    withRoot(root => {
      const ws = join(root, 'Notes')
      mkdirSync(ws)
      symlinkSync(ws, join(root, 'Alias'))
      expect(workspaceKey(join(root, 'Alias'))).toBe(workspaceKey(ws))
      expect(workspaceKey(join(root, 'Other'))).not.toBe(workspaceKey(ws))
    })
  })

  it('names its folder in plain text', () => {
    withRoot(root => {
      const ws = join(root, 'Notes')
      mkdirSync(ws)
      writeFileSync(join(ws, 'home.org'), '')
      const dir = workspaceIndexDir(join(root, 'data'), ws)
      const note = JSON.parse(readFileSync(join(dir, 'workspace.json'), 'utf8')) as { dir: string }
      expect(note.dir).toContain('Notes')
    })
  })

  it('goes when its workspace leaves the recent list', () => {
    withRoot(root => {
      const data = join(root, 'data')
      const a = join(root, 'a')
      const b = join(root, 'b')
      const dirA = workspaceIndexDir(data, a)
      const dirB = workspaceIndexDir(data, b)
      pruneWorkspaceIndexes(data, [a])
      expect(existsSync(dirA)).toBe(true)
      expect(existsSync(dirB)).toBe(false)
    })
  })

  // V2: what a load can't rebuild has its copy in the workspace folder.
  it('leaves the trash, positions and widths to the folder when it goes', () => {
    withRoot(root => {
      const NOTE = 'aa000000-0000-4000-a000-000000000001'
      const KEPT = 'aa000000-0000-4000-a000-000000000002'
      const h = (lvl: number, title: string, id: string) =>
        `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-20 Tue 09:00]\n:END:\n`
      const data = join(root, 'data')
      const ws = join(root, 'Notes')
      mkdirSync(ws)
      writeFolderText(
        ws,
        h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
          h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
          h(3, 'A note', NOTE) +
          h(3, 'Another', KEPT),
      )
      const opts = { load: (db: Database, content: string, trash: string) => { loadWorkspace(db, content, { trash }) }, loadVersion: 'b', zone: hostTimeZone() }
      const open = () => {
        const opened = openWorkspaceIndex(workspaceIndexDir(data, ws), ws, opts)
        if (!opened.ok) throw opened.error
        return opened
      }
      const first = open().db
      const copies = new WorkspaceCopies(first, ws, undefined, heard => new PlacesCopy(first, ws, placesHere(() => first), heard))
      copies.install()
      const ctx = { db: first, requestOrgSync: () => {} }
      setAssetWidth(ctx, NOTE, 'assets/a.png', 300)
      writeGraphPositions(ctx, [[KEPT, 1, 2]])
      trashBlock(ctx, NOTE)
      writeWorkspaceFiles(first, ws, workspaceIndexDir(data, ws), 'b', Date.now(), new Map(), true)
      copies.close()
      first.close()

      pruneWorkspaceIndexes(data, [])
      const again = open()
      expect(again.path).toBe('rebuilt')
      expect(again.db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([NOTE])
      // With its rows, from the trash file (EA4).
      expect(again.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)).toBe('A note')
      expect(again.db.prepare('SELECT node_id, x, y FROM graph_node_positions').all()).toEqual([{ node_id: KEPT, x: 1, y: 2 }])
      expect(again.db.prepare('SELECT block_id, width FROM asset_widths').all()).toEqual([{ block_id: NOTE, width: 300 }])
      again.db.close()
    })
  })
})
