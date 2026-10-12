// Workspace resolution and the commands that change it.
//
// A workspace is a folder Aleph manages (docs/plans/workspace-vault.md):
// one `.org` file at its root — the source of truth — plus whatever Aleph
// puts beside it (`assets/`, and more as features need them). The folder is
// the unit the user places, moves, backs up and syncs; every path here
// speaks folders, and a bare `.org` file from before this model gets a
// one-time move in (`adoptWorkspace`).

import { dialog, shell } from 'electron'
import type { WorkspaceStatus, RecentWorkspace } from '@aleph/shared'
import { workspaceName } from '@aleph/shared'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import { legacyWorkspaceFile, loadConfig, saveConfig } from './config.js'
import { firstRunOrg } from './first-run.js'
import { canonicalPath, describeRecents, forgetRecent, pushRecent } from './recents.js'
import { AppError } from './services/context.js'
import { migrateIndexDir, pruneWorkspaceIndexes } from './workspace-index.js'

export type { WorkspaceStatus, WorkspaceStatusKind } from '@aleph/shared'

/** The names of the `.org` files at the folder's root. */
export function orgFilesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isFile() && e.name.toLowerCase().endsWith('.org'))
    .map(e => e.name)
    .sort()
}

/**
 * The status opening `dir` as a workspace would get: `ready` with its one
 * root `.org` file, `missing` when the folder or the file is gone, or
 * `ambiguous` when the folder holds several — which only a change made
 * outside Aleph produces, since Aleph writes one.
 */
export function statusForDir(dir: string): WorkspaceStatus {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return { path: null, dir, status: 'missing' }
  const files = orgFilesIn(dir)
  if (files.length === 1) return { path: join(dir, files[0]!), dir, status: 'ready' }
  return { path: null, dir, status: files.length === 0 ? 'missing' : 'ambiguous' }
}

/**
 * Decide which workspace to open. A config from before workspaces were
 * folders names a bare `.org` file; it resolves to `needs_adoption`, and the
 * setup screen offers the move (`adoptWorkspace`). The same goes for the
 * legacy `workspace.org` the app data directory itself used to hold.
 *
 * `missing` is distinct from `not_configured` on purpose: a configured
 * folder that has been moved or is on an unmounted volume should say so,
 * rather than silently sending the user through first-run setup and risking
 * a new empty workspace over the top of their notes.
 */
export function resolveWorkspace(appDataDir: string): WorkspaceStatus {
  const cfg = loadConfig(appDataDir)
  if (cfg !== null) {
    const status = statusForDir(cfg.workspaceDir)
    if (status.status === 'ready') {
      // Also back-fills the recent list for a config written before it
      // existed, so the switcher never opens empty.
      recordWorkspace(appDataDir, cfg.workspaceDir)
    }
    return status
  }

  const legacyFile = legacyWorkspaceFile(appDataDir)
  if (legacyFile !== null) {
    if (!existsSync(legacyFile)) return { path: legacyFile, dir: null, status: 'missing' }
    return { path: legacyFile, dir: null, status: 'needs_adoption' }
  }

  // Legacy: a workspace.org sitting in the app data directory itself.
  const inAppData = join(appDataDir, 'workspace.org')
  if (existsSync(inAppData)) return { path: inAppData, dir: null, status: 'needs_adoption' }

  return { path: null, dir: null, status: 'not_configured' }
}

/**
 * No workspace has been set up on this Mac: no config, and no file from
 * before workspaces were folders. `resolveWorkspace` says `not_configured`,
 * and the setup screen is the Welcome screen.
 */
function isFirstRun(appDataDir: string): boolean {
  return (
    loadConfig(appDataDir) === null &&
    legacyWorkspaceFile(appDataDir) === null &&
    !existsSync(join(appDataDir, 'workspace.org'))
  )
}

/**
 * Make `dir` the configured workspace and put it at the front of the
 * recents. A workspace pushed off the end takes its index with it.
 */
function recordWorkspace(appDataDir: string, dir: string): void {
  const recents = pushRecent(loadConfig(appDataDir)?.recentWorkspaces ?? [], dir)
  saveConfig(appDataDir, { workspaceDir: dir, recentWorkspaces: recents })
  pruneWorkspaceIndexes(appDataDir, recents)
}

export function listRecentWorkspaces(appDataDir: string): RecentWorkspace[] {
  const cfg = loadConfig(appDataDir)
  if (cfg === null) return []
  return describeRecents(cfg.recentWorkspaces, cfg.workspaceDir, homedir())
}

/** Drop one entry from the recents. Never touches the folder itself. */
export function forgetRecentWorkspace(appDataDir: string, dir: string): void {
  const cfg = loadConfig(appDataDir)
  if (cfg === null) return
  if (canonicalPath(dir) === canonicalPath(cfg.workspaceDir)) {
    throw AppError.invalidInput('The open workspace cannot be removed from the recent list')
  }
  const recents = forgetRecent(cfg.recentWorkspaces, dir)
  saveConfig(appDataDir, { ...cfg, recentWorkspaces: recents })
  pruneWorkspaceIndexes(appDataDir, recents)
}

/**
 * Show a recent workspace's folder in the system's file manager (Finder on
 * the Mac). Only a path on the recent list: the renderer names the folder,
 * and this is no general way to open paths.
 */
