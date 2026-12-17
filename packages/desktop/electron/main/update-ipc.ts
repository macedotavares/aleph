// The update service's channels and its start (docs/plans/test-releases.md):
// the window reads the state, asks for a check, a download or the restart,
// and is told each change. Routing only: the states are `./updates.ts`'s.

import { BrowserWindow } from 'electron'
import type { UpdateAnswer, UpdateState } from '@aleph/shared'
import { handleFromApp } from './ipc/guard.js'
import type { PreferenceStore } from './preferences.js'
import { canUpdate, electronUpdaterPort } from './updater-port.js'
import { createUpdateService, type UpdateService } from './updates.js'

const PHASES = new Set(['idle', 'checking', 'available', 'downloading', 'ready', 'failed', 'off'])

/**
 * `ALEPH_UPDATE_STATE`, a state as JSON, starts the service there: the e2e runs
 * draw the button without a release to download. Anything else is ignored.
 */
function initialFromEnv(raw: string | undefined): UpdateState | undefined {
  if (raw === undefined || raw === '') return undefined
  try {
    const value: unknown = JSON.parse(raw)
    if (value === null || typeof value !== 'object') return undefined
    const phase = (value as { phase?: unknown }).phase
    return typeof phase === 'string' && PHASES.has(phase) ? (value as UpdateState) : undefined
  } catch {
    // why: a state that isn't JSON is no state to start from.
    return undefined
  }
}

export function startUpdates(preferences: PreferenceStore): UpdateService {
  const service = createUpdateService({
    port: canUpdate() ? electronUpdaterPort() : null,
    settings: () => preferences.get().updates,
    saveSettings: (updates) => {
      preferences.set({ updates })
    },
    changed: (state) => {
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send('aleph:update-state', state)
    },
    initial: initialFromEnv(process.env['ALEPH_UPDATE_STATE']),
  })
  const answer = (): UpdateAnswer => ({ state: service.state(), settings: service.settings() })
  handleFromApp('aleph:update_state', answer)
  handleFromApp('aleph:update_check', () => {
    service.check()
  })
  handleFromApp('aleph:update_download', () => {
    service.download()
  })
  handleFromApp('aleph:update_install', () => {
    service.install()
  })
  handleFromApp('aleph:update_set_auto', (_e, on: unknown) => {
    service.setAuto(on === true)
    return answer()
  })
  service.start()
  return service
}
