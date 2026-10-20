import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_WORKSPACE_SETTINGS, type WorkspaceSettings } from '@aleph/shared'
import { getWorkspaceSettings, onWorkspaceSettingsChanged, setWorkspaceSettings } from '../lib/ipc.js'

/**
 * The workspace's own settings, from `.aleph/settings.json` in its folder
 * (docs/plans/workspace-settings.md). A change in any window reaches every
 * one; a change a sync brought is read when the window next takes focus.
 */
export function useWorkspaceSettings(): {
  settings: WorkspaceSettings
  loaded: boolean
  update: (patch: Partial<WorkspaceSettings>) => Promise<void>
} {
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_WORKSPACE_SETTINGS)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let live = true
    const read = () => {
      void getWorkspaceSettings().then((s) => {
        if (!live) return
        setSettings((prev) => (same(prev, s) ? prev : s))
        setLoaded(true)
      })
    }
    read()
    const stop = onWorkspaceSettingsChanged((s) => setSettings(s))
    window.addEventListener('focus', read)
    return () => {
      live = false
      stop()
      window.removeEventListener('focus', read)
    }
  }, [])

  const update = useCallback(async (patch: Partial<WorkspaceSettings>) => {
    const next = await setWorkspaceSettings(patch)
    if (next !== null) setSettings(next)
  }, [])

  return { settings, loaded, update }
}

function same(a: WorkspaceSettings, b: WorkspaceSettings): boolean {
  return a.name === b.name && a.emoji === b.emoji
}
