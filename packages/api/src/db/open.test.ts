import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { openDatabase } from './open.js'

const workspace = mkdtempSync(path.join(tmpdir(), 'aleph-instance-workspace-'))
const data = mkdtempSync(path.join(tmpdir(), 'aleph-instance-data-'))
writeFileSync(path.join(workspace, 'home.org'), '* Home\n')

afterAll(() => {
  rmSync(workspace, { recursive: true, force: true })
  rmSync(data, { recursive: true, force: true })
})

describe('openDatabase', () => {
  it('refuses a folder that holds a home.org, and makes no file in it', () => {
    const file = path.join(workspace, 'instance.sqlite')
    expect(() => openDatabase(file)).toThrow('is therefore a workspace')
    expect(existsSync(file)).toBe(false)
  })

  it('opens a database in any other folder, in write-ahead mode', () => {
    const db = openDatabase(path.join(data, 'instance.sqlite'))
    expect(db.prepare('PRAGMA journal_mode').get()?.['journal_mode']).toBe('wal')
    expect(db.prepare('PRAGMA synchronous').get()?.['synchronous']).toBe(2)
    expect(db.prepare('PRAGMA foreign_keys').get()?.['foreign_keys']).toBe(1)
    expect(db.prepare('PRAGMA busy_timeout').get()?.['timeout']).toBe(5000)
    db.close()
  })
})
