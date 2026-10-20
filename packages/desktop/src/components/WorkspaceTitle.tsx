import { useEffect } from 'react'
import { workspaceDisplayName } from '@aleph/shared'
import { useWorkspaceSettings } from '../hooks/useWorkspaceSettings.js'

/**
 * The window's title is the workspace's name, its own or its folder's
 * (docs/plans/workspace-settings.md): what the Window menu, Mission Control
 * and the Dock's menu list. Draws nothing.
 */
export function WorkspaceTitle({ path }: { path: string | null }) {
  const { settings } = useWorkspaceSettings()
  useEffect(() => {
    document.title = path === null ? 'Aleph' : workspaceDisplayName(path, settings)
  }, [path, settings])
  return null
}
