// Workspace resolution and the commands that change it.
//
// Port of src-tauri/src/commands/workspace.rs plus the `resolve_workspace`
// helper from lib.rs.

import { app, dialog, shell } from 'electron'
import type { RecentWorkspace } from '@aleph/shared'
import { existsSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { DB_FILES } from './db/index.js'
import { loadConfig, saveConfig } from './config.js'
import { canonicalPath, describeRecents, forgetRecent, pushRecent } from './recents.js'
import { AppError } from './services/context.js'

export type WorkspaceStatusKind = 'ready' | 'missing' | 'not_configured'

export interface WorkspaceStatus {
  path: string | null
  status: WorkspaceStatusKind
}

/**
 * Decide which workspace to open, migrating a legacy in-app-data workspace on
 * the way.
 *
 * `missing` is distinct from `not_configured` on purpose: a configured file
 * that has been moved or is on an unmounted volume should say so, rather than
 * silently sending the user through first-run setup and risking a new empty
 * workspace over the top of their notes.
 */
export function resolveWorkspace(appDataDir: string): WorkspaceStatus {
  const cfg = loadConfig(appDataDir)
  if (cfg !== null) {
    if (!existsSync(cfg.workspacePath)) return { path: cfg.workspacePath, status: 'missing' }
    // Also back-fills the recent list for a config written before it existed,
    // so the switcher never opens empty.
    recordWorkspace(appDataDir, cfg.workspacePath)
    return { path: cfg.workspacePath, status: 'ready' }
  }

  // Legacy: adopt a workspace.org sitting in the app data directory.
  const legacy = join(appDataDir, 'workspace.org')
  if (existsSync(legacy)) {
    recordWorkspace(appDataDir, legacy)
    return { path: legacy, status: 'ready' }
  }

  return { path: null, status: 'not_configured' }
}

/** Make `path` the configured workspace and put it at the front of the recents. */
function recordWorkspace(appDataDir: string, path: string): void {
  const recents = loadConfig(appDataDir)?.recentWorkspaces ?? []
  saveConfig(appDataDir, { workspacePath: path, recentWorkspaces: pushRecent(recents, path) })
}

export function listRecentWorkspaces(appDataDir: string): RecentWorkspace[] {
  const cfg = loadConfig(appDataDir)
  if (cfg === null) return []
  return describeRecents(cfg.recentWorkspaces, cfg.workspacePath, homedir())
}

/** Drop one entry from the recents. Never touches the file itself. */
export function forgetRecentWorkspace(appDataDir: string, path: string): void {
  const cfg = loadConfig(appDataDir)
  if (cfg === null) return
  if (canonicalPath(path) === canonicalPath(cfg.workspacePath)) {
    throw AppError.invalidInput('The open workspace cannot be removed from the recent list')
  }
  saveConfig(appDataDir, { ...cfg, recentWorkspaces: forgetRecent(cfg.recentWorkspaces, path) })
}

/**
 * Show a recent workspace's file in the system's file manager (Finder on the
 * Mac). Only a path on the recent list: the renderer names the file, and this
 * is no general way to open folders.
 */
export function revealWorkspace(appDataDir: string, path: string): void {
  const known = listRecentWorkspaces(appDataDir).some(w => canonicalPath(w.path) === canonicalPath(path))
  if (!known) throw AppError.invalidInput('Only a recent workspace can be shown in its folder')
  shell.showItemInFolder(path)
}

/** Remove the derived index so the next launch rebuilds it from the org file. */
function wipeDb(appDataDir: string): void {
  for (const name of DB_FILES) {
    const p = join(appDataDir, name)
    if (!existsSync(p)) continue
    try {
      rmSync(p)
    } catch (err) {
      console.error(`[workspace] failed to remove ${p}:`, err)
    }
  }
}

/** Relaunch so startup re-runs against the new workspace. */
function restart(): void {
  app.relaunch()
  app.quit()
}

export function setWorkspacePath(appDataDir: string, path: string): void {
  if (!existsSync(path)) throw AppError.invalidInput(`Path does not exist: ${path}`)
  if (!statSync(path).isFile()) throw AppError.invalidInput(`Not a file: ${path}`)
  if (extname(path) !== '.org') throw AppError.invalidInput('Workspace must be a .org file')

  recordWorkspace(appDataDir, path)
  wipeDb(appDataDir)
  restart()
}

/** Create an empty workspace at `target`, a full path ending in `.org`. */
export function createWorkspace(appDataDir: string, target: string): void {
  const dir = dirname(target)
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw AppError.invalidInput(`Not a directory: ${dir}`)
  }
  if (extname(target) !== '.org') {
    throw AppError.invalidInput('Workspace filename must end with .org')
  }
  // The macOS Save dialog offers to replace an existing file. Refusing here is
  // what keeps "Replace" from emptying someone's notes.
  if (existsSync(target)) throw AppError.invalidInput(`File already exists: ${target}`)

  // Empty file — startup seeds the anchors and writes a fresh org.
  writeFileSync(target, '', 'utf8')
  recordWorkspace(appDataDir, target)
  wipeDb(appDataDir)
  restart()
}

/**
 * Open an http(s) URL in the OS browser.
 *
 * The scheme check is the whole point: without it this is an arbitrary-URL
 * opener reachable from block content, and `file://` or `javascript:` would
 * both be live.
 */
export async function openUrl(url: string): Promise<void> {
  const lower = url.trim().toLowerCase()
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) {
    throw AppError.invalidInput(`open_url only opens http(s) URLs; got: ${url}`)
  }
  await shell.openExternal(url)
}

/** Native file picker for an existing workspace. Returns null if cancelled. */
export async function pickExistingWorkspace(): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    title: 'Select your Aleph workspace',
    properties: ['openFile'],
    filters: [{ name: 'Org file', extensions: ['org'] }],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0] ?? null
}

/** Native Save dialog for a new workspace file. Returns null if cancelled. */
export async function pickNewWorkspaceFile(): Promise<string | null> {
  const result = await dialog.showSaveDialog({
    title: 'Create a new Aleph workspace',
    defaultPath: 'workspace.org',
    buttonLabel: 'Create',
    filters: [{ name: 'Org file', extensions: ['org'] }],
    properties: ['createDirectory', 'showOverwriteConfirmation'],
  })
  if (result.canceled || !result.filePath) return null
  return result.filePath
}
