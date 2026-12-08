// One writer per workspace folder on this machine.
//
// Electron's single-instance lock is per user-data directory, and a dev build
// and the packaged app keep different ones, so two copies of Aleph could open
// the same workspace and overwrite each other's edits. This lock is keyed by
// the workspace folder's real path instead. It lives in the system's temp
// directory, never in the folder: a lock in a synced folder would travel to
// another machine and lock it out.
//
// The lock file holds the owner's pid. A lock whose pid is gone (a crash, or
// `app.exit`, which skips the quit handlers) is stale and taken over. The
// lock is made already holding its pid: a staged file holding it, linked to
// the lock's path, which fails when the lock exists. A lock made empty and
// written after read as no owner to another opener in between, which took
// it over as stale, and both held it (backlog #1346).

import { createHash } from 'node:crypto'
import { linkSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DEFAULT_LOCK_DIR = join(tmpdir(), 'aleph-workspace-locks')

export type WorkspaceLock =
  | { held: true; release: () => void }
  | { held: false; ownerPid: number }

function lockFileFor(folder: string, lockDir: string): string {
  let real = folder
  try {
    real = realpathSync.native(folder)
  } catch {
    // why: a folder that can't be resolved is keyed by the path as given, which every opener of that path shares.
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
    // why: signal 0 throws ESRCH for a pid that is gone and EPERM for one that runs under another user; the code is the answer.
    return (err as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function readOwner(file: string): number {
  try {
    return Number.parseInt(readFileSync(file, 'utf8').trim(), 10)
  } catch {
    // why: a lock file gone or unreadable names no owner; NaN reads as no live process, so the caller takes the lock over as stale, as it does after a crash.
    return Number.NaN
  }
}

/** The workspace lock for `folder`, held by `pid`, this process by default. */
export function acquireWorkspaceLock(folder: string, lockDir = DEFAULT_LOCK_DIR, pid = process.pid): WorkspaceLock {
  mkdirSync(lockDir, { recursive: true })
  const file = lockFileFor(folder, lockDir)
  for (let attempt = 0; attempt < 2; attempt++) {
    const staged = `${file}.${String(pid)}.tmp`
    try {
      writeFileSync(staged, `${String(pid)}\n`)
      linkSync(staged, file)
      return {
        held: true,
        release: () => {
          if (readOwner(file) === pid) rmSync(file, { force: true })
        },
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      const owner = readOwner(file)
      if (owner === pid) return { held: true, release: () => { rmSync(file, { force: true }) } }
      if (isAlive(owner)) return { held: false, ownerPid: owner }
      rmSync(file, { force: true })
    } finally {
      rmSync(staged, { force: true })
    }
  }
  return { held: false, ownerPid: readOwner(file) }
}
