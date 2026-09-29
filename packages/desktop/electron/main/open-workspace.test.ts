import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DB_FILENAME } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { openWorkspaceIndex } from './open-workspace.js'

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
`

function withDirs<T>(fn: (appData: string, org: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-open-workspace-'))
  try {
    const org = join(dir, 'notes.org')
    writeFileSync(org, ORG)
    return fn(join(dir, 'data'), org)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const hasBlock = (db: import('better-sqlite3').Database, content: string) =>
  (db.prepare('SELECT COUNT(*) FROM blocks WHERE content = ?').pluck().get(content) as number) > 0

describe('opening a workspace at launch', () => {
  it('loads the file into the index', () => {
    withDirs((appData, org) => {
      const opened = openWorkspaceIndex(appData, org, loadWorkspace)
      expect(opened.ok).toBe(true)
      if (opened.ok) {
        expect(hasBlock(opened.db, 'A note worth keeping')).toBe(true)
        opened.db.close()
      }
    })
  })

  it('builds a corrupt index again from the file', () => {
    withDirs((appData, org) => {
      const first = openWorkspaceIndex(appData, org, loadWorkspace)
      if (first.ok) first.db.close()
      writeFileSync(join(appData, DB_FILENAME), 'this is not a database, not any more')
      const opened = openWorkspaceIndex(appData, org, loadWorkspace)
      expect(opened.ok).toBe(true)
      if (opened.ok) {
        expect(hasBlock(opened.db, 'A note worth keeping')).toBe(true)
        opened.db.close()
      }
    })
  })

  it("stops, and leaves the file alone, when it won't load into a fresh index either", () => {
    withDirs((appData, org) => {
      let loads = 0
      const opened = openWorkspaceIndex(appData, org, () => {
        loads += 1
        throw new Error('the parser tripped')
      })
      expect(opened.ok).toBe(false)
      expect(loads).toBe(2)
      expect(readFileSync(org, 'utf8')).toBe(ORG)
    })
  })

  it('stops when the file itself can’t be read', () => {
    withDirs((appData, org) => {
      expect(openWorkspaceIndex(appData, `${org}.gone`, loadWorkspace).ok).toBe(false)
    })
  })
})
