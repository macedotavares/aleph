// Workspace configuration — port of src-tauri/src/config.rs.
//
// A single JSON file in the app data directory recording which .org file is
// the workspace, and which ones were open recently. Deliberately tiny:
// everything else about the workspace lives in the org file itself.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const CONFIG_FILE_NAME = 'config.json'

export interface WorkspaceConfig {
  workspacePath: string
  /** Most recent first, the current workspace included. */
  recentWorkspaces: string[]
}

function configPath(appDataDir: string): string {
  return join(appDataDir, CONFIG_FILE_NAME)
}

/** Returns null when no workspace has been configured yet. */
export function loadConfig(appDataDir: string): WorkspaceConfig | null {
  const path = configPath(appDataDir)
  if (!existsSync(path)) return null
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    // The Rust serialises this field as `workspace_path`. Accept both so a
    // config written by the Tauri build still opens.
    const value = raw['workspacePath'] ?? raw['workspace_path']
    if (typeof value !== 'string' || value === '') return null
    // Absent on every config written before the switcher existed.
    const recents = Array.isArray(raw['recentWorkspaces'])
      ? raw['recentWorkspaces'].filter((p): p is string => typeof p === 'string' && p !== '')
      : []
    return { workspacePath: value, recentWorkspaces: recents }
  } catch {
    // A corrupt config must not block startup — the user is sent to the
    // setup screen instead, and their org file is untouched.
    return null
  }
}

export function saveConfig(appDataDir: string, cfg: WorkspaceConfig): void {
  mkdirSync(appDataDir, { recursive: true })
  writeFileSync(configPath(appDataDir), `${JSON.stringify(cfg, null, 2)}\n`, 'utf8')
}
