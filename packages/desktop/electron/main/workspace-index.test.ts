// Each workspace's index folder (P1, docs/plans/p1-index-outlives-launch.md).

import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DB_FILENAME, LEGACY_DB_FILENAME } from './db/index.js'
import { adoptLegacyIndex, pruneWorkspaceIndexes, workspaceIndexDir, workspaceKey } from './workspace-index.js'

function withRoot<T>(fn: (root: string) => T): T {
  const root = mkdtempSync(join(tmpdir(), 'aleph-workspace-index-'))
  try {
    return fn(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('a workspace’s index folder', () => {
  it('is one folder for one file, however the path reaches it', () => {
    withRoot(root => {
      const file = join(root, 'notes.org')
      writeFileSync(file, '')
      symlinkSync(file, join(root, 'alias.org'))
      expect(workspaceKey(join(root, 'alias.org'))).toBe(workspaceKey(file))
      expect(workspaceKey(join(root, 'other.org'))).not.toBe(workspaceKey(file))
    })
  })

  it('names its file in plain text', () => {
    withRoot(root => {
      const file = join(root, 'notes.org')
      writeFileSync(file, '')
      const dir = workspaceIndexDir(join(root, 'data'), file)
      expect(JSON.parse(readFileSync(join(dir, 'workspace.json'), 'utf8')).path).toContain('notes.org')
    })
  })

  it('takes over the index every workspace shared, once', () => {
    withRoot(root => {
      const data = join(root, 'data')
      mkdirSync(data)
      writeFileSync(join(data, LEGACY_DB_FILENAME), 'old index')
      writeFileSync(join(data, `${LEGACY_DB_FILENAME}-wal`), 'old wal')
      const dir = workspaceIndexDir(data, join(root, 'notes.org'))
      adoptLegacyIndex(data, dir)
      expect(readFileSync(join(dir, DB_FILENAME), 'utf8')).toBe('old index')
      expect(readFileSync(join(dir, `${DB_FILENAME}-wal`), 'utf8')).toBe('old wal')
      expect(existsSync(join(data, LEGACY_DB_FILENAME))).toBe(false)
    })
  })

  it('leaves an index in place when the folder has one', () => {
    withRoot(root => {
      const data = join(root, 'data')
      const dir = workspaceIndexDir(data, join(root, 'notes.org'))
      writeFileSync(join(dir, DB_FILENAME), 'kept index')
      writeFileSync(join(data, LEGACY_DB_FILENAME), 'old index')
      adoptLegacyIndex(data, dir)
      expect(readFileSync(join(dir, DB_FILENAME), 'utf8')).toBe('kept index')
    })
  })

  it('goes when its workspace leaves the recent list', () => {
    withRoot(root => {
      const data = join(root, 'data')
      const a = join(root, 'a.org')
      const b = join(root, 'b.org')
      const dirA = workspaceIndexDir(data, a)
      const dirB = workspaceIndexDir(data, b)
      pruneWorkspaceIndexes(data, [a])
      expect(existsSync(dirA)).toBe(true)
      expect(existsSync(dirB)).toBe(false)
    })
  })
})
