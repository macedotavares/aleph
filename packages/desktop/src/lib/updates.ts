import { useSyncExternalStore } from 'react'
import { UPDATE_SETTINGS_DEFAULT, type UpdateSettings, type UpdateState } from '@aleph/shared'

// The update service in the window (docs/plans/test-releases.md): where it
// stands and this computer's choice. The main process keeps both; the window
// takes its word at the first read and every change after. Until the first
// answer the state is `off`, so no button shows for a frame it may not keep.

let state: UpdateState = { phase: 'off' }
let settings: UpdateSettings = UPDATE_SETTINGS_DEFAULT
const listeners = new Set<() => void>()

function take(next: { state?: UpdateState; settings?: UpdateSettings }): void {
  let changed = false
  if (next.state !== undefined && JSON.stringify(next.state) !== JSON.stringify(state)) {
    state = next.state
    changed = true
  }
  if (next.settings !== undefined && next.settings.auto !== settings.auto) {
    settings = next.settings
    changed = true
  }
  if (changed) for (const l of listeners) l()
}

let started = false
function start(): void {
  if (started) return
  started = true
  void window.aleph.updateState().then(take, () => {})
  window.aleph.onUpdateState((s) => {
    take({ state: s })
  })
}

function subscribe(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The update service's state, kept current in every window. */
export function useUpdateState(): UpdateState {
  return useSyncExternalStore(subscribe, () => state)
}

/** This computer's choice: download a new build as soon as it is found. */
export function useUpdateSettings(): UpdateSettings {
  return useSyncExternalStore(subscribe, () => settings)
}

export const checkForUpdates = (): Promise<void> => window.aleph.checkForUpdates()
export const downloadUpdate = (): Promise<void> => window.aleph.downloadUpdate()
export const installUpdate = (): Promise<void> => window.aleph.installUpdate()

/** Turns Update automatically on or off. */
export async function setUpdateAuto(on: boolean): Promise<void> {
  take(await window.aleph.setUpdateAuto(on))
}

/** The state as one line for Settings › About › Updates. */
export function updateLine(s: UpdateState, time: (at: number) => string): string {
  switch (s.phase) {
    case 'off':
      return 'This copy of Aleph doesn’t update itself.'
    case 'idle':
      return s.checkedAt === null ? 'Aleph hasn’t checked yet.' : `Aleph is up to date. Checked at ${time(s.checkedAt)}.`
    case 'checking':
      return 'Checking for a new version…'
    case 'available':
      return `Version ${s.version} is available.`
    case 'downloading':
      return `Downloading version ${s.version}, ${String(s.percent)}%.`
    case 'ready':
      return `Version ${s.version} is ready. Aleph installs it when you restart.`
    case 'failed':
      return `Aleph couldn’t check for updates: ${s.reason} Tried at ${time(s.checkedAt)}.`
  }
}
