import { DEFAULT_APPEARANCE, DEFAULT_TEXT_SETTINGS, type AppearanceSettings, type TextSettings } from './appearance.js'
import type { Keymap } from './keymap.js'
import { DEFAULT_PREVIEW_SETTINGS, type PreviewSettings } from './link-preview.js'
import { DEFAULT_SIDEBAR_SETTINGS, type SidebarSettings } from './sidebar.js'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySettings } from './library-settings.js'

/**
 * `in_use`: the configured file is open in another copy of Aleph on this
 * machine (a dev build and the packaged app, say). Two writers on one org file
 * would each overwrite the other's edits, so the second one stops at setup.
 *
 * `unreadable`: the file exists and couldn't be loaded, even into a fresh
 * index. Aleph leaves it untouched and stops at setup, since writing the
 * index back would replace the notes with whatever the index held.
 */
export type WorkspaceStatusKind =
  | 'ready'
  | 'missing'
  | 'not_configured'
  | 'in_use'
  | 'unreadable'

export interface WorkspaceStatus {
  /** The workspace's `home.org`, when its folder holds one (EA12a). */
  path: string | null
  /** The workspace folder (null before adoption and on first run). */
  dir: string | null
  status: WorkspaceStatusKind
}

/** One entry in the workspace switcher's recent list. `path` is the
 *  workspace folder (`docs/plans/workspace-vault.md`). */
export interface RecentWorkspace {
  path: string
  /** The workspace's name: its own (`WorkspaceSettings.name`), else its folder's (`workspaceName`). */
  name: string
  /** Its emoji, from its settings; null for none. */
  emoji: string | null
  /** The parent folder, with the home directory shown as `~`. */
  displayDir: string
  /** Checked when the list is fetched; a moved folder stays listed but inert. */
  exists: boolean
  /** The workspace this launch has open (or tried to, when it is missing). */
  current: boolean
}

/**
 * A workspace as the app names it: the folder's own name — or, for a path
 * from before workspaces were folders, the file name without `.org`. The
 * path stays in the tooltips.
 */
export function workspaceName(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const file = i >= 0 ? path.slice(i + 1) : path
  return file.length > 4 && file.toLowerCase().endsWith('.org') ? file.slice(0, -4) : file
}

/**
 * The file was changed outside Aleph and the index reloaded from it, in
 * place (LR1, docs/plans/live-reload.md). Sent to every window, which reads
 * again what it shows, drops the undo steps that named the blocks changed,
 * and says so in a toast.
 */
export interface WorkspaceReload {
  /** The blocks whose headings changed outside Aleph: own lines, children, or gone. */
  changed: string[]
  /** How many headings changed: the toast's count. */
  headings: number
  /** Blocks changed on both sides: Aleph's text kept, the file's beside it as a copy. */
  conflicts: number
}

/** Settings › Calendar (VZ2, docs/plans/virtualization.md). */
export interface CalendarSettings {
  /** The days in one list, newest first, in place of a page per day. */
  continuous: boolean
}

export const DEFAULT_CALENDAR_SETTINGS: CalendarSettings = { continuous: false }

/** Calendar's settings as stored, read safely: what isn't understood falls back to the defaults. */
export function readCalendarSettings(raw: unknown): CalendarSettings {
  const r = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  return { continuous: typeof r['continuous'] === 'boolean' ? r['continuous'] : DEFAULT_CALENDAR_SETTINGS.continuous }
}

/**
 * The workspace's own settings, kept in its folder and carried with it, in
 * `.aleph/settings.json` (docs/plans/workspace-settings.md): every choice in
 * Settings but the theme, the global keys and Record activity, which are
 * this Mac's (docs/plans/v2-self-contained-workspace.md). A section at its
 * default isn't written.
 */
export interface WorkspaceSettings {
  /** The workspace's name, standing apart from its folder's; null: the folder's. */
  name: string | null
  /** An emoji beside its name; null: none. */
  emoji: string | null
  /** Settings › Appearance › Colours: the chrome and the accent. */
  appearance: AppearanceSettings
  /** Settings › Appearance › Text: the face, the size and the page's width (E2). */
  text: TextSettings
  calendar: CalendarSettings
  /** Settings › Appearance › Spellcheck, in what you write. */
  spellcheck: boolean
  /** Settings › Previews (MD3). */
  previews: PreviewSettings
  /** Settings › Shortcuts (K2): the keys changed, by action. The global actions' are this Mac's, never here. */
  shortcuts: Keymap
  /** Settings › Sidebar: Recent's count, and the lists shown. */
  sidebar: SidebarSettings
  /** The Library's view, which no file holds (EA12c). */
  library: LibrarySettings
  /**
   * The zone the files write every time in, an IANA name
   * (docs/plans/home-time-zone.md); null until an open records the Mac's.
   */
  timeZone: string | null
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  name: null,
  emoji: null,
  appearance: DEFAULT_APPEARANCE,
  text: DEFAULT_TEXT_SETTINGS,
  calendar: DEFAULT_CALENDAR_SETTINGS,
  spellcheck: false,
  previews: DEFAULT_PREVIEW_SETTINGS,
  shortcuts: {},
  sidebar: DEFAULT_SIDEBAR_SETTINGS,
  library: DEFAULT_LIBRARY_SETTINGS,
  timeZone: null,
}

/** Whether two settings, or two of their sections, hold the same: by value, an object's keys in any order. */
export function settingsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => settingsEqual(x, b[i]))
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  const keys = Object.keys(x)
  return keys.length === Object.keys(y).length && keys.every((k) => Object.hasOwn(y, k) && settingsEqual(x[k], y[k]))
}

/** The name a workspace shows: its own, else its folder's. */
export function workspaceDisplayName(path: string, settings: WorkspaceSettings): string {
  return settings.name ?? workspaceName(path)
}
