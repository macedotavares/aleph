// Workspace configuration.
//
// A single JSON file in the app data directory recording which folder is
// the workspace (docs/plans/workspace-vault.md), and which ones were open
// recently. Deliberately tiny: everything else about the workspace lives
// in the folder itself.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const CONFIG_FILE_NAME = 'config.json'

export interface WorkspaceConfig {
  /** The workspace folder. */
  workspaceDir: string
  /** Most recent first, the current workspace included. Folder paths. */
  recentWorkspaces: string[]
}

function configPath(appDataDir: string): string {
  return join(appDataDir, CONFIG_FILE_NAME)
}

function readRaw(appDataDir: string): Record<string, unknown> | null {
  const path = configPath(appDataDir)
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
  } catch {
    // A corrupt config must not block startup — the user is sent to the
    // setup screen instead, and their org file is untouched.
    return null
  }
}

function readRecents(raw: Record<string, unknown>): string[] {
  // Absent on every config written before the switcher existed.
  return Array.isArray(raw['recentWorkspaces'])
    ? raw['recentWorkspaces'].filter((p): p is string => typeof p === 'string' && p !== '')
    : []
}

/** Returns null when no workspace folder has been configured yet. */
export function loadConfig(appDataDir: string): WorkspaceConfig | null {
  const raw = readRaw(appDataDir)
  if (raw === null) return null
  const dir = raw['workspaceDir']
  if (typeof dir !== 'string' || dir === '') return null
  return { workspaceDir: dir, recentWorkspaces: readRecents(raw) }
}

/**
 * The `.org` file a config from before workspaces were folders names
 * (`workspacePath` here, `workspace_path` in the Tauri build's). The launch
 * offers it the one-time move into a folder; `loadConfig` no longer reads
 * it, so until the move the app stays at setup.
 */
export function legacyWorkspaceFile(appDataDir: string): string | null {
  const raw = readRaw(appDataDir)
  if (raw === null) return null
  if (typeof raw['workspaceDir'] === 'string' && raw['workspaceDir'] !== '') return null
  const value = raw['workspacePath'] ?? raw['workspace_path']
  return typeof value === 'string' && value !== '' ? value : null
}

export function saveConfig(appDataDir: string, cfg: WorkspaceConfig): void {
  mkdirSync(appDataDir, { recursive: true })
  writeFileSync(configPath(appDataDir), `${JSON.stringify(cfg, null, 2)}\n`, 'utf8')
}
