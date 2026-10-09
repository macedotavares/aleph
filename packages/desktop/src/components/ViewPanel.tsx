import { useEffect, useRef, useState } from 'react'
import { NO_VIEW, PROPERTIES_BLOCK_ID, isNoView, type BlockView, type ViewSortKey } from '@aleph/shared'
import { PortaledAutocomplete } from './AutocompletePopups.js'
import { Select } from './buttons/Select.js'
import { SegmentedControl } from './buttons/SegmentedControl.js'
import { useDismiss } from '../hooks/useDismiss.js'
import { useChildren } from '../hooks/useChildren.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { contentToPlainText } from '../lib/render-links.js'

// "View…" (V1, docs/plans/views.md): how the list under a block shows.
// Sort by its text, its times or a field, either way; group by a field;
// hide completed tasks. Each change is saved at once, one undo step, and
// kept in the file on the block; the file keeps your order. The fields
// offered are those that apply to the list's rows, and the one set. Clear
// takes the whole view off at once, one undo step.

const NONE = ''

const DIRECTIONS = [
  { id: 'asc', label: 'Ascending' },
  { id: 'desc', label: 'Descending' },
] as const

const COMPLETED = [
  { id: 'show', label: 'Show' },
  { id: 'hide', label: 'Hide' },
] as const

/** A sort's key in the select: one of the three, or `field:<id>`. */
function sortValue(view: BlockView): string {
  const s = view.sort
  if (s === null) return NONE
  return s.by === 'field' ? `field:${s.propertyId ?? ''}` : s.by
}

export function ViewPanel({
  blockId,
  parentBlockId,
  anchorEl,
  trigger,
  onClose,
}: {
  blockId: string
  /** The list the block's own row sits in, whose chip on the row shows the view. */
  parentBlockId: string | null
  anchorEl: HTMLElement | null
  /** The control that opened the panel, which a press then closes it from. */
  trigger?: HTMLElement | null
  onClose: () => void
}) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  useDismiss(surfaceRef, onClose, { trigger })
  const { bump } = useDataVersion()
  const [view, setView] = useState<BlockView | null>(null)
  const [applicable, setApplicable] = useState<ReadonlySet<string> | null>(null)
  const { items: definitions } = useChildren(PROPERTIES_BLOCK_ID)

  useEffect(() => {
    let cancelled = false
    void Promise.all([localDataService.getBlockView(blockId), localDataService.viewFieldIds(blockId)]).then(([v, ids]) => {
      if (cancelled) return
      setView(v ?? NO_VIEW)
      setApplicable(new Set(ids))
    })
    return () => {
      cancelled = true
    }
  }, [blockId])

  const save = async (next: BlockView) => {
    setView(next)
    await localDataService.setBlockView(blockId, next)
    bump([`children:${blockId}`, `block:${blockId}`, `search:${blockId}`, ...(parentBlockId ? [`children:${parentBlockId}`] : [])])
  }

  if (view === null || applicable === null) return null
  const set = new Set([view.sort?.propertyId, view.groupPropertyId].filter((id): id is string => id != null))
  const fields = definitions
    .map((d) => ({ id: d.block.id, name: contentToPlainText(d.block.content).trim() }))
    .filter((f) => f.name !== '' && (applicable.has(f.id) || set.has(f.id)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const sortBy = (value: string) => {
    if (value === NONE) return void save({ ...view, sort: null })
    const [by, id] = value.startsWith('field:') ? ['field', value.slice('field:'.length)] : [value, null]
    void save({ ...view, sort: { by: by as ViewSortKey, propertyId: id, desc: view.sort?.desc ?? false } })
  }

  return (
    <PortaledAutocomplete className="view-panel" anchorEl={anchorEl} surfaceRef={surfaceRef}>
      <div className="view-panel-body" role="group" aria-label="View">
        <label className="view-panel-row">
          <span className="view-panel-label">Sort</span>
          <Select className="select" aria-label="Sort by" value={sortValue(view)} onChange={(e) => sortBy(e.target.value)}>
            <option value={NONE}>Your order</option>
            <option value="text">Text</option>
            <option value="created">Date created</option>
            <option value="edited">Date edited</option>
            {fields.map((f) => (
              <option key={f.id} value={`field:${f.id}`}>
                {f.name}
              </option>
            ))}
          </Select>
        </label>
        {view.sort !== null && (
          <div className="view-panel-row">
            <span className="view-panel-label" />
            <SegmentedControl
              segments={DIRECTIONS}
              value={view.sort.desc ? 'desc' : 'asc'}
              onChange={(d) => void save({ ...view, sort: { ...view.sort!, desc: d === 'desc' } })}
              label="Sort direction"
            />
          </div>
        )}
        <label className="view-panel-row">
          <span className="view-panel-label">Group</span>
          <Select
            className="select"
            aria-label="Group by"
            value={view.groupPropertyId ?? NONE}
            onChange={(e) => void save({ ...view, groupPropertyId: e.target.value === NONE ? null : e.target.value })}
          >
            <option value={NONE}>None</option>
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
        </label>
        <div className="view-panel-row">
          <span className="view-panel-label">Completed</span>
          <SegmentedControl
            segments={COMPLETED}
            value={view.hideDone ? 'hide' : 'show'}
            onChange={(c) => void save({ ...view, hideDone: c === 'hide' })}
            label="Completed tasks"
          />
        </div>
        {!isNoView(view) && (
          <div className="view-panel-footer">
            <button type="button" className="btn btn--ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => void save(NO_VIEW)}>
              Clear
            </button>
          </div>
        )}
      </div>
    </PortaledAutocomplete>
  )
}
