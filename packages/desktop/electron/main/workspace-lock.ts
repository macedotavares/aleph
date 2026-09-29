// One writer per org file on this machine.
//
// Electron's single-instance lock is per user-data directory, and a dev build
// and the packaged app keep different ones, so two copies of Aleph could open
// the same workspace and overwrite each other's edits. This lock is keyed by
// the org file's real path instead. It lives in the system's temp directory,
// never beside the file: a lock in a synced folder would travel to another
// machine and lock it out.
//
// The lock file holds the owner's pid. A lock whose pid is gone (a crash, or
// `app.exit`, which skips the quit handlers) is stale and taken over.

import { createHash } from 'node:crypto'
import { mkdirSync, openSync, readFileSync, realpathSync, rmSync, writeSync, closeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const DEFAULT_LOCK_DIR = join(tmpdir(), 'aleph-workspace-locks')

export type WorkspaceLock =
  | { held: true; release: () => void }
  | { held: false; ownerPid: number }

function lockFileFor(orgPath: string, lockDir: string): string {
  let real = orgPath
  try {
    real = realpathSync.native(orgPath)
  } catch {
    // A file that can't be resolved is keyed by the path as given.
  }
  const key = createHash('sha256').update(real).digest('hex').slice(0, 32)
  return join(lockDir, `${key}.lock`)
}

/** Whether a process with this pid is running. EPERM means it is, and isn't ours to signal. */
function isAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function readOwner(file: string): number {
  try {
    return Number.parseInt(readFileSync(file, 'utf8').trim(), 10)
  } catch {
    return Number.NaN
  }
}

export function acquireWorkspaceLock(orgPath: string, lockDir = DEFAULT_LOCK_DIR): WorkspaceLock {
  mkdirSync(lockDir, { recursive: true })
  const file = lockFileFor(orgPath, lockDir)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(file, 'wx')
      writeSync(fd, `${process.pid}\n`)
      closeSync(fd)
      return {
        held: true,
        release: () => {
          if (readOwner(file) === process.pid) rmSync(file, { force: true })
        },
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      const owner = readOwner(file)
      if (owner === process.pid) return { held: true, release: () => rmSync(file, { force: true }) }
      if (isAlive(owner)) return { held: false, ownerPid: owner }
      rmSync(file, { force: true })
    }
  }
  return { held: false, ownerPid: readOwner(file) }
}
