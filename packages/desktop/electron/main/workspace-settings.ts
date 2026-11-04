// The workspace's own settings (docs/plans/workspace-settings.md): one file,
// `.aleph/settings.json` in the workspace folder, carried with it as
// Obsidian carries `.obsidian/`. It holds the workspace's name and emoji and
// every choice in Settings but the theme, the global keys and Record
// activity, which are this Mac's (docs/plans/v2-self-contained-workspace.md).
// The folder stays the user's: the file holds no database and no lock, and
// History versions the org file alone, so it is in no version.
//
// Each section is read on its own: one that isn't understood reads as its
// default and leaves the others, and a missing, half-written or foreign file
// reads as the defaults. A section at its default isn't written. The file is
// stable sorted text, written to a temporary file renamed over the old one,
// so a sync never reads half of it. What a folder holds is kept once read,
// so a link's preview asks no disk; a write, a window's boot and its focus
// read the file again.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  DEFAULT_WORKSPACE_SETTINGS,
  hostTimeZone,
  isTimeZone,
  readAppearanceSettings,
  readCalendarSettings,
  readKeymap,
  readLibrarySettings,
  readPreviewSettings,
  readSidebarSettings,
  readTextSettings,
  settingsEqual,
  splitKeymap,
  type WorkspaceSettings,
} from '@aleph/shared'

export const SETTINGS_DIR = '.aleph'
const FILE_NAME = 'settings.json'

export function settingsPath(dir: string): string {
  return join(dir, SETTINGS_DIR, FILE_NAME)
}

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  raw !== null && typeof raw === 'object' && !Array.isArray(raw)

/** A string kept, trimmed; anything else, or an empty one, is the default. */
const text = (raw: unknown): string | null => (typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null)

/** The settings `raw` holds, each section read on its own. */
export function readSettingsJson(raw: unknown): WorkspaceSettings {
  const o = isRecord(raw) ? raw : {}
  return {
    name: text(o['name']),
    emoji: text(o['emoji']),
    appearance: readAppearanceSettings(o['appearance']),
    text: readTextSettings(o['text']),
    calendar: readCalendarSettings(o['calendar']),
    spellcheck: typeof o['spellcheck'] === 'boolean' ? o['spellcheck'] : DEFAULT_WORKSPACE_SETTINGS.spellcheck,
    previews: readPreviewSettings(o['previews']),
    // The global actions' keys are this Mac's (`preferences.ts`).
    shortcuts: splitKeymap(readKeymap(o['shortcuts'])).workspace,
    sidebar: readSidebarSettings(o['sidebar']),
    library: readLibrarySettings(o['library']),
    timeZone: isTimeZone(o['timeZone']) ? o['timeZone'] : null,
  }
}

/** What the folder's file holds now. */
function readFile(dir: string): WorkspaceSettings {
  const path = settingsPath(dir)
  if (!existsSync(path)) return readSettingsJson(null)
  try {
    return readSettingsJson(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    return readSettingsJson(null)
  }
}

/** Each folder's settings, as last read or written. */
const known = new Map<string, WorkspaceSettings>()

/** The workspace's settings, as its folder holds them now; kept for the next ask. */
export function readWorkspaceSettings(dir: string): WorkspaceSettings {
  const settings = readFile(dir)
  known.set(dir, settings)
  return settings
}

/** The workspace's settings as last read or written; the file is read only on the first ask. */
export function workspaceSettings(dir: string): WorkspaceSettings {
  return known.get(dir) ?? readWorkspaceSettings(dir)
}

/** `value` with every object's keys in order; a list keeps its own. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (!isRecord(value)) return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
}

/** The file's text for `settings`: the sections that differ from their default. */
function fileText(settings: WorkspaceSettings): string {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(DEFAULT_WORKSPACE_SETTINGS) as Array<keyof WorkspaceSettings>) {
    if (!settingsEqual(settings[key], DEFAULT_WORKSPACE_SETTINGS[key])) out[key] = settings[key]
  }
  return `${JSON.stringify(sorted(out), null, 2)}\n`
}

/**
 * `change` made over the settings the folder holds now, and written; the
 * settings as they now stand. Each section `change` gives is taken whole and
 * read as the file's are. A change that changes nothing writes nothing.
 */
export function updateWorkspaceSettings(
  dir: string,
  change: (now: WorkspaceSettings) => Partial<WorkspaceSettings>,
): WorkspaceSettings {
  const path = settingsPath(dir)
  const now = readFile(dir)
  const next = readSettingsJson({ ...now, ...change(now) })
  if (!existsSync(path) || !settingsEqual(now, next)) {
    mkdirSync(join(dir, SETTINGS_DIR), { recursive: true })
    const tmp = `${path}.${process.pid}.tmp`
    writeFileSync(tmp, fileText(next), 'utf8')
    renameSync(tmp, path)
  }
  known.set(dir, next)
  return next
}

/** `patch` over the settings the folder holds, written; the settings as they now stand. */
export function writeWorkspaceSettings(dir: string, patch: Partial<WorkspaceSettings>): WorkspaceSettings {
  return updateWorkspaceSettings(dir, () => patch)
}

/**
 * The zone the workspace's files write every time in (docs/plans/home-time-zone.md):
 * the one its settings record, or, for a folder that records none (one made
 * in Emacs, the first open on a new Mac), the Mac's, recorded now.
 */
export function homeTimeZone(dir: string): string {
  return updateWorkspaceSettings(dir, (now) => (now.timeZone === null ? { timeZone: hostTimeZone() } : {})).timeZone!
}

/**
 * A folder with no settings yet (a new workspace, or one made elsewhere)
 * starts from the sections of the workspace open as it opens, `from`: its
 * name and emoji stay its own.
 */
export function seedWorkspaceSettings(dir: string, from: string): void {
  if (existsSync(settingsPath(dir))) return
  const { name: _name, emoji: _emoji, ...sections } = readFile(from)
  writeWorkspaceSettings(dir, sections)
}
