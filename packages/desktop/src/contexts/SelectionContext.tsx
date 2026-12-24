import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

/**
 * What can be done to the whole selection, registered by the shell that
 * owns the outline's container (`useSelectionActions`). A row's menu reads
 * these to offer "Move N blocks to…" and "Delete N blocks".
 */
export interface SelectionActions {
  deleteSelected: () => Promise<void>
  moveSelectedTo: (destinationId: string) => Promise<void>
  /** Copies of the selected rows, each run's after it (docs/plans/rows-on-the-clipboard.md). */
  duplicateSelected: () => Promise<void>
  /** Tab and Shift+Tab on the selection: what the rows' toolbar runs (backlog #112). */
  indentSelected: () => Promise<void>
  outdentSelected: () => Promise<void>
  /** Block ids of the rows a batch acts on (top-most selected). */
  selectedBlockIds: () => string[]
  /** Those rows' places, in the order shown: what Put under a new row takes (backlog #143). */
  selectedRows: () => PlacedRow[]
}

/** A row of the outline by its place: the placement it stands for, its node and the list it is in. */
export interface PlacedRow {
  placementId: string
  blockId: string
  parentId: string
}

// IDs in this context are per-row keys (placementId or `value:<valueId>`),
// not raw block IDs — a clone block has the same blockId at multiple rows
// but each row carries a distinct row-key.
interface SelectionContextValue {
  selectedIds: Set<string>
  /** `by` says who made the selection; left out, the maker stays what it was. */
  setSelectedIds: (ids: Set<string>, by?: 'keyboard' | 'mouse') => void
  clear: () => void
  isSelected: (rowKey: string) => boolean
  /**
   * The row Shift+click measures a range from: the last Cmd+clicked row, or
   * the first row a marquee took. Not state — nothing renders from it.
   */
  anchorRef: React.MutableRefObject<string | null>
  /**
   * True while the selection was made from the keyboard (Shift+↑/↓ from a
   * row's text), false once the mouse made or changed it. A plain ↑ or ↓
   * ends a keyboard selection on the row it came from, and a mouse
   * selection on its top or bottom row (backlog #1767). Not state.
   */
  viaKeyboardRef: React.MutableRefObject<boolean>
  actionsRef: React.MutableRefObject<SelectionActions | null>
}

const SelectionContext = createContext<SelectionContextValue>({
  selectedIds: new Set(),
  setSelectedIds: () => {},
  clear: () => {},
  isSelected: () => false,
  anchorRef: { current: null },
  viaKeyboardRef: { current: false },
  actionsRef: { current: null },
})

export function useSelectionContext() {
  return useContext(SelectionContext)
}

// Holds the set of row keys in the active selection. Scoped per Outliner
// instance — selection clears naturally when the provider unmounts (e.g.
// switching sections).
export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selectedIds, setSelectedIdsState] = useState<Set<string>>(() => new Set())
  const anchorRef = useRef<string | null>(null)
  const viaKeyboardRef = useRef(false)
  const actionsRef = useRef<SelectionActions | null>(null)

  const setSelectedIds = useCallback((ids: Set<string>, by?: 'keyboard' | 'mouse') => {
    if (by !== undefined) viaKeyboardRef.current = by === 'keyboard'
    setSelectedIdsState((prev) => {
      // Bail out when the new set is identical to the previous one — avoids
      // re-rendering every row on every mousemove during marquee drag.
      if (prev.size === ids.size) {
        let same = true
        for (const id of ids) {
          if (!prev.has(id)) { same = false; break }
        }
        if (same) return prev
      }
      return ids
    })
  }, [])

  const clear = useCallback(() => {
    anchorRef.current = null
    viaKeyboardRef.current = false
    setSelectedIdsState((prev) => (prev.size === 0 ? prev : new Set()))
  }, [])

  const isSelected = useCallback((rowKey: string) => selectedIds.has(rowKey), [selectedIds])

  const value = useMemo(
    () => ({ selectedIds, setSelectedIds, clear, isSelected, anchorRef, viaKeyboardRef, actionsRef }),
    [selectedIds, setSelectedIds, clear, isSelected],
  )

  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}