export function revealWorkspace(appDataDir: string, dir: string): void {
  const known = listRecentWorkspaces(appDataDir).some(w => canonicalPath(w.path) === canonicalPath(dir))
  if (!known) throw AppError.invalidInput('Only a recent workspace can be shown in its folder')
  shell.showItemInFolder(dir)
}

/**
 * Switch to the workspace folder at `dir`. `switchTo` opens it in place of
 * the current one, through the path a launch takes, and starts the window
 * over on it; each workspace keeps its own index, so a recent one opens as
 * it was left.
 */
export function openWorkspaceDir(appDataDir: string, dir: string, switchTo: (dir: string) => void): void {
  if (!existsSync(dir)) throw AppError.invalidInput(`Path does not exist: ${dir}`)
  if (!statSync(dir).isDirectory()) throw AppError.invalidInput(`Not a folder: ${dir}`)
  const files = orgFilesIn(dir)
  if (files.length === 0) {
    throw AppError.invalidInput(
      'This folder holds no .org file. A workspace is a folder Aleph made — use "Create new workspace" to start one.',
    )
  }
  if (files.length > 1) {
    throw AppError.invalidInput(
      `A workspace folder holds one .org file; this one has ${files.length} (${files.join(', ')}). Move the others out, or give each its own folder.`,
    )
  }
  recordWorkspace(appDataDir, dir)
  switchTo(dir)
}

/**
 * Create an empty workspace: the folder at `target`, with `<name>.org`
 * inside, named after it.
 */
export function createWorkspace(appDataDir: string, target: string, switchTo: (dir: string) => void): void {
  const parent = dirname(target)
  if (!existsSync(parent) || !statSync(parent).isDirectory()) {
    throw AppError.invalidInput(`Not a directory: ${parent}`)
  }
  const name = basename(target)
  if (name === '' || name.startsWith('.')) {
    throw AppError.invalidInput(`Not a workspace name: ${name}`)
  }
  // The macOS Save dialog offers to replace what exists. Refusing here is
  // what keeps "Replace" from emptying someone's notes.
  if (existsSync(target)) throw AppError.invalidInput(`Already exists: ${target}`)

  // The first workspace on this Mac, the one the Welcome screen makes, starts
  // with tips (`first-run.ts`). Any other starts empty. Either way the open
  // seeds the anchors and writes the file whole.
  const content = isFirstRun(appDataDir) ? firstRunOrg() : ''
  mkdirSync(target)
  writeFileSync(join(target, `${workspaceName(name)}.org`), content, 'utf8')
  recordWorkspace(appDataDir, target)
  switchTo(target)
}

/** Move `file` into `dest`, falling back to copy + delete across volumes. */
function moveFile(file: string, dest: string): void {
  try {
    renameSync(file, dest)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err
    copyFileSync(file, dest)
    rmSync(file)
  }
}

/**
 * The one-time move of a bare `.org` file into a workspace folder
 * (docs/plans/workspace-vault.md): create `<name>/` — beside the file, or
 * in `destParent` when the user points somewhere — move the file in, and
 * carry the file's kept index and semantic vectors over to the folder's key
 * so nothing rebuilds.
 */
export function adoptWorkspace(
  appDataDir: string,
  file: string,
  destParent: string | null,
  switchTo: (dir: string) => void,
): string {
  if (!existsSync(file) || !statSync(file).isFile()) throw AppError.invalidInput(`Not a file: ${file}`)
  if (extname(file) !== '.org') throw AppError.invalidInput('A workspace file ends in .org')
  const parent = destParent ?? dirname(file)
  if (!existsSync(parent) || !statSync(parent).isDirectory()) {
    throw AppError.invalidInput(`Not a directory: ${parent}`)
  }
  const dir = join(parent, workspaceName(basename(file)))
  if (existsSync(dir)) throw AppError.invalidInput(`Already exists: ${dir}`)

  // The file's canonical path is its index's key, and canonicalising
  // resolves symlinks only while the file exists — so capture it before the
  // move (macOS's /var is a symlink to /private/var).
  const oldCanonical = canonicalPath(file)
  mkdirSync(dir)
  moveFile(file, join(dir, basename(file)))
  migrateIndexDir(appDataDir, oldCanonical, dir, join(dir, basename(file)))

  // The old file path may sit in the recents of a config that predates the
  // move; the folder replaces it.
  const cfg = loadConfig(appDataDir)
  if (cfg !== null) {
    const recents = forgetRecent(cfg.recentWorkspaces, file)
    saveConfig(appDataDir, { ...cfg, recentWorkspaces: recents })
  }
  recordWorkspace(appDataDir, dir)
  switchTo(dir)
  return dir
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

/** Native folder picker for an existing workspace. Returns null if cancelled. */
export async function pickExistingWorkspace(): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    title: 'Open an Aleph workspace',
    buttonLabel: 'Open',
    properties: ['openDirectory'],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0] ?? null
}

/** Native Save dialog naming a new workspace folder. Returns null if cancelled. */
export async function pickNewWorkspaceFolder(): Promise<string | null> {
  const result = await dialog.showSaveDialog({
    title: 'Create a new Aleph workspace',
    message: 'Aleph will create a folder with this name, holding your notes and their attachments.',
    defaultPath: 'Notes',
    buttonLabel: 'Create',
    properties: ['createDirectory'],
  })
  if (result.canceled || !result.filePath) return null
  return result.filePath
}

/** Native folder picker for where an adopted workspace's folder goes. */
export async function pickAdoptionParent(): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    title: 'Choose where the workspace folder goes',
    buttonLabel: 'Choose',
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0] ?? null
}
