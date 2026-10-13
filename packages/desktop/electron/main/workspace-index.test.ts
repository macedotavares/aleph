// Each workspace's index folder (P1, docs/plans/p1-index-outlives-launch.md).

import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
