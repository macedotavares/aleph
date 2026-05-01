import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

// IDs in this context are per-row keys (placementId or `value:<valueId>`),
// not raw block IDs — a clone block has the same blockId at multiple rows
// but each row carries a distinct row-key.
interface SelectionContextValue {
  selectedIds: Set<string>
  setSelectedIds: (ids: Set<string>) => void
  clear: () => void
  isSelected: (rowKey: string) => boolean
}

const SelectionContext = createContext<SelectionContextValue>({
  selectedIds: new Set(),
  setSelectedIds: () => {},
  clear: () => {},
  isSelected: () => false,
})

export function useSelectionContext() {
  return useContext(SelectionContext)
}

// Holds the set of block IDs covered by the active marquee selection.
// Scoped per Outliner instance — selection clears naturally when the
// provider unmounts (e.g. switching sections).
export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selectedIds, setSelectedIdsState] = useState<Set<string>>(() => new Set())

  const setSelectedIds = useCallback((ids: Set<string>) => {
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
    setSelectedIdsState((prev) => (prev.size === 0 ? prev : new Set()))
  }, [])

  const isSelected = useCallback((rowKey: string) => selectedIds.has(rowKey), [selectedIds])

  const value = useMemo(
    () => ({ selectedIds, setSelectedIds, clear, isSelected }),
    [selectedIds, setSelectedIds, clear, isSelected],
  )

  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}
