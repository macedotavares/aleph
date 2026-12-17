// The update service's state (docs/plans/test-releases.md): the main process
// checks the releases repository, downloads in the background and says where it
// stands; the window draws a button once a download is ready, and Settings ›
// About draws the rest. This computer's alone: nothing of it reaches a workspace.

export type UpdateState =
  /** Nothing to do: never checked, or the last check found this build current. */
  | { phase: 'idle'; checkedAt: number | null }
  | { phase: 'checking' }
  /** A newer build exists and Update automatically is off: the person starts the download. */
  | { phase: 'available'; version: string }
  | { phase: 'downloading'; version: string; percent: number }
  /** Downloaded and ready: Restart to update installs it. */
  | { phase: 'ready'; version: string }
  /** The last check or download failed, in one line, at `checkedAt`. */
  | { phase: 'failed'; reason: string; checkedAt: number }
  /** This build can't update itself: an unpackaged build, or one the e2e runs drive. */
  | { phase: 'off' }

/** Settings › About › Updates: this computer's choice. */
export interface UpdateSettings {
  /** Download a new build as soon as it is found. On unless turned off. */
  auto: boolean
}

/** What the window reads: where the service stands, and this computer's choice. */
export interface UpdateAnswer {
  state: UpdateState
  settings: UpdateSettings
}

export const UPDATE_SETTINGS_DEFAULT: UpdateSettings = { auto: true }

/** `raw` as the update settings: automatic unless written off. */
export function readUpdateSettings(raw: unknown): UpdateSettings {
  const r = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return { auto: r['auto'] !== false }
}
