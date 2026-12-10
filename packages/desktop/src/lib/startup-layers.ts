import type { WorkspaceStatus } from '@aleph/shared'

/**
 * The startup screens as layers (#1380, docs/plans/startup-screens.md): the
 * screen shown now, and any that are fading out over it or over the
 * workspace. A screen that leaves keeps its own instance, its words as they
 * were, until its fade ends, so nothing jumps while it goes.
 */

/** Which screen a status shows: the ground before any status, the opening wait, or the setup screen; none once the workspace is ready. */
export type StartupKind = 'ground' | 'opening' | 'setup'

export interface StartupLayer {
  /** Stable for the layer's life, so a leaving screen keeps its instance. */
  key: number
  kind: StartupKind
  /** The status the screen shows: its last, while it leaves. */
  status: WorkspaceStatus | null
  leaving: boolean
}

export function startupKind(status: WorkspaceStatus | null): StartupKind | null {
  if (status === null) return 'ground'
  if (status.status === 'ready') return null
  return status.status === 'opening' ? 'opening' : 'setup'
}

/**
 * The layers after a new status. The same kind of screen takes the status in
 * place; another kind, or the workspace, sends the shown screen out (it fades
 * over what comes) and the new screen, if any, comes in beneath it.
 */
export function nextStartupLayers(layers: StartupLayer[], status: WorkspaceStatus | null, key: number): StartupLayer[] {
  const kind = startupKind(status)
  const shown = layers.find((l) => !l.leaving)
  if (shown?.kind === kind) {
    return layers.map((l) => (l === shown ? { ...l, status } : l))
  }
  const out = layers.map((l) => (l.leaving ? l : { ...l, leaving: true }))
  return kind === null ? out : [...out, { key, kind, status, leaving: false }]
}

/** The layers once a leaving one's fade has ended. */
export function withoutStartupLayer(layers: StartupLayer[], key: number): StartupLayer[] {
  return layers.filter((l) => l.key !== key)
}
