// Each workspace's index folder (P1, docs/plans/p1-index-outlives-launch.md).

import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DB_FILENAME, LEGACY_DB_FILENAME } from './db/index.js'
import { adoptLegacyIndex, migrateIndexDir, pruneWorkspaceIndexes, workspaceIndexDir, workspaceKey } from './workspace-index.js'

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

  it('names its folder and file in plain text', () => {
    withRoot(root => {
      const ws = join(root, 'Notes')
      mkdirSync(ws)
      writeFileSync(join(ws, 'Notes.org'), '')
      const dir = workspaceIndexDir(join(root, 'data'), ws, join(ws, 'Notes.org'))
      const note = JSON.parse(readFileSync(join(dir, 'workspace.json'), 'utf8'))
      expect(note.dir).toContain('Notes')
      expect(note.path).toContain('Notes.org')
    })
  })

  it('carries a bare file’s index over to its adopted folder’s key', () => {
    withRoot(root => {
      const data = join(root, 'data')
      const file = join(root, 'notes.org')
      // The index the file-keyed era left behind.
      const old = join(data, 'workspaces', workspaceKey(file))
      mkdirSync(old, { recursive: true })
      writeFileSync(join(old, DB_FILENAME), 'kept index')
      writeFileSync(join(old, 'vectors.db'), 'kept vectors')

      const ws = join(root, 'notes')
      mkdirSync(ws)
      migrateIndexDir(data, file, ws, join(ws, 'notes.org'))

      const now = join(data, 'workspaces', workspaceKey(ws))
      expect(readFileSync(join(now, DB_FILENAME), 'utf8')).toBe('kept index')
      expect(readFileSync(join(now, 'vectors.db'), 'utf8')).toBe('kept vectors')
      expect(existsSync(old)).toBe(false)
      expect(JSON.parse(readFileSync(join(now, 'workspace.json'), 'utf8')).path).toContain('notes.org')
    })
  })

  it('takes over the index every workspace shared, once', () => {
    withRoot(root => {
      const data = join(root, 'data')
      mkdirSync(data)
      writeFileSync(join(data, LEGACY_DB_FILENAME), 'old index')
      writeFileSync(join(data, `${LEGACY_DB_FILENAME}-wal`), 'old wal')
      const dir = workspaceIndexDir(data, join(root, 'notes'), join(root, 'notes', 'notes.org'))
      adoptLegacyIndex(data, dir)
      expect(readFileSync(join(dir, DB_FILENAME), 'utf8')).toBe('old index')
      expect(readFileSync(join(dir, `${DB_FILENAME}-wal`), 'utf8')).toBe('old wal')
      expect(existsSync(join(data, LEGACY_DB_FILENAME))).toBe(false)
    })
  })

  it('leaves an index in place when the folder has one', () => {
    withRoot(root => {
      const data = join(root, 'data')
      const dir = workspaceIndexDir(data, join(root, 'notes'), join(root, 'notes', 'notes.org'))
      writeFileSync(join(dir, DB_FILENAME), 'kept index')
      writeFileSync(join(data, LEGACY_DB_FILENAME), 'old index')
      adoptLegacyIndex(data, dir)
      expect(readFileSync(join(dir, DB_FILENAME), 'utf8')).toBe('kept index')
    })
  })

  it('goes when its workspace leaves the recent list', () => {
    withRoot(root => {
      const data = join(root, 'data')
      const a = join(root, 'a')
      const b = join(root, 'b')
      const dirA = workspaceIndexDir(data, a, join(a, 'a.org'))
      const dirB = workspaceIndexDir(data, b, join(b, 'b.org'))
      pruneWorkspaceIndexes(data, [a])
      expect(existsSync(dirA)).toBe(true)
      expect(existsSync(dirB)).toBe(false)
    })
  })
})
