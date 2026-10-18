import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_SIDEBAR_SETTINGS, type SidebarSettings } from '@aleph/shared'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'

/** Bumped when the sidebar's settings change, so the sidebar and Settings › Sidebar agree. */
export const SIDEBAR_SETTINGS_TOPIC = 'sidebar-settings'

/**
 * The workspace's sidebar settings (TASKS.md, Sidebar, 2026-10-18), and a
 * change to them, kept by the main process and shown at once.
 */
export function useSidebarSettings(): {
  settings: SidebarSettings
  loaded: boolean
  update: (next: SidebarSettings) => void
} {
  const version = useTopicVersion(SIDEBAR_SETTINGS_TOPIC)
  const { bump } = useDataVersion()
  const [settings, setSettings] = useState<SidebarSettings>(DEFAULT_SIDEBAR_SETTINGS)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let cancelled = false
    localDataService
      .getSidebarSettings()
      .then((s) => {
        if (cancelled) return
        setSettings(s)
        setLoaded(true)
      })
      .catch(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
  }, [version])
  const update = useCallback((next: SidebarSettings) => {
    setSettings(next)
    void localDataService.setSidebarSettings(next).then(() => bump([SIDEBAR_SETTINGS_TOPIC])).catch(() => {})
  }, [bump])
  return { settings, loaded, update }
}
