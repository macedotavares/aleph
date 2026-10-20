// The workspace's own settings (docs/plans/workspace-settings.md): one file,
// `.aleph/settings.json` in the workspace folder, carried with it as
// Obsidian carries `.obsidian/`. The folder stays the user's: the file holds
// no database and no lock, and History versions the org file alone, so it is
// in no version. A key at its default isn't written; a write goes to a
// temporary file renamed over the old one, so a sync never reads half of it.
// A missing, half-written or foreign file reads as the defaults.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_WORKSPACE_SETTINGS, type WorkspaceSettings } from '@aleph/shared'

export const SETTINGS_DIR = '.aleph'
const FILE_NAME = 'settings.json'

export function settingsPath(dir: string): string {
  return join(dir, SETTINGS_DIR, FILE_NAME)
}

/** A string kept, trimmed; anything else, or an empty one, is the default. */
const text = (raw: unknown): string | null => (typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null)

/** The settings `raw` holds, each key that isn't one at its default. */
export function readSettingsJson(raw: unknown): WorkspaceSettings {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_WORKSPACE_SETTINGS }
  const o = raw as Record<string, unknown>
  return { name: text(o['name']), emoji: text(o['emoji']) }
}

/** The workspace's settings, as its folder holds them now. */
export function readWorkspaceSettings(dir: string): WorkspaceSettings {
  const path = settingsPath(dir)
  if (!existsSync(path)) return { ...DEFAULT_WORKSPACE_SETTINGS }
  try {
    return readSettingsJson(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    return { ...DEFAULT_WORKSPACE_SETTINGS }
  }
}

/** The file's text for `settings`: the keys that differ from the default. */
function fileText(settings: WorkspaceSettings): string {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(DEFAULT_WORKSPACE_SETTINGS) as Array<keyof WorkspaceSettings>) {
    if (settings[key] !== DEFAULT_WORKSPACE_SETTINGS[key]) out[key] = settings[key]
  }
  return `${JSON.stringify(out, null, 2)}\n`
}

/** `patch` over the settings the folder holds, written; the settings as they now stand. */
export function writeWorkspaceSettings(dir: string, patch: Partial<WorkspaceSettings>): WorkspaceSettings {
  const next = readSettingsJson({ ...readWorkspaceSettings(dir), ...patch })
  mkdirSync(join(dir, SETTINGS_DIR), { recursive: true })
  const path = settingsPath(dir)
  const tmp = `${path}.${process.pid}.tmp`
  writeFileSync(tmp, fileText(next), 'utf8')
  renameSync(tmp, path)
  return next
}
