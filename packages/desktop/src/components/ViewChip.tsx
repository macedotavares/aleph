import { useRef, useState } from 'react'
import { NO_VIEW, isNoView, type BlockView } from '@aleph/shared'
import { useFieldName } from '../hooks/useFieldName.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { ViewPanel } from './ViewPanel.js'
import { useLibraryFilter } from './LibraryFilter.js'

// A list's view, named under its row while the list is open and under its
// page's title (V1, docs/plans/views.md), so a list out of your order says
// why, in few words ("Created ↓ · By status · Done hidden"), the sentence in
// its tooltip. A click opens View…; "Clear" beside it takes the view off at
// once, one undo step (review, 2026-10-09). The Library's says "Orphans"
// while it lists them alone, and its Clear lists all of it again.

const SORT_WORDS = { text: 'Text', created: 'Created', edited: 'Edited' } as const

export function ViewChip({ blockId, parentBlockId, view }: { blockId: string; parentBlockId: string | null; view: BlockView }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const { bump } = useDataVersion()
  const libraryFilter = useLibraryFilter(blockId)
  const orphansOnly = libraryFilter?.value === 'orphans'
  const clear = async () => {
    libraryFilter?.set('all')
    if (isNoView(view)) return
    await localDataService.setBlockView(blockId, NO_VIEW)
    bump([`children:${blockId}`, `block:${blockId}`, `search:${blockId}`, ...(parentBlockId ? [`children:${parentBlockId}`] : [])])
  }
  const sortField = useFieldName(view.sort?.by === 'field' ? view.sort.propertyId : null)
  const groupField = useFieldName(view.groupPropertyId)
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
  if (parts.length === 0) return null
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
      </button>
      <button
        type="button"
        className="view-chip-clear"
        title="Take the view off"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void clear()}
      >
        Clear
      </button>
      {open && (
        <ViewPanel blockId={blockId} parentBlockId={parentBlockId} anchorEl={ref.current} trigger={ref.current} onClose={() => setOpen(false)} />
      )}
    </>
  )
}
