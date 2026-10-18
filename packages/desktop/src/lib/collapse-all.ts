// Collapse All (TASKS.md, Outliner, your answers of 2026-10-18): the
// palette's command, with no keys of its own (Settings › Shortcuts can give
// it some). It folds every row of the view in front, a page, a day or the
// continuous calendar, mounted or not; the outline takes it as an event
// (`useOutlinerShortcuts`).

export const COLLAPSE_ALL_EVENT = 'aleph:collapse-all'

/** Fold every row of the outline in front: the one holding focus, else the main column's. */
export function collapseAll(): void {
  const active = document.activeElement
  const holding = active instanceof HTMLElement ? active.closest<HTMLElement>('.outliner') : null
  const outline = holding ?? document.querySelector<HTMLElement>('.app-main:not(.app-main--side) .outliner')
  outline?.dispatchEvent(new CustomEvent(COLLAPSE_ALL_EVENT))
}
