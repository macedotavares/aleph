// App preferences the main process acts on, in `app-preferences.json` in app
// data. The renderer keeps its own (the theme, in localStorage); these are
// the ones the main process needs before, or without, the window.
//
// Record activity, since the main process records half the activity log
// itself; the custom shortcuts (K2, docs/plans/custom-shortcuts.md), which
// quick capture's global key (W2) will read here; and each site's answer
// about web previews (MD3), with
// whether a link's page is read before its site is asked, which the main
// process checks before it fetches anything.
//
// One store per app, shared: each keeps the file in memory, so a second one
// would write back what it read before the other's change.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Keymap, PreviewSites } from '@aleph/shared'

// Beside Chromium's own `Preferences` file, hence the name.
const FILE_NAME = 'app-preferences.json'

export interface Preferences {
  /** Settings › Storage › Record activity. On unless turned off. */
  recordActivity: boolean
  /** Settings › Shortcuts: the keys the user changed, by action. */
  keymap: Keymap
  /** Settings › Previews (MD3): each site's answer to "Show previews from …?". */
  previewSites: PreviewSites
  /**
   * Settings › Previews › Read pages before asking: a link's page is read
   * before its site is asked, so the question comes only with something to
   * show (2026-10-16). On unless turned off.
   */
  previewReadAhead: boolean
}

const DEFAULTS: Preferences = { recordActivity: true, keymap: {}, previewSites: {}, previewReadAhead: true }

/** The previews' answers as stored, entries that aren't yes or no dropped. */
function readPreviewSites(raw: unknown): PreviewSites {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: PreviewSites = {}
  for (const [site, yes] of Object.entries(raw as Record<string, unknown>)) if (typeof yes === 'boolean') out[site] = yes
  return out
}

/** A keymap as stored, its entries that aren't keys or null dropped. */
function readKeymap(raw: unknown): Keymap {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Keymap = {}
  for (const [id, keys] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof keys === 'string' || keys === null) out[id] = keys
  }
  return out
}

function read(appDataDir: string): Preferences {
  const path = join(appDataDir, FILE_NAME)
  if (!existsSync(path)) return { ...DEFAULTS }
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    return {
      recordActivity: typeof raw['recordActivity'] === 'boolean' ? raw['recordActivity'] : DEFAULTS.recordActivity,
      keymap: readKeymap(raw['keymap']),
      previewSites: readPreviewSites(raw['previewSites']),
      previewReadAhead: typeof raw['previewReadAhead'] === 'boolean' ? raw['previewReadAhead'] : DEFAULTS.previewReadAhead,
    }
  } catch {
    // A corrupt file falls back to the defaults; the next change rewrites it.
    return { ...DEFAULTS }
  }
}

/** The preferences, read once and kept; a change writes them through. */
export interface PreferenceStore {
  get(): Preferences
  set(patch: Partial<Preferences>): void
}

export function preferenceStore(appDataDir: string): PreferenceStore {
  let current: Preferences | null = null
  return {
    get: () => (current ??= read(appDataDir)),
    set: patch => {
      current = { ...(current ?? read(appDataDir)), ...patch }
      mkdirSync(appDataDir, { recursive: true })
      writeFileSync(join(appDataDir, FILE_NAME), `${JSON.stringify(current, null, 2)}\n`, 'utf8')
    },
  }
}
