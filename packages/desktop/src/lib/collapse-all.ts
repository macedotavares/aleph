// Collapse All (TASKS.md, Outliner, your answers of 2026-10-18): the
// palette's command, with no keys of its own (Settings › Shortcuts can give
// it some). It folds every row of the view in front, a page, a day or the
// continuous calendar, mounted or not; the outline takes it as an event
// (`useOutlinerShortcuts`). Collapse all but this branch (#149) is the same
// event, the caret's branch left as it is.

export const COLLAPSE_ALL_EVENT = 'aleph:collapse-all'

/** Fold every row of the outline in front: the one holding focus, else the main column's. */
export function collapseAll(): void {
  fold(false)
}

/**
 * Collapse all but this branch (#149): the same fold, with the caret's row,
 * the rows over it and the rows under it left as they are. With no caret in
 * a row, every row folds.
 */
export function collapseOthers(): void {
  fold(true)
}

function fold(branch: boolean): void {
  const active = document.activeElement
  const holding = active instanceof HTMLElement ? active.closest<HTMLElement>('.outliner') : null
  const outline = holding ?? document.querySelector<HTMLElement>('.app-main:not(.app-main--side) .outliner')
  outline?.dispatchEvent(new CustomEvent(COLLAPSE_ALL_EVENT, { detail: { branch } }))
}
