import { useCallback } from 'react'
import { useSelectionContext } from '../contexts/SelectionContext.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { visibleRows } from '../lib/selection-rows.js'

/**
 * Shift+↑/↓ past the edge of a row's text selects the row, and from there
 * the selection grows a row at a time (`useSelectionActions`), as in Tana
 * and Logseq. The returned call starts it from the editor or pill `from`;
 * it returns false when `from` is not in a selectable row (the hoisted
 * title, a search node's setup), and the key keeps its text meaning.
 */
export function useKeyboardRowSelection(): (
  from: HTMLElement,
  dir: 'up' | 'down',
  empty: boolean,
) => boolean {
  const { setSelectedIds, anchorRef } = useSelectionContext()
  const { containerRef } = useOutlinerContext()
  return useCallback(
    (from, dir, empty) => {
      const container = containerRef.current
      const row = from.closest<HTMLElement>('.outline-item-row[data-row-key]')
      if (!container || !row) return false
      const rows = visibleRows(container)
      const at = rows.indexOf(row)
      if (at < 0) return false
      // An empty row goes when it loses focus, so the selection starts from
      // the row it heads for.
      const start = empty ? rows[at + (dir === 'up' ? -1 : 1)] : row
      const key = start?.dataset.rowKey
      if (!key) return false
      anchorRef.current = key
      setSelectedIds(new Set([key]))
      from.blur()
      // The text the first presses selected goes too, as a marquee drops it:
      // left in the DOM, it came back whole when focus returned to the row,
      // and typing replaced it.
      document.getSelection()?.removeAllRanges()
      return true
    },
    [containerRef, setSelectedIds, anchorRef],
  )
}
