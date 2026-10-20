import { useSyncExternalStore } from 'react'
import type { WorkspaceSettings } from '@aleph/shared'
import { changeWorkspaceSettings, subscribeWorkspaceSettings, workspaceSettings } from '../lib/workspace-settings.js'

/**
 * The workspace's own settings, from `.aleph/settings.json` in its folder
 * (docs/plans/workspace-settings.md), as the window's store of them holds
 * them (lib/workspace-settings.ts): a change in any window reaches every
 * one; a change a sync brought is read when the window next takes focus.
 */
export function useWorkspaceSettings(): {
  settings: WorkspaceSettings
  update: (patch: Partial<WorkspaceSettings>) => Promise<void>
} {
  const settings = useSyncExternalStore(subscribeWorkspaceSettings, workspaceSettings)
  return { settings, update: changeWorkspaceSettings }
}
