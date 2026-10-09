import { useRef, useState } from 'react'
import { NO_VIEW, type BlockView } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { contentToPlainText } from '../lib/render-links.js'
import { ViewPanel } from './ViewPanel.js'

// A list's view, named on its row and its page's title (V1,
// docs/plans/views.md), so a list out of your order says why, in few words
// ("Created ↓ · By status · Done hidden"), the sentence in its tooltip. A
// click opens View…; "Clear" beside it takes the view off at once, one undo
// step (review, 2026-10-09).

const SORT_WORDS = { text: 'Text', created: 'Created', edited: 'Edited' } as const

function useFieldName(id: string | null): string {
  const { block } = useBlock(id ?? '')
  return id === null ? '' : contentToPlainText(block?.content ?? '').trim() || 'a field'
}

export function ViewChip({ blockId, parentBlockId, view }: { blockId: string; parentBlockId: string | null; view: BlockView }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const { bump } = useDataVersion()
  const clear = async () => {
    await localDataService.setBlockView(blockId, NO_VIEW)
    bump([`children:${blockId}`, `block:${blockId}`, `search:${blockId}`, ...(parentBlockId ? [`children:${parentBlockId}`] : [])])
  }
  const sortField = useFieldName(view.sort?.by === 'field' ? view.sort.propertyId : null)
  const groupField = useFieldName(view.groupPropertyId)
  const parts: string[] = []
  const said: string[] = []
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
