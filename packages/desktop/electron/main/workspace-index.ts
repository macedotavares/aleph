// Where each workspace keeps its index (P1,
// docs/plans/p1-index-outlives-launch.md).
//
//   <userData>/workspaces/<key>/index.db       the index
//   <userData>/workspaces/<key>/workspace.json the workspace folder and its org file, to trace a key
//   <userData>/workspaces/<key>/unsaved-*.org  an index's edits a file changed under
//   <userData>/workspaces/<key>/last-open.json how the last open went: kept, recovered or rebuilt
//   <userData>/workspaces/<key>/vectors.db     semantic search's vectors, which no rebuild touches
//   <userData>/workspaces/<key>/history.git    every version of the org file (H1, docs/plans/history.md)
//   <userData>/workspaces/<key>/capture-draft.json  quick capture's draft until it lands (docs/plans/capture-draft.md)
//
// `<key>` is the first 16 hex digits of the SHA-256 of the workspace
// folder's canonical path (docs/plans/workspace-vault.md), so one folder
// reached two ways is one key. Everything here is derived or machine-local
// state, which is exactly why it lives in app data and never in the
// workspace folder: that folder syncs and backs up whole.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DB_FILENAME, LEGACY_DB_FILENAME, indexFiles } from './db/index.js'
import { canonicalPath } from './recents.js'
import { HISTORY_REPO } from './history/workspace-history.js'

const WORKSPACES_DIR = 'workspaces'

export function workspaceKey(workspaceDir: string): string {
  return createHash('sha256').update(canonicalPath(workspaceDir)).digest('hex').slice(0, 16)
}

/** The workspace's index folder, made if it is new. */
export function workspaceIndexDir(appDataDir: string, workspaceDir: string, orgPath: string): string {
  const dir = join(appDataDir, WORKSPACES_DIR, workspaceKey(workspaceDir))
  mkdirSync(dir, { recursive: true })
  const note = join(dir, 'workspace.json')
  if (!existsSync(note)) {
    writeFileSync(
      note,
      `${JSON.stringify({ dir: canonicalPath(workspaceDir), path: canonicalPath(orgPath) }, null, 2)}\n`,
      'utf8',
    )
  }
  return dir
}

/**
 * Carry a bare file's index over to its adopted folder's key
 * (docs/plans/workspace-vault.md). The move leaves the file's bytes as they
 * were, so the kept index, the semantic vectors and last-open.json all stay
 * good; only the key they sit under changes. Before this model the key was
 * the file's own canonical path, which is what `workspaceKey(oldOrgPath)`
 * still computes.
 */
export function migrateIndexDir(
  appDataDir: string,
  oldOrgPath: string,
  workspaceDir: string,
  newOrgPath: string,
): void {
  const from = join(appDataDir, WORKSPACES_DIR, workspaceKey(oldOrgPath))
  const to = join(appDataDir, WORKSPACES_DIR, workspaceKey(workspaceDir))
  if (!existsSync(from) || existsSync(to)) return
  renameSync(from, to)
  writeFileSync(
    join(to, 'workspace.json'),
    `${JSON.stringify({ dir: canonicalPath(workspaceDir), path: canonicalPath(newOrgPath) }, null, 2)}\n`,
    'utf8',
  )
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

/**
 * Delete what every workspace but those of `keep`, the recent list, kept in
 * its folder. Its history stays, with `workspace.json` to say whose it is:
 * leaving the recents forgets the index, which a load rebuilds, and never
 * the versions, which nothing does (docs/plans/history.md, "Survival").
 */
export function pruneWorkspaceIndexes(appDataDir: string, keep: readonly string[]): void {
  const root = join(appDataDir, WORKSPACES_DIR)
  if (!existsSync(root)) return
  const kept = new Set(keep.map(workspaceKey))
  for (const name of readdirSync(root)) {
    if (kept.has(name)) continue
    const folder = join(root, name)
    try {
      if (!existsSync(join(folder, HISTORY_REPO))) {
        rmSync(folder, { recursive: true, force: true })
        continue
      }
      for (const entry of readdirSync(folder)) {
        if (entry === HISTORY_REPO || entry === 'workspace.json') continue
        rmSync(join(folder, entry), { recursive: true, force: true })
      }
    } catch (err) {
      console.error(`[workspace] failed to remove the index folder ${name}:`, err)
    }
  }
}
