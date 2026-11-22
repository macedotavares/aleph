import { useEffect, useRef, useState } from 'react'
import { NO_VIEW, PROPERTIES_BLOCK_ID, isRestingView, restingView, type BlockView } from '@aleph/shared'
import { useChildren, WHOLE_LIST } from '../hooks/useChildren.js'
import { useFieldName } from '../hooks/useFieldName.js'
import { contentToPlainText } from '../lib/render-links.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { ViewPanel } from './ViewPanel.js'
import { useLibraryFilter } from './LibraryFilter.js'
import { Button } from './buttons/Button.js'

// A list's view, named under its row while the list is open and under its
// page's title (V1, docs/plans/views.md), so a list out of your order says
// why, in few words ("Created ↓ · By status · Done hidden"), the sentence in
// its tooltip. A click opens View…; "Clear" beside it takes the view off at
// once, one undo step (review, 2026-10-09). The Library's says "Orphans"
// while it lists them alone, and its Clear lists all of it again; its own
// view, Created, newest first, it doesn't name, and Clear brings it back
// (2026-11-13). Fields the
// rows show besides the sort's, and a search node's paths, are named too
// (`:SHOW:`, 2026-10-14). A filter says how many rows it matches of how
// many the list holds, "Filtered: 3 of 12" (docs/plans/view-filter.md).

const SORT_WORDS = { text: 'Text', created: 'Created', edited: 'Edited' } as const

export function ViewChip({ blockId, view: own }: { blockId: string; view: BlockView }) {
  // The list's resting view names nothing.
  const view = isRestingView(blockId, own) ? NO_VIEW : own
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const { bump } = useDataVersion()
  const libraryFilter = useLibraryFilter(blockId)
  const orphansOnly = libraryFilter?.value === 'orphans'
  const clear = async () => {
    libraryFilter?.set('all')
    if (isRestingView(blockId, own)) return
    await localDataService.setBlockView(blockId, restingView(blockId))
    bump()
  }
  const sortField = useFieldName(view.sort?.by === 'field' ? view.sort.propertyId : null)
  const groupField = useFieldName(view.groupPropertyId)
  const counts = useFilterCounts(blockId, view.where != null)
  const parts: string[] = []
  const said: string[] = []
  if (orphansOnly) {
    parts.push('Orphans')
    said.push('Only the nodes nothing links to, with no place outside the Library.')
  }
  if (view.sort !== null) {
    const by = view.sort.by === 'field' ? sortField : SORT_WORDS[view.sort.by]
    parts.push(`${by} ${view.sort.desc ? '↓' : '↑'}`)
    said.push(`Sorted by ${by}, ${view.sort.desc ? 'high to low' : 'low to high'}.`)
  }
  if (view.groupPropertyId !== null) {
    parts.push(`By ${groupField}`)
    said.push(`Grouped by ${groupField}.`)
  }
  if (view.hideDone) {
    parts.push('Done hidden')
    said.push('Completed tasks hidden.')
  }
  if (view.where != null) {
    parts.push(counts === null ? 'Filtered' : `Filtered: ${counts.matched} of ${counts.total}`)
    said.push(counts === null ? 'Only the rows the filter matches, under their parents.' : `${counts.matched} of the ${counts.total} rows under it match the filter, each shown under its parents.`)
  }
  if (view.showPath) {
    parts.push('Paths')
    said.push('Each result shows its path above it.')
  }
  const shown = view.showFields !== null && view.showFields.length > 0 ? view.showFields : null
  if (parts.length === 0 && shown === null) return null
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="view-chip chip chip--muted row-inline-chip"
        title={said.join(' ')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        {parts.join(' · ')}
        {shown !== null && <ShownNames ids={shown} lead={parts.length > 0} />}
      </button>
      <Button
        variant="text"
        className="view-chip-clear"
        title="Take the view off"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void clear()}
      >
        Clear
      </Button>
      {open && (
        <ViewPanel blockId={blockId} anchorEl={ref.current} trigger={ref.current} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

/** A filtered list's count of the rows its filter matches, read again as its rows change. */
function useFilterCounts(blockId: string, filtered: boolean): { matched: number; total: number } | null {
  const [counts, setCounts] = useState<{ matched: number; total: number } | null>(null)
  const version = useTopicVersion(`children:${blockId}`)
  useEffect(() => {
    if (!filtered) return setCounts(null)
    let live = true
    void localDataService.getListFilterCounts(blockId).then((c) => live && setCounts(c))
    return () => {
      live = false
    }
  }, [blockId, filtered, version])
  return counts
}

/** The fields the view lists for its rows to show, by name, with their own tooltip. */
function ShownNames({ ids, lead }: { ids: readonly string[]; lead: boolean }) {
  const { items: definitions } = useChildren(PROPERTIES_BLOCK_ID, true, WHOLE_LIST)
  const names = ids.map((id) => {
    const def = definitions.find((d) => d.block.id === id)
    return (def === undefined ? '' : contentToPlainText(def.block.content).trim()) || 'a field'
  })
  return (
    <span title={`Each row shows ${names.join(', ')} at its end.`}>
      {lead ? ' · ' : ''}Shows {names.join(', ')}
    </span>
  )
}
