// The devices that share the workspace (EA13c, docs/plans/ea13-devices-in-sync.md,
// What you see): Settings › Workspace lists them, read-only, from each
// device's file in the folder's `.aleph/devices/`.

import type { WorkspaceDevices } from '@aleph/shared'
import type { Ctx } from './context.js'

/** This computer first, then the others; null without the document, which names this computer. */
export function listDevices(ctx: Ctx): WorkspaceDevices | null {
  return ctx.devices?.list() ?? null
}
