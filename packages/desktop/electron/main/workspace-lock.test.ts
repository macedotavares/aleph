import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireWorkspaceLock, type WorkspaceLock } from './workspace-lock.js'
import { present } from '@aleph/shared'

// A hook run before each write of the lock's text, which does nothing unless a test sets it.
const writes = vi.hoisted(() => ({ hook: null as ((data: unknown) => void) | null }))

vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const writeSync = ((...args: Parameters<typeof fs.writeSync>) => {
    writes.hook?.(args[1])
    return (fs.writeSync as (...a: unknown[]) => number)(...args)
  }) as typeof fs.writeSync
  const writeFileSync: typeof fs.writeFileSync = (path, data, options) => {
    writes.hook?.(data)
    fs.writeFileSync(path, data, options)
  }
  return { ...fs, default: { ...fs, writeSync, writeFileSync }, writeSync, writeFileSync }
})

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

const lockFile = (lockDir: string) => join(lockDir, present(readdirSync(lockDir)[0]))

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

  // Another copy of Aleph opening the same folder in the moment between the lock's making and its pid's writing: a lock
  // made empty read as no owner, was taken over as stale, and both copies held it (backlog #1346).
  it('is held by one of two openers racing for it', () => {
    withDirs((org, lockDir) => {
      let other: WorkspaceLock | null = null
      let raced = false
      writes.hook = (data) => {
        if (data !== `${String(process.pid)}\n` || raced) return
        raced = true
        // The other opener, a live process of its own: our parent, the test runner.
        other = acquireWorkspaceLock(org, lockDir, process.ppid)
      }
      try {
        const mine = acquireWorkspaceLock(org, lockDir)
        expect(other).not.toBeNull()
        expect([mine.held, (other as WorkspaceLock | null)?.held].filter(Boolean)).toHaveLength(1)
      } finally {
        writes.hook = null
      }
    })
  })
})
