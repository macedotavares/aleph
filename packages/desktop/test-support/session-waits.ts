import { unlinkSync, watch, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The waits and the git the session tests share (live-reload, found-reload, writer-role, phone-captures, graph-places,
// workspace-files, workspace-trash, reload-rebuild): a session runs its watch, its saves and its reloads on the real clock.

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits until `check` holds, looking every `every` ms, and throws once `ms` have passed. */
export async function waitUntil(check: () => boolean, ms = 4000, every = 25): Promise<void> {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await sleep(every)
  }
}

/**
 * Resolves once the operating system delivers a change in `folder` to a watch of its own, made after the session's:
 * macOS can drop an event close to a watch's start, so a case waits for this sign before its first edit, and a
 * slow machine gets the time it needs. A probe file no layout names is written until the watch hears one, so the
 * session's own watch ignores it, and the file is removed when the sign comes.
 */
export async function watchArmed(folder: string, ms = 10_000): Promise<void> {
  const probe = join(folder, 'armed.probe')
  const sign = { heard: false }
  const watcher = watch(folder, { recursive: true }, (_event, file) => {
    if (file === 'armed.probe') sign.heard = true
  })
  try {
    const end = Date.now() + ms
    let n = 0
    while (!sign.heard) {
      if (Date.now() > end) throw new Error('the watch was not armed')
      writeFileSync(probe, String(n++))
      await sleep(25)
    }
  } finally {
    watcher.close()
    try {
      unlinkSync(probe)
    } catch {
      // Gone already.
    }
  }
}

/** The git the History tests run: the one dugite ships. */
export const GIT = fileURLToPath(new URL('../node_modules/dugite/git/bin/git', import.meta.url))
