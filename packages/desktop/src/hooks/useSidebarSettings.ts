import { useCallback } from 'react'
import type { SidebarSettings } from '@aleph/shared'
import { changeWorkspaceSettings, useWorkspaceSetting } from '../lib/workspace-settings.js'

/**
 * The workspace's sidebar settings (TASKS.md, Sidebar, 2026-10-18), kept in
 * its settings (docs/plans/v2-self-contained-workspace.md), and a change to
 * them, shown at once in every window.
 */
export function useSidebarSettings(): {
  settings: SidebarSettings
  update: (next: SidebarSettings) => void
} {
  const settings = useWorkspaceSetting('sidebar')
  const update = useCallback((next: SidebarSettings) => {
    void changeWorkspaceSettings({ sidebar: next })
  }, [])
  return { settings, update }
}
