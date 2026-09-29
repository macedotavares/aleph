import { describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireWorkspaceLock } from './workspace-lock.js'

function withDirs<T>(fn: (org: string, lockDir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-workspace-lock-'))
  try {
    const org = join(dir, 'notes.org')
    writeFileSync(org, '')
    return fn(org, join(dir, 'locks'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const lockFile = (lockDir: string) => join(lockDir, readdirSync(lockDir)[0]!)

describe('the workspace lock', () => {
  it('is taken by the first opener and released on quit', () => {
    withDirs((org, lockDir) => {
      const lock = acquireWorkspaceLock(org, lockDir)
      expect(lock.held).toBe(true)
      if (lock.held) lock.release()
      expect(readdirSync(lockDir)).toEqual([])
    })
  })

  it('refuses a second opener while the first is alive', () => {
    withDirs((org, lockDir) => {
      acquireWorkspaceLock(org, lockDir)
      // Another live process owns it: our parent, the test runner.
      writeFileSync(lockFile(lockDir), `${process.ppid}\n`)
      expect(acquireWorkspaceLock(org, lockDir)).toEqual({ held: false, ownerPid: process.ppid })
    })
  })

  it('takes over a lock whose owner is gone', () => {
    withDirs((org, lockDir) => {
      acquireWorkspaceLock(org, lockDir)
      writeFileSync(lockFile(lockDir), '99999999\n')
      expect(acquireWorkspaceLock(org, lockDir).held).toBe(true)
    })
  })

  it('keys by the real path, so a symlink is the same workspace', async () => {
    const { symlinkSync } = await import('node:fs')
    withDirs((org, lockDir) => {
      const link = join(org, '..', 'alias.org')
      symlinkSync(org, link)
      acquireWorkspaceLock(org, lockDir)
      writeFileSync(lockFile(lockDir), `${process.ppid}\n`)
      expect(acquireWorkspaceLock(link, lockDir).held).toBe(false)
    })
  })

  it("leaves another owner's lock in place on release", () => {
    withDirs((org, lockDir) => {
      const lock = acquireWorkspaceLock(org, lockDir)
      writeFileSync(lockFile(lockDir), `${process.ppid}\n`)
      if (lock.held) lock.release()
      expect(readdirSync(lockDir)).toHaveLength(1)
    })
  })
})
