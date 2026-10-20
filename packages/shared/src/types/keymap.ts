import { QUICK_CAPTURE_ACTION } from './capture.js'

/**
 * Custom keyboard shortcuts (K2, docs/plans/custom-shortcuts.md): an action's
 * id to the keys the user gave it (`Mod+Shift+K`), or null for none. An
 * action not named keeps its default. A global action's keys work in every
 * app and are this Mac's, in app data; every other action's are the
 * workspace's, in its settings (docs/plans/v2-self-contained-workspace.md).
 */
export type Keymap = Record<string, string | null>

/** The actions whose keys work in every app, held by the main process (W2): this Mac's, never a workspace's. */
export const GLOBAL_ACTIONS: readonly string[] = [QUICK_CAPTURE_ACTION]

export function isGlobalAction(id: string): boolean {
  return GLOBAL_ACTIONS.includes(id)
}

/** A keymap as stored, its entries that aren't keys or null dropped. */
export function readKeymap(raw: unknown): Keymap {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Keymap = {}
  for (const [id, keys] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof keys === 'string' || keys === null) out[id] = keys
  }
  return out
}

/** The global actions' keys, this Mac's, apart from the rest, the workspace's. */
export function splitKeymap(keymap: Keymap): { global: Keymap; workspace: Keymap } {
  const global: Keymap = {}
  const workspace: Keymap = {}
  for (const [id, keys] of Object.entries(keymap)) (isGlobalAction(id) ? global : workspace)[id] = keys
  return { global, workspace }
}
