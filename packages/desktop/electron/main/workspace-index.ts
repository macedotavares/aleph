// Where each workspace keeps its index (P1,
// docs/plans/p1-index-outlives-launch.md).
//
//   <userData>/workspaces/<key>/index.db       the index
//   <userData>/workspaces/<key>/workspace.json the org file's path, to trace a folder
//   <userData>/workspaces/<key>/unsaved-*.org  an index's edits a file changed under
//   <userData>/workspaces/<key>/last-open.json how the last open went: kept, recovered or rebuilt
//   <userData>/workspaces/<key>/vectors.db     semantic search's vectors, which no rebuild touches
//
// `<key>` is the first 16 hex digits of the SHA-256 of the file's canonical
// path, so one file reached two ways is one folder.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DB_FILENAME, LEGACY_DB_FILENAME, indexFiles } from './db/index.js'
import { canonicalPath } from './recents.js'

const WORKSPACES_DIR = 'workspaces'

export function workspaceKey(orgPath: string): string {
  return createHash('sha256').update(canonicalPath(orgPath)).digest('hex').slice(0, 16)
}

/** The workspace's index folder, made if it is new. */
export function workspaceIndexDir(appDataDir: string, orgPath: string): string {
  const dir = join(appDataDir, WORKSPACES_DIR, workspaceKey(orgPath))
  mkdirSync(dir, { recursive: true })
  const note = join(dir, 'workspace.json')
  if (!existsSync(note)) writeFileSync(note, `${JSON.stringify({ path: canonicalPath(orgPath) }, null, 2)}\n`, 'utf8')
  return dir
}

/**
 * Move the index every workspace shared before P1 into `dir`, once, so the
 * workspace it belonged to keeps its trash list and its graph's node
 * positions. It holds no record of the file, so the open rebuilds it.
 */
export function adoptLegacyIndex(appDataDir: string, dir: string): void {
  if (!existsSync(join(appDataDir, LEGACY_DB_FILENAME))) return
  if (existsSync(join(dir, DB_FILENAME))) return
  const from = indexFiles(LEGACY_DB_FILENAME)
  const to = indexFiles(DB_FILENAME)
  for (let i = 0; i < from.length; i++) {
    const src = join(appDataDir, from[i]!)
    if (existsSync(src)) renameSync(src, join(dir, to[i]!))
  }
}

/** Delete every workspace's folder but those of `keep`, the recent list. */
export function pruneWorkspaceIndexes(appDataDir: string, keep: readonly string[]): void {
  const root = join(appDataDir, WORKSPACES_DIR)
  if (!existsSync(root)) return
  const kept = new Set(keep.map(workspaceKey))
  for (const name of readdirSync(root)) {
    if (kept.has(name)) continue
    try {
      rmSync(join(root, name), { recursive: true, force: true })
    } catch (err) {
      console.error(`[workspace] failed to remove the index folder ${name}:`, err)
    }
  }
}
