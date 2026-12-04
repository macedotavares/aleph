// The recent-workspaces list. Pure apart from the filesystem checks, so it
// can be tested without Electron.

import { workspaceDisplayName, type RecentWorkspace } from '@aleph/shared'
import { existsSync, realpathSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { readWorkspaceSettings } from './workspace-settings.js'

export const MAX_RECENTS = 5

/**
 * The identity a path is deduplicated by. `realpath.native` resolves symlinks
 * and returns the on-disk letter case, so one file reached two ways (APFS is
 * case-insensitive) is one entry. A missing file keeps its resolved spelling.
 */
export function canonicalPath(path: string): string {
  const abs = resolve(path)
  try {
    return realpathSync.native(abs)
  } catch {
    // why: a folder that is gone keeps the path as given.
    return abs
  }
}

/** Move `path` to the front, dropping duplicates and anything past the cap. */
export function pushRecent(list: readonly string[], path: string): string[] {
  const key = canonicalPath(path)
  const rest = list.filter(p => canonicalPath(p) !== key)
  return [key, ...rest].slice(0, MAX_RECENTS)
}

export function forgetRecent(list: readonly string[], path: string): string[] {
  const key = canonicalPath(path)
  return list.filter(p => canonicalPath(p) !== key)
}

function displayDir(path: string, home: string): string {
  const dir = dirname(path)
  if (dir === home) return '~'
  if (dir.startsWith(home + sep)) return `~${dir.slice(home.length)}`
  return dir
}

export function describeRecents(
  list: readonly string[],
  currentPath: string | null,
  home: string,
): RecentWorkspace[] {
  const current = currentPath === null ? null : canonicalPath(currentPath)
  return list.map(path => {
    // Each one's own name and emoji, from its folder (docs/plans/workspace-settings.md).
    const settings = readWorkspaceSettings(path)
    return {
      path,
      name: workspaceDisplayName(path, settings),
      emoji: settings.emoji,
      displayDir: displayDir(path, home),
      exists: existsSync(path),
      current: canonicalPath(path) === current,
    }
  })
}
