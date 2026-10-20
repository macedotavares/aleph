// Spellcheck in what you write (Miguel's design of 2026-10-08, TASKS.md,
// Outliner): off by default, a switch in Settings › Appearance; the
// system's text replacements apply either way. The workspace's, kept in its
// settings as the text settings are (docs/plans/v2-self-contained-workspace.md),
// and read by every content editor (a row, a note, a hoisted title, a
// file's name) through `useSpellcheck`; the search boxes, the pickers and
// code stay unchecked.

import { changeWorkspaceSettings, useWorkspaceSetting } from './workspace-settings.js'

export function setSpellcheck(on: boolean): void {
  void changeWorkspaceSettings({ spellcheck: on })
}

/** Whether the content editors check spelling; re-renders on a change, made in any window. */
export function useSpellcheck(): boolean {
  return useWorkspaceSetting('spellcheck')
}
