// The Library's filter (O7): all of it, or only its orphans — nodes with no
// place outside the Library that nothing links to, left for the user to
// delete or move to Home. A row of the Library's View… panel (2026-10-14),
// held by the Library's outline while it is open and never written to the
// file: the View button's dot and the chip under the title say it is on.
// Show works with the panel's Filter (docs/plans/library-filter.md): the
// list shows what both keep, the orphans the filter matches.

import { createContext, useContext, useEffect, useState } from 'react'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { childrenTopic, useTopicVersions } from '../contexts/DataVersion.js'
import { GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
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

/**
 * How many orphans the Library holds: its orphans' list read for its length
 * alone (EA10, docs/plans/ea10-long-lists-by-window.md), where the panel
 * read the Library whole to count them. Read again when the Library's list
 * changes, and once the writes pause, since a node can become one by a link
 * to it going.
 */
function useOrphanCount(): number | null {
  const version = useTopicVersions([childrenTopic(LIBRARY_BLOCK_ID), GRAPH_SETTLED_TOPIC])
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    let current = true
    void localDataService
      .readChildrenWindows([{ parentId: LIBRARY_BLOCK_ID, at: { index: 0 }, count: 0, orphansOnly: true }])
      .then(([window]) => {
        if (current) setCount(window?.length ?? 0)
      })
    return () => { current = false }
  }, [version])
  return count
}

/** The View… panel's row for it. */
export function LibraryFilterRow({ filter }: { filter: LibraryFilterState }) {
  const orphanCount = useOrphanCount()
  return (
    <div className="view-panel-field">
      <span className="view-panel-label">Show</span>
      <SegmentedControl
        segments={[
          { id: 'all', label: 'All' },
          { id: 'orphans', label: orphanCount === null ? 'Orphans' : `Orphans (${orphanCount})` },
        ]}
        value={filter.value}
        onChange={filter.set}
        label="Library filter"
      />
    </div>
  )
}
