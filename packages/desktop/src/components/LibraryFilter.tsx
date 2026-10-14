// The Library's filter (O7): all of it, or only its orphans — nodes with no
// place outside the Library that nothing links to, left for the user to
// delete or move to Home. A row of the Library's View… panel (2026-10-14),
// held by the Library's outline while it is open and never written to the
// file: the View button's dot and the chip under the title say it is on.

import { createContext, useContext } from 'react'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { useChildren } from '../hooks/useChildren.js'
import { SegmentedControl } from './buttons/SegmentedControl.js'

export type LibraryFilterValue = 'all' | 'orphans'

export interface LibraryFilterState {
  value: LibraryFilterValue
  set: (value: LibraryFilterValue) => void
}

export const LibraryFilterContext = createContext<LibraryFilterState | null>(null)

/** The Library's filter, on the Library's own page; null anywhere else. */
export function useLibraryFilter(blockId: string): LibraryFilterState | null {
  const filter = useContext(LibraryFilterContext)
  return blockId === LIBRARY_BLOCK_ID ? filter : null
}

/** Whether the list under `blockId` is the Library showing its orphans alone. */
export function useOrphansOnly(blockId: string): boolean {
  return useLibraryFilter(blockId)?.value === 'orphans'
}

/** The View… panel's row for it. */
export function LibraryFilterRow({ filter }: { filter: LibraryFilterState }) {
  const { items } = useChildren(LIBRARY_BLOCK_ID)
  const orphanCount = items.filter((i) => i.orphan === true).length
  return (
    <div className="view-panel-row">
      <span className="view-panel-label">Show</span>
      <SegmentedControl
        segments={[
          { id: 'all', label: 'All' },
          { id: 'orphans', label: `Orphans (${orphanCount})` },
        ]}
        value={filter.value}
        onChange={filter.set}
        label="Library filter"
      />
    </div>
  )
}
