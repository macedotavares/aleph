// Workspace resolution and the commands that change it.
//
// Port of src-tauri/src/commands/workspace.rs plus the `resolve_workspace`
// helper from lib.rs.

import { app, dialog, shell } from 'electron'
import { existsSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { DB_FILES } from './db/index.js'
import { loadConfig, saveConfig } from './config.js'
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
    return existsSync(cfg.workspacePath)
      ? { path: cfg.workspacePath, status: 'ready' }
      : { path: cfg.workspacePath, status: 'missing' }
  }

  // Legacy: adopt a workspace.org sitting in the app data directory.
  const legacy = join(appDataDir, 'workspace.org')
  if (existsSync(legacy)) {
    saveConfig(appDataDir, { workspacePath: legacy })
    return { path: legacy, status: 'ready' }
  }

  return { path: null, status: 'not_configured' }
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

  saveConfig(appDataDir, { workspacePath: path })
  wipeDb(appDataDir)
  restart()
}

export function createWorkspace(appDataDir: string, dir: string, filename?: string | null): void {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw AppError.invalidInput(`Not a directory: ${dir}`)
  }
  const name = filename ?? 'workspace.org'
  if (!name.endsWith('.org')) {
    throw AppError.invalidInput('Workspace filename must end with .org')
  }
  const target = join(dir, name)
  if (existsSync(target)) throw AppError.invalidInput(`File already exists: ${target}`)

  // Empty file — startup seeds the anchors and writes a fresh org.
  writeFileSync(target, '', 'utf8')
  saveConfig(appDataDir, { workspacePath: target })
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

/** Native folder picker for a new workspace. Returns null if cancelled. */
export async function pickWorkspaceFolder(): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    title: 'Pick a folder for your new Aleph workspace',
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0] ?? null
}
