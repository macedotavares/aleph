import { useSyncExternalStore } from 'react'
import { settingsEqual, type WorkspaceSettings } from '@aleph/shared'
import { getWorkspaceSettings, onWorkspaceSettingsChanged, setWorkspaceSettings, workspaceSettingsSync } from './ipc.js'

// The workspace's settings in this window (docs/plans/workspace-settings.md,
// docs/plans/v2-self-contained-workspace.md): one store. It is read from the
// main process as the window boots, synchronously, so the colours and the
// text apply before the first paint; then it takes the main process's word
// of every change, made in any window; then it reads them again as the
// window takes focus, for a change a sync brought. The colours, the text,
// Calendar, spellcheck, Previews, the shortcuts and the Sidebar page read
// their sections here.

let current: WorkspaceSettings | null = null
const listeners = new Set<() => void>()
/** Changes this window sent and hasn't heard back about: word of the settings meanwhile is older than what it shows. */
let pending = 0

/** The workspace's settings, as this window has them. */
export function workspaceSettings(): WorkspaceSettings {
  return (current ??= workspaceSettingsSync())
}

/**
 * Take `next`. A section that holds the same keeps its object, so a reader
 * of one section hears only of its own changes.
 */
function take(next: WorkspaceSettings): void {
  const prev = current
  if (prev !== null) {
    const kept: Record<string, unknown> = { ...next }
    let changed = false
    for (const key of Object.keys(next) as Array<keyof WorkspaceSettings>) {
      if (settingsEqual(prev[key], next[key])) kept[key] = prev[key]
      else changed = true
    }
    if (!changed) return
    current = kept as unknown as WorkspaceSettings
  } else {
    current = next
  }
  for (const l of listeners) l()
}

/** The settings as the main process holds them, read before the first paint. */
export function loadWorkspaceSettings(): WorkspaceSettings {
  take(workspaceSettingsSync())
  return workspaceSettings()
}

export function subscribeWorkspaceSettings(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** One section of the settings; re-renders on a change to it alone. */
export function useWorkspaceSetting<K extends keyof WorkspaceSettings>(key: K): WorkspaceSettings[K] {
  return useSyncExternalStore(subscribeWorkspaceSettings, () => workspaceSettings()[key])
}

/**
 * Change the settings: shown in this window at once, then kept by the main
 * process, which tells every window. `write` sends the change, `patch`
 * itself by default, a whole section at a time, and answers with the
 * settings as they now stand; with no bridge the change stays in the window.
 */
export async function changeWorkspaceSettings(
  patch: Partial<WorkspaceSettings>,
  write: () => Promise<WorkspaceSettings | null> = () => setWorkspaceSettings(patch),
): Promise<void> {
  take({ ...workspaceSettings(), ...patch })
  pending += 1
  try {
    const next = await write()
    // The last change sent answers for the ones before it.
    if (pending === 1 && next !== null) take(next)
  } catch (err) {
    console.error('[settings] not kept:', err)
  } finally {
    pending -= 1
  }
}

/** The main process's word of a change, and a read again as the window takes focus. Installed at boot. */
export function followWorkspaceSettings(): void {
  onWorkspaceSettingsChanged((next) => {
    if (pending === 0) take(next)
  })
  window.addEventListener('focus', () => {
    void getWorkspaceSettings().then((next) => {
      if (pending === 0 && next !== null) take(next)
    })
  })
}
