import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LIBRARY_BLOCK_ID, generateKeyBetween, type Block } from '@aleph/shared'
import { usePropertyDefinitions } from '../hooks/usePropertyDefinitions.js'
import { useBlock } from '../hooks/useBlock.js'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useResolvedOptions } from '../hooks/useResolvedOptions.js'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { PortaledAutocomplete } from './AutocompletePopups.js'
import { contentToPlainText } from '../lib/render-links.js'

// Configuration panel rendered when the hoisted block is a property
// definition (Stage 3, options-as-nodes). Lets the user add / remove
// option sources and previews the runtime-resolved option set.
//
// Each source is a block reference. Resolution at render time:
//   - leaf block          → the source IS the option
//   - block with children → its children are the options
//   - search-kind block   → its search results are the options
//
// The strict-options invariant is enforced on the value editor side
// (PropertyValueOutlineItem). Here we only manage the source list.

export function PropertyDefOptionsPanel({ blockId }: { blockId: string }) {
  const { definitions, update } = usePropertyDefinitions()
  const def = useMemo(() => definitions.find(d => d.id === blockId), [definitions, blockId])

  // Hide the panel for non-property-def blocks (e.g. when the hoisted
  // block is a regular tagged block — the caller wraps in a defs check
  // too but defending here keeps the component reusable).
  if (!def) return null

  return (
    <div className="property-def-options-panel">
      <div className="property-def-options-header">Options</div>
      <PropertyDefOptionsList
        def={def}
        update={update}
      />
    </div>
  )
}

function PropertyDefOptionsList({
  def,
  update,
}: {
  def: { id: string; name: string; type: string; multi: boolean; optionSourceIds?: string[] }
  update: (
    id: string,
    name: string,
    propType: string,
    multi: boolean,
    optionSourceIds?: string[] | null,
  ) => Promise<unknown>
}) {
  const sourceIds = def.optionSourceIds ?? []
  const { options: resolvedOptions, loading } = useResolvedOptions(sourceIds.length > 0 ? sourceIds : null)
  const [addingMode, setAddingMode] = useState(false)

  const persistSources = useCallback(
    async (next: string[]) => {
      await update(def.id, def.name, def.type, def.multi, next)
    },
    [def.id, def.name, def.type, def.multi, update],
  )

  const removeSource = useCallback(
    async (idx: number) => {
      const next = sourceIds.filter((_, i) => i !== idx)
      await persistSources(next)
    },
    [sourceIds, persistSources],
  )

  const appendSource = useCallback(
    async (newId: string) => {
      if (sourceIds.includes(newId)) return
      const next = [...sourceIds, newId]
      await persistSources(next)
    },
    [sourceIds, persistSources],
  )

  return (
    <div className="property-def-options-list">
      {sourceIds.length === 0 && !addingMode && (
        <div className="property-def-options-empty">No options configured.</div>
      )}
      {sourceIds.map((sid, idx) => (
        <PropertyDefOptionSourceRow
          key={sid}
          sourceId={sid}
          onRemove={() => { void removeSource(idx) }}
        />
      ))}
      {sourceIds.length > 0 && (
        <div className="property-def-options-summary">
          {loading
            ? '…'
            : `${resolvedOptions.length} option${resolvedOptions.length === 1 ? '' : 's'} resolved`}
        </div>
      )}
      {addingMode ? (
        <PropertyDefOptionSourceAdder
          excludeIds={new Set(sourceIds)}
          onPick={async (id) => {
            await appendSource(id)
            setAddingMode(false)
          }}
          onCancel={() => setAddingMode(false)}
        />
      ) : (
        <button
          type="button"
          className="property-def-options-add"
          onClick={() => setAddingMode(true)}
        >
          + option source
        </button>
      )}
    </div>
  )
}

function PropertyDefOptionSourceRow({
  sourceId,
  onRemove,
}: {
  sourceId: string
  onRemove: () => void
}) {
  const { block } = useBlock(sourceId)
  const label = block ? contentToPlainText(block.content ?? '').trim() : ''

  // Quick preview of what this source resolves to.
  const { options, loading } = useResolvedOptions([sourceId])

  return (
    <div className="property-def-options-row">
      <span className="property-def-options-source-label">
        {label || <em>(missing)</em>}
      </span>
      <span className="property-def-options-source-meta">
        {loading
          ? '…'
          : options.length === 1 && options[0]?.block.block.id === sourceId
            ? 'leaf'
            : `${options.length} option${options.length === 1 ? '' : 's'}`}
      </span>
      <button
        type="button"
        className="property-def-options-remove"
        onClick={onRemove}
        title="Remove from options"
      >
        ×
      </button>
    </div>
  )
}

function PropertyDefOptionSourceAdder({
  excludeIds,
  onPick,
  onCancel,
}: {
  excludeIds: Set<string>
  onPick: (blockId: string) => Promise<void>
  onCancel: () => void
}) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const { bump } = useDataVersion()
  const results = useSearchBlocks(query.trim().length > 0 ? query : null)
  const filtered = useMemo(
    () => results.filter(r => !excludeIds.has(r.block.id)).slice(0, 8),
    [results, excludeIds],
  )
  const [selectedIndex, setSelectedIndex] = useState(0)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])
  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  const handleSelect = useCallback(
    async (block: Block) => {
      await onPick(block.id)
    },
    [onPick],
  )

  // Create a new Library block from the typed query and use it as a
  // source. Useful when no existing option matches what the user wants.
  const createAndPick = useCallback(
    async () => {
      const label = query.trim()
      if (label.length === 0) return
      const fresh = await localDataService.createBlock(
        label,
        null,
        LIBRARY_BLOCK_ID,
        generateKeyBetween(null, null),
      )
      bump()
      await onPick(fresh.block.id)
    },
    [query, bump, onPick],
  )

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex(i => Math.min(i + 1, filtered.length - 1))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex(i => Math.max(i - 1, 0))
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const r = filtered[selectedIndex]
        if (r) {
          void handleSelect(r.block)
        } else if (query.trim().length > 0) {
          void createAndPick()
        }
      }
    },
    [filtered, selectedIndex, handleSelect, query, createAndPick, onCancel],
  )

  return (
    <div className="property-def-options-adder">
      <input
        ref={inputRef}
        type="text"
        className="property-def-options-adder-input"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Search or create a block to use as a source…"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      {filtered.length > 0 && (
        <PortaledAutocomplete>
          {filtered.map((r, i) => {
            const text = contentToPlainText(r.block.content ?? '').trim()
            return (
              <button
                key={r.block.id}
                className={`mention-autocomplete-item${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); void handleSelect(r.block) }}
              >
                {text || <em>(empty)</em>}
              </button>
            )
          })}
          {query.trim().length > 0 && (
            <button
              className="mention-autocomplete-create"
              onMouseDown={(e) => { e.preventDefault(); void createAndPick() }}
            >
              + create "{query.trim()}" as a new option block
            </button>
          )}
        </PortaledAutocomplete>
      )}
    </div>
  )
}
