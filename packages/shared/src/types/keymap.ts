/**
 * Custom keyboard shortcuts (K2, docs/plans/custom-shortcuts.md): an action's
 * id to the keys the user gave it (`Mod+Shift+K`), or null for none. An
 * action not named keeps its default. Kept in app data, not in a workspace:
 * the keys are the person's, wherever they work.
 */
export type Keymap = Record<string, string | null>
