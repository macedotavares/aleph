import { useEffect, useRef, useState } from 'react'
import type { Block, PropertyDefinition, TypedValue } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import type { ClauseDraft } from './SearchSetupPanel.js'

interface SearchClauseRowProps {
  clause: ClauseDraft
  propertyById: Map<string, PropertyDefinition>
  definitions: PropertyDefinition[]
  onChange: (patch: Partial<ClauseDraft>) => void
  onRemove: () => void
  formatPropertyName: (name: string) => string
}

export function SearchClauseRow({
  clause,
  propertyById,
  definitions,
  onChange,
  onRemove,
  formatPropertyName,
}: SearchClauseRowProps) {
  return (
    <div className="search-setup-row search-clause-row">
      <button
        className={`search-clause-not${clause.not ? ' is-active' : ''}`}
        title={clause.not ? 'Excluded (NOT)' : 'Included'}
        onClick={() => onChange({ not: !clause.not })}
      >
        {clause.not ? 'not' : 'is'}
      </button>
      {clause.kind === 'tag' ? (
        <TagClauseEditor
          tag={clause.tag}
          onChange={(tag) => onChange({ tag })}
        />
      ) : (
        <PropertyClauseEditor
          clause={clause}
          definitions={definitions}
          propertyById={propertyById}
          onChange={onChange}
          formatPropertyName={formatPropertyName}
        />
      )}
      <button
        className="search-clause-remove"
        title="Remove clause"
        onClick={onRemove}
      >
        ×
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tag clause: free-text input with debounced suggestions.
// ---------------------------------------------------------------------------

function TagClauseEditor({
  tag,
  onChange,
}: {
  tag: string
  onChange: (tag: string) => void
}) {
  const [draft, setDraft] = useState(tag)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setDraft(tag)
  }, [tag])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      localDataService.searchTags(draft).then((tags) => {
        if (!cancelled) setSuggestions(tags)
      })
    }, 100)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [draft])

  // Close on outside click.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="search-clause-tag" ref={wrapRef}>
      <span className="search-clause-prefix">tag</span>
      <input
        type="text"
        className="search-clause-input"
        value={draft}
        placeholder="tag name"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setDraft(e.target.value)
          setOpen(true)
        }}
        onBlur={() => onChange(draft.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onChange(draft.trim())
            setOpen(false)
          }
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && suggestions.length > 0 && (
        <div className="search-clause-suggestions">
          {suggestions.slice(0, 8).map((s) => (
            <button
              key={s}
              className="search-clause-suggestion"
              onMouseDown={(e) => {
                // Use mousedown so this fires before the input's blur handler
                // can swap a possibly empty draft back in.
                e.preventDefault()
                setDraft(s)
                onChange(s)
                setOpen(false)
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Property clause: property picker + multi-select value chips.
// ---------------------------------------------------------------------------

function PropertyClauseEditor({
  clause,
  definitions,
  propertyById,
  onChange,
  formatPropertyName,
}: {
  clause: Extract<ClauseDraft, { kind: 'property' }>
  definitions: PropertyDefinition[]
  propertyById: Map<string, PropertyDefinition>
  onChange: (patch: Partial<ClauseDraft>) => void
  formatPropertyName: (name: string) => string
}) {
  const def = propertyById.get(clause.propertyId)
  const [picker, setPicker] = useState<{
    candidates: Block[]
    open: boolean
    query: string
  }>({ candidates: [], open: false, query: '' })
  const wrapRef = useRef<HTMLDivElement>(null)

  // Load candidate values whenever the property changes or the picker opens.
  useEffect(() => {
    if (!picker.open || !clause.propertyId) return
    let cancelled = false
    localDataService
      .getPropertyValueSuggestions(clause.propertyId, picker.query, null)
      .then((blocks) => {
        if (!cancelled) setPicker((p) => ({ ...p, candidates: blocks }))
      })
    return () => {
      cancelled = true
    }
  }, [clause.propertyId, picker.open, picker.query])

  useEffect(() => {
    if (!picker.open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPicker((p) => ({ ...p, open: false }))
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [picker.open])

  const toggleValue = (block: Block) => {
    const existing = clause.values.find((v) => v.refBlockId === block.id)
    let next: TypedValue[]
    if (existing) {
      next = clause.values.filter((v) => v.refBlockId !== block.id)
    } else {
      const valueType = def?.type ?? 'text'
      next = [
        ...clause.values,
        { type: valueType, raw: block.content, refBlockId: block.id },
      ]
    }
    onChange({ values: next })
  }

  return (
    <div className="search-clause-property" ref={wrapRef}>
      <select
        className="search-clause-property-select"
        value={clause.propertyId}
        onChange={(e) =>
          onChange({ propertyId: e.target.value, values: [] })
        }
      >
        {definitions.length === 0 && (
          <option value="" disabled>
            no properties yet
          </option>
        )}
        {definitions.map((d) => (
          <option key={d.id} value={d.id}>
            {formatPropertyName(d.name)}
          </option>
        ))}
      </select>
      <span className="search-clause-prefix">in</span>
      <div className="search-clause-values">
        {clause.values.map((v) => (
          <span key={v.refBlockId ?? v.raw} className="search-clause-chip">
            {v.raw || '(empty)'}
            <button
              className="search-clause-chip-remove"
              onClick={() =>
                onChange({
                  values: clause.values.filter(
                    (x) => (x.refBlockId ?? x.raw) !== (v.refBlockId ?? v.raw),
                  ),
                })
              }
            >
              ×
            </button>
          </span>
        ))}
        <button
          className="search-clause-add-value"
          onClick={() => setPicker((p) => ({ ...p, open: !p.open, query: '' }))}
        >
          + value
        </button>
        {picker.open && (
          <div className="search-clause-suggestions">
            <input
              type="text"
              className="search-clause-input search-clause-suggestion-search"
              autoFocus
              value={picker.query}
              placeholder="search values"
              onChange={(e) =>
                setPicker((p) => ({ ...p, query: e.target.value }))
              }
            />
            {picker.candidates.length === 0 && (
              <div className="search-clause-suggestion-empty">
                No values yet.
              </div>
            )}
            {picker.candidates.map((c) => {
              const selected = clause.values.some((v) => v.refBlockId === c.id)
              return (
                <button
                  key={c.id}
                  className={`search-clause-suggestion${
                    selected ? ' is-selected' : ''
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    toggleValue(c)
                  }}
                >
                  {c.content}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
