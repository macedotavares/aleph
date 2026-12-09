import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { LIBRARY_BLOCK_ID, NO_VIEW, PROPERTIES_BLOCK_ID, isRestingView, present, restingView, shownFieldIds, type BlockView, type ViewSortKey } from '@aleph/shared'
import { PortaledAutocomplete } from './AutocompletePopups.js'
import { Icon } from './Icon.js'
import { Select } from './buttons/Select.js'
import { SegmentedControl } from './buttons/SegmentedControl.js'
import { Switch } from './buttons/Switch.js'
import { useDismiss } from '../hooks/useDismiss.js'
import { useBlock } from '../hooks/useBlock.js'
import { useChildren, WHOLE_LIST } from '../hooks/useChildren.js'
import { useFieldName } from '../hooks/useFieldName.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { outlineArea } from '../lib/chrome.js'
import { contentToPlainText } from '../lib/render-links.js'
import { LibraryFilterRow, useLibraryFilter } from './LibraryFilter.js'
import { SearchSetupPanel } from './SearchSetupPanel.js'
import type { QuerySource } from '../lib/search-draft.js'
import { Button } from './buttons/Button.js'

// "View…" (V1, docs/plans/views.md): how the list under a block shows.
// Sort by its text, its times or a field, either way; group by a field;
// hide completed tasks. Each change is saved at once, one undo step, and
// kept in the file on the block; the file keeps your order. The fields
// offered are those that apply to the list's rows, and the one set, by its
// name even once it has left the Properties anchor (a field in the trash,
// until the next open settles it). Clear takes the whole view off at once
// (the Library back to its own, Created, newest first, 2026-11-13),
// one undo step. The panel reads the view again on each change to the block
// or its list, so an undo while it is open shows here (2026-10-11). The
// Library's panel starts with its filter, All or Orphans (2026-10-14), which
// Clear takes off too. Show lists the fields each row shows at its end, the
// sort's own by default, each taken off by its ×, more added from the
// fields that apply; a search node's adds Paths, each result's path above it
// (`:SHOW:`, 2026-10-14). Filter keeps the rows a search node's criteria
// match, each under its parents, with the search node's own editor
// (docs/plans/view-filter.md); a search node lists by its query and has no
// filter, nor Completed but to turn off one its file holds (your answers
// of 2026-11-14). The Library has Filter too, combined with its Show: the
// list shows the nodes both keep, its filter testing its own nodes alone
// (docs/plans/library-filter.md).
//
// Its layout (your answer of 2026-11-20): one line of settings, Sort, Group,
// Show, Completed and Paths, each a label and its control at one distance,
// wrapping where the panel is narrow; Filter's label on a line of its own
// with its editor open under it, from the panel's left edge; Clear at the
// foot's right. Kept to the outline area, clear of the sidebar, and no wider
// than the room it has there. It pops from its chip as every overlay does
// (motion rule: the overlay's pop), and its rows change in place.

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
  anchorEl,
  trigger,
  onClose,
}: {
  blockId: string
  anchorEl: HTMLElement | null
  /** The control that opened the panel, which a press then closes it from. */
  trigger?: HTMLElement | null
  onClose: () => void
}) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const controlId = useId()
  useDismiss(surfaceRef, onClose, { trigger })
  const { bump } = useDataVersion()
  const [view, setView] = useState<BlockView | null>(null)
  const [applicable, setApplicable] = useState<ReadonlySet<string> | null>(null)
  const { items: definitions } = useChildren(PROPERTIES_BLOCK_ID, true, WHOLE_LIST)
  const blockVersion = useTopicVersion(`block:${blockId}`)
  const childrenVersion = useTopicVersion(`children:${blockId}`)
  const searchVersion = useTopicVersion(`search:${blockId}`)
  const sortFieldId = view?.sort?.by === 'field' ? view.sort.propertyId : null
  const sortFieldName = useFieldName(sortFieldId)
  const groupFieldName = useFieldName(view?.groupPropertyId ?? null)
  const libraryFilter = useLibraryFilter(blockId)
  const { block } = useBlock(blockId)
  const isSearch = block?.kind === 'search'
  // Kept inside the outline area, clear of the sidebar, measured at each placement.
  const inOutlineArea = useCallback(() => outlineArea(anchorEl), [anchorEl])
  // The filter is kept in the view, read fresh at each save: the panel's
  // other rows may have changed the view since it opened.
  const filterSource = useRef<QuerySource>({
    load: async () => (await localDataService.getBlockView(blockId))?.where ?? null,
    save: async (where) => {
      const now = (await localDataService.getBlockView(blockId)) ?? NO_VIEW
      await localDataService.setBlockView(blockId, { ...now, where })
    },
  })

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
  }, [blockId, blockVersion, childrenVersion, searchVersion])

  const save = async (next: BlockView) => {
    setView(next)
    await localDataService.setBlockView(blockId, next)
    bump()
  }

  if (view === null || applicable === null) return null
  const shown = shownFieldIds(view)
  const set = new Set([view.sort?.propertyId, view.groupPropertyId, ...shown].filter((id): id is string => id != null))
  const fields = definitions
    .map((d) => ({ id: d.block.id, name: contentToPlainText(d.block.content).trim() }))
    .filter((f) => f.name !== '' && (applicable.has(f.id) || set.has(f.id)))
    .sort((a, b) => a.name.localeCompare(b.name))
  for (const [id, name] of [[sortFieldId, sortFieldName], [view.groupPropertyId, groupFieldName]] as const) {
    if (id !== null && !fields.some((f) => f.id === id)) fields.push({ id, name })
  }
  const sortBy = (value: string) => {
    if (value === NONE) return void save({ ...view, sort: null })
    const [by, id] = value.startsWith('field:') ? ['field', value.slice('field:'.length)] : [value, null]
    void save({ ...view, sort: { by: by as ViewSortKey, propertyId: id, desc: view.sort?.desc ?? false } })
  }

  return (
    <PortaledAutocomplete className="view-panel" anchorEl={anchorEl} surfaceRef={surfaceRef} boundary={inOutlineArea}>
      <div className="view-panel-body" role="group" aria-label="View">
        <div className="view-panel-line">
          {libraryFilter !== null && <LibraryFilterRow filter={libraryFilter} />}
          <div className="view-panel-field">
            <label className="view-panel-label" htmlFor={`${controlId}-sort`}>
              Sort
            </label>
            <div className="view-panel-control">
              <Select id={`${controlId}-sort`} aria-label="Sort by" value={sortValue(view)} onChange={(e) => { sortBy(e.target.value) }}>
                {/* The Library keeps its own order and is always sorted (your note of 2026-11-23). */}
                {blockId !== LIBRARY_BLOCK_ID && <option value={NONE}>Your order</option>}
                <option value="text">Text</option>
                <option value="created">Date created</option>
                <option value="edited">Date edited</option>
                {fields.map((f) => (
                  <option key={f.id} value={`field:${f.id}`}>
                    {f.name}
                  </option>
                ))}
              </Select>
              {view.sort !== null && (
                <SegmentedControl
                  segments={DIRECTIONS}
                  value={view.sort.desc ? 'desc' : 'asc'}
                  onChange={(d) => void save({ ...view, sort: { ...present(view.sort), desc: d === 'desc' } })}
                  label="Sort direction"
                />
              )}
            </div>
          </div>
          <div className="view-panel-field">
            <label className="view-panel-label" htmlFor={`${controlId}-group`}>
              Group
            </label>
            <Select
              id={`${controlId}-group`}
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
          </div>
          {/* Nothing to show, and no field the rows have: no field. */}
          {(shown.length > 0 || fields.length > 0) && (
            <div className="view-panel-field view-panel-field--show">
              <span className="view-panel-label">Show</span>
              <div className="view-panel-show">
                {shown.map((id) => (
                  <ShownField key={id} id={id} onRemove={() => void save({ ...view, showFields: shown.filter((s) => s !== id) })} />
                ))}
                {fields.some((f) => !shown.includes(f.id)) && (
                  <Select
                    aria-label="Show a field"
                    value={NONE}
                    onChange={(e) => {
                      if (e.target.value !== NONE) void save({ ...view, showFields: [...shown, e.target.value] })
                    }}
                  >
                    <option value={NONE}>{shown.length === 0 ? 'Nothing' : 'Add a field'}</option>
                    {fields
                      .filter((f) => !shown.includes(f.id))
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                  </Select>
                )}
              </div>
            </div>
          )}
          {(!isSearch || view.hideDone) && (
            <div className="view-panel-field">
              <span className="view-panel-label">Completed</span>
              <SegmentedControl
                segments={COMPLETED}
                value={view.hideDone ? 'hide' : 'show'}
                onChange={(c) => void save({ ...view, hideDone: c === 'hide' })}
                label="Completed tasks"
              />
            </div>
          )}
          {isSearch && (
            <label className="view-panel-field">
              <span className="view-panel-label">Paths</span>
              <Switch checked={view.showPath} onChange={(on) => void save({ ...view, showPath: on })} label="Show each result's path" />
            </label>
          )}
        </div>
        {!isSearch && (
          <div className="view-panel-row--filter">
            <span className="view-panel-label">Filter</span>
            <div className="view-panel-filter">
              <SearchSetupPanel blockId={blockId} source={filterSource.current} bare />
            </div>
          </div>
        )}
        {(!isRestingView(blockId, view) || libraryFilter?.value === 'orphans') && (
          <div className="view-panel-footer">
            <Button
              variant="ghost"
              onMouseDown={(e) => { e.preventDefault() }}
              onClick={() => {
                libraryFilter?.set('all')
                if (!isRestingView(blockId, view)) void save(restingView(blockId))
              }}
            >
              Clear
            </Button>
          </div>
        )}
      </div>
    </PortaledAutocomplete>
  )
}

/** A field the rows show, by its name, even once it is in the trash; × stops showing it. */
function ShownField({ id, onRemove }: { id: string; onRemove: () => void }) {
  const name = useFieldName(id)
  return (
    <span className="search-clause-chip">
      {name}
      <button
        type="button"
        className="search-clause-chip-remove"
        aria-label={`Stop showing ${name}`}
        onMouseDown={(e) => { e.preventDefault() }}
        onClick={onRemove}
      >
        <Icon name="dismiss" size={12} />
      </button>
    </span>
  )
}
