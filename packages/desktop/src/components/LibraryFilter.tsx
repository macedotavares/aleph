// The Library's filter (O7): all of it, or only its orphans — nodes with no
// place outside the Library that nothing links to, left for the user to
// delete or move to Home. A row of the Library's View… panel (2026-10-14),
// held by the Library's outline while it is open and never written to the
// file: the View button's dot and the chip under the title say it is on.
// Show works with the panel's Filter (docs/plans/library-filter.md): the
// list shows what both keep, the orphans the filter matches.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { childrenTopic, DataVersionContext, useTopicVersions } from '../contexts/DataVersion.js'
import { GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { SegmentedControl } from './buttons/SegmentedControl.js'

type LibraryFilterValue = 'all' | 'orphans'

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
 * The Library's Show, All or Orphans, held by its outline. Setting it reads
 * the list as it will show first and hands it to the list's mount, as a
 * page read ahead of its view is (`usePrefetchPage`), so no commit shows
 * the Library without its rows (motion rule 2, #1828).
 */
export function useLibraryShow(): LibraryFilterState {
  const [value, setValue] = useState<LibraryFilterValue>('all')
  const { getVersion, primeChildren, readList } = useContext(DataVersionContext)
  const asked = useRef(0)
  const set = useCallback(
    (next: LibraryFilterValue) => {
      const ask = ++asked.current
      const readAt = getVersion(childrenTopic(LIBRARY_BLOCK_ID))
      const land = () => {
        if (asked.current === ask) setValue(next)
      }
      void readList(LIBRARY_BLOCK_ID, { ...(next === 'orphans' ? { orphansOnly: true } : {}), within: [LIBRARY_BLOCK_ID] }).then((held) => {
        if (asked.current === ask) primeChildren(LIBRARY_BLOCK_ID, held, { readAt })
        land()
      }, land)
    },
    [getVersion, primeChildren, readList],
  )
  return useMemo(() => ({ value, set }), [value, set])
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
