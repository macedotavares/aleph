import type { ViewLayout } from '@aleph/shared'

// A layout's switch in View… waits, inside the view's cross-fade, for the
// rows under the list to show in their new dress (docs/plans/document-view.md,
// States and motion; design-system D45, D154 and D155).

/** The class the rows under a list take in each layout; none for the outline. */
const LAYOUT_DRESS: Record<ViewLayout, string | null> = { outline: null, document: 'doc-row', tabs: 'tab-panel-row', cards: 'card-row' }

/** How long a layout's switch waits for its rows before the fade goes ahead: the view gate's cap. */
export const LAYOUT_WAIT_MS = 300

/** How often the wait looks at the rows: about a frame's time. */
const LOOK_MS = 16

/**
 * Settles once the rows under `listId` show in `layout`, or at the cap: the
 * cross-fade holds the old picture until then, so the list arrives whole in
 * its new dress (docs/plans/document-view.md, States and motion).
 *
 * It looks on a timer, never on an animation frame: a view transition draws
 * no frame while its update runs, so a frame asked for there came only when
 * Chromium gave the transition up, 4 s on, and every switch held the window
 * that long (backlog #1646; D45: the wait is IPC and timers).
 */
export function layoutShown(listId: string, layout: ViewLayout): Promise<void> {
  const shown = () => {
    const row = document.querySelector(`.app-main .outline-item-row[data-parent-block-id="${CSS.escape(listId)}"]`)
    if (row === null) return true
    const item = row.closest('.outline-item')
    const dress = LAYOUT_DRESS[layout]
    return Object.values(LAYOUT_DRESS).every((c) => c === null || item?.classList.contains(c) === (c === dress))
  }
  const from = performance.now()
  return new Promise((resolve) => {
    const look = () => {
      if (shown() || performance.now() - from >= LAYOUT_WAIT_MS) resolve()
      else window.setTimeout(look, LOOK_MS)
    }
    look()
  })
}
