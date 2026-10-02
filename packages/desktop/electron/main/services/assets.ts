// Attachments (A1, docs/plans/attachments.md): the bytes behind a block's
// `[[file:assets/…]]` link, written into `assets/` inside the workspace
// folder. Pure filesystem: the link itself is block text, stored and synced
// by the ordinary edit path, and nothing here touches SQLite. An edit never
// deletes bytes — cleanup is its own explicit command (A3).

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, extname, join, normalize, sep } from 'node:path'

export const ASSETS_DIR = 'assets'

/** A name safe to write under `assets/`: its own basename, no separators,
 *  no leading dot, nothing a path could travel on. */
function safeName(name: string): string {
  const base = basename(normalize(name)).replace(/[\u0000-\u001f]/g, '').trim()
  if (base === '' || base === '.' || base === '..' || base.startsWith('.')) {
    return `file${extname(base) || ''}`
  }
  return base
}

/** `name-2.ext`, `name-3.ext`… until the name is free. Nothing is overwritten. */
function freeName(dir: string, name: string): string {
  if (!existsSync(join(dir, name))) return name
  const ext = extname(name)
  const stem = name.slice(0, name.length - ext.length)
  for (let n = 2; ; n++) {
    const candidate = `${stem}-${n}${ext}`
    if (!existsSync(join(dir, candidate))) return candidate
  }
}

export interface SavedAsset {
  /** The path the org link carries, relative to the org file: `assets/NAME`. */
  relPath: string
  fileName: string
}

/**
 * Write `bytes` into the workspace folder's `assets/`, creating the folder
 * on first use. Collisions suffix; the returned `relPath` is what the
 * block's `[[file:…]]` link names.
 */
export function saveAsset(workspaceDir: string, suggestedName: string, bytes: Uint8Array): SavedAsset {
  const dir = join(workspaceDir, ASSETS_DIR)
  mkdirSync(dir, { recursive: true })
  const fileName = freeName(dir, safeName(suggestedName))
  writeFileSync(join(dir, fileName), bytes)
  return { relPath: `${ASSETS_DIR}/${fileName}`, fileName }
}

/**
 * Copy the file at `sourcePath` into the workspace's `assets/`, keeping its
 * name (collisions suffix). The source is never touched (A2, a pick or a
 * drop of a path the OS hands the main process).
 */
export function copyAssetIntoWorkspace(workspaceDir: string, sourcePath: string): SavedAsset {
  return saveAsset(workspaceDir, basename(sourcePath), readFileSync(sourcePath))
}

/**
 * Rename an attachment's file (A2: double-click the chip, or the row
 * menu). The typed name is made safe the way a save is, keeps the old
 * extension when the new name has none, and takes a collision suffix;
 * the caller rewrites the links and carries the widths to the new path.
 */
export function renameAsset(workspaceDir: string, relPath: string, newName: string): SavedAsset {
  const dir = join(workspaceDir, ASSETS_DIR)
  const from = resolveAssetPath(workspaceDir, relPath)
  if (from === null || !existsSync(from)) throw new Error(`Not an attachment: ${relPath}`)
  let name = safeName(newName)
  if (extname(name) === '' && extname(from) !== '') name = `${name}${extname(from)}`
  if (name === basename(from)) return { relPath, fileName: name }
  const fileName = freeName(dir, name)
  renameSync(from, join(dir, fileName))
  return { relPath: `${ASSETS_DIR}/${fileName}`, fileName }
}

/**
 * The absolute file a request for `relPath` may read, or null when the path
 * steps outside the workspace's `assets/`. The one gate between the
 * renderer's `aleph-asset:` URLs and the disk.
 */
export function resolveAssetPath(workspaceDir: string, relPath: string): string | null {
  const assetsDir = join(workspaceDir, ASSETS_DIR)
  const resolved = normalize(join(workspaceDir, relPath))
  if (!resolved.startsWith(assetsDir + sep)) return null
  return resolved
}
