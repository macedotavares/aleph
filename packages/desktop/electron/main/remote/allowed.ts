// The instances the reader said yes to (docs/plans/n5-remote-nodes.md, D18):
// Aleph asks nothing of an instance until a paste of its address, the typed
// form or "Read as a node" says yes to it. The answers are kept beside the
// previews' sites in the workspace's settings, so Settings › Previews lists
// them, and each is written the way a preview site's answer is.

import type { WorkspaceSettings } from '@aleph/shared'
import { updateWorkspaceSettings, workspaceSettings } from '../workspace-settings.js'

/** Each instance of the workspace in `folder` by its domain, true where the reader said yes. */
export function instancesOf(folder: string): Record<string, boolean> {
  return workspaceSettings(folder).previews.instances
}

/** Whether the reader said yes to reading from the instance at `domain`, in the workspace in `folder`. */
export function allowed(folder: string, domain: string): boolean {
  return instancesOf(folder)[domain] === true
}

/** Keeps the reader's answer for the instance at `domain`, and answers the settings it leaves. */
export function allow(folder: string, domain: string, yes: boolean): WorkspaceSettings {
  return updateWorkspaceSettings(folder, ({ previews }) => ({ previews: { ...previews, instances: { ...previews.instances, [domain]: yes } } }))
}
