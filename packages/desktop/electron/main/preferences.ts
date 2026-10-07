// App preferences the main process acts on, in `app-preferences.json` in app
// data. The renderer keeps its own (the theme, in localStorage); these are
// the ones the main process needs before, or without, the window.
//
// One so far: Record walks (TR2, docs/plans/trails.md), since the main
// process records half the walk log itself.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Beside Chromium's own `Preferences` file, hence the name.
const FILE_NAME = 'app-preferences.json'

export interface Preferences {
  /** Settings › Trails › Record walks. On unless turned off. */
  recordWalks: boolean
}

const DEFAULTS: Preferences = { recordWalks: true }

function read(appDataDir: string): Preferences {
  const path = join(appDataDir, FILE_NAME)
  if (!existsSync(path)) return { ...DEFAULTS }
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    return { recordWalks: typeof raw['recordWalks'] === 'boolean' ? raw['recordWalks'] : DEFAULTS.recordWalks }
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
