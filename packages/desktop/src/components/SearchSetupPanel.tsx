import { useEffect, useMemo, useRef, useState } from 'react'
import type { FilterNode, PropertyDefinition, SearchQuery, TypedValue } from '@aleph/shared'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { usePropertyDefinitions } from '../hooks/usePropertyDefinitions.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { SearchClauseRow } from './SearchClauseRow.js'
import { formatPropertyName } from '../lib/property-display.js'

// ---------------------------------------------------------------------------
// Draft model (UI-flat) ↔ FilterNode (recursive AST)
// ---------------------------------------------------------------------------

type Combinator = 'all' | 'any'

export type ClauseDraft =
  | { id: string; kind: 'tag'; tag: string; not: boolean }
  | {
      id: string
      kind: 'property'
      propertyId: string
      values: TypedValue[]
      not: boolean
    }

interface PanelDraft {
  combinator: Combinator
  clauses: ClauseDraft[]
}

let draftIdSeq = 0
const nextDraftId = () => `c-${Date.now()}-${draftIdSeq++}`

function clauseToFilter(c: ClauseDraft): FilterNode | null {
  let inner: FilterNode | null = null
  if (c.kind === 'tag') {
    if (!c.tag) return null
    inner = { kind: 'tag', tag: c.tag }
  } else {
    if (!c.propertyId || c.values.length === 0) return null
    inner = {
      kind: 'property',
      propertyId: c.propertyId,
      op: 'has-any',
      values: c.values,
    }
  }
  return c.not ? { kind: 'not', child: inner } : inner
}

function draftToQuery(d: PanelDraft): SearchQuery {
  const childFilters = d.clauses
    .map(clauseToFilter)
    .filter((f): f is FilterNode => f !== null)
  if (childFilters.length === 0) return { filter: null }
  if (childFilters.length === 1) {
    // Preserve the combinator even with a single clause so the user's
    // intent survives a round-trip — adding a second clause should keep
    // the original `any` they chose.
    return { filter: { kind: d.combinator, children: childFilters } }
  }
  return { filter: { kind: d.combinator, children: childFilters } }
}

function unwrap(node: FilterNode): { not: boolean; inner: FilterNode } {
  if (node.kind === 'not') return { not: true, inner: node.child }
  return { not: false, inner: node }
}

function queryToDraft(q: SearchQuery | null): PanelDraft {
  if (!q || !q.filter) return { combinator: 'all', clauses: [] }
  const f = q.filter
  if (f.kind === 'all' || f.kind === 'any') {
    const clauses: ClauseDraft[] = []
    for (const child of f.children) {
      const c = filterToClause(child)
      if (c) clauses.push(c)
    }
    return { combinator: f.kind, clauses }
  }
  // Single non-group filter at the root → wrap into AND group with one clause.
  const c = filterToClause(f)
  return { combinator: 'all', clauses: c ? [c] : [] }
}

function filterToClause(node: FilterNode): ClauseDraft | null {
  const { not, inner } = unwrap(node)
  if (inner.kind === 'tag') {
    return { id: nextDraftId(), kind: 'tag', tag: inner.tag, not }
  }
  if (inner.kind === 'property') {
    return {
      id: nextDraftId(),
      kind: 'property',
      propertyId: inner.propertyId,
      values: inner.values ?? [],
      not,
    }
  }
  // Nested groups aren't represented in the flat MVP UI — drop them.
  return null
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

export interface SearchSetupPanelProps {
  blockId: string
  placementId?: string
}

const SAVE_DEBOUNCE_MS = 250

export function SearchSetupPanel({ blockId, placementId }: SearchSetupPanelProps) {
  // `searchpanel:` prefix opts the key into the "default expanded" semantics
  // in CollapseContext — a freshly-created search node lands with its filter
  // UI open without requiring the user to click to reveal it.
  const collapseKey = placementId
    ? `searchpanel:${blockId}:${placementId}`
    : `searchpanel:${blockId}`
  const { collapsed, toggle } = useBlockCollapse(collapseKey)
  const { definitions } = usePropertyDefinitions()
  const { bump } = useDataVersion()

  const [draft, setDraft] = useState<PanelDraft>({ combinator: 'all', clauses: [] })
  const [hydrated, setHydrated] = useState(false)

  // Hydrate from persisted query once on mount (and refetch if blockId changes).
  useEffect(() => {
    let cancelled = false
    localDataService.getSearchQuery(blockId).then((q) => {
      if (cancelled) return
      setDraft(queryToDraft(q))
      setHydrated(true)
    })
    return () => {
      cancelled = true
    }
  }, [blockId])

  // Debounced persist on every draft change after hydration.
  const saveTimer = useRef<number | null>(null)
  useEffect(() => {
    if (!hydrated) return
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current)
    }
    saveTimer.current = window.setTimeout(() => {
      const query = draftToQuery(draft)
      localDataService.setSearchQuery(blockId, query).then(() => {
        bump([`search:${blockId}`])
      })
    }, SAVE_DEBOUNCE_MS)
    return () => {
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
    }
  }, [draft, blockId, hydrated, bump])

  const propertyById = useMemo(() => {
    const map = new Map<string, PropertyDefinition>()
    for (const d of definitions) map.set(d.id, d)
    return map
  }, [definitions])

  const updateClause = (id: string, patch: Partial<ClauseDraft>) => {
    setDraft((prev) => ({
      ...prev,
      clauses: prev.clauses.map((c) =>
        c.id === id ? ({ ...c, ...patch } as ClauseDraft) : c,
      ),
    }))
  }

  const removeClause = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      clauses: prev.clauses.filter((c) => c.id !== id),
    }))
  }

  const addTagClause = () => {
    setDraft((prev) => ({
      ...prev,
      clauses: [
        ...prev.clauses,
        { id: nextDraftId(), kind: 'tag', tag: '', not: false },
      ],
    }))
  }

  const addPropertyClause = () => {
    setDraft((prev) => ({
      ...prev,
      clauses: [
        ...prev.clauses,
        {
          id: nextDraftId(),
          kind: 'property',
          propertyId: definitions[0]?.id ?? '',
          values: [],
          not: false,
        },
      ],
    }))
  }

  const setCombinator = (combinator: Combinator) => {
    setDraft((prev) => ({ ...prev, combinator }))
  }

  return (
    <div className="outline-item block-properties-item">
      <DisclosureToggle expanded={!collapsed} onToggle={toggle} label="Search" />
      {!collapsed && (
        <div className="outline-item-children">
          <div className="search-setup-panel">
            <div className="search-setup-row search-setup-combinator-row">
              <span className="search-setup-label">Match</span>
              <button
                className={`search-setup-combinator${
                  draft.combinator === 'all' ? ' is-active' : ''
                }`}
                onClick={() => setCombinator('all')}
              >
                all
              </button>
              <button
                className={`search-setup-combinator${
                  draft.combinator === 'any' ? ' is-active' : ''
                }`}
                onClick={() => setCombinator('any')}
              >
                any
              </button>
              <span className="search-setup-label">of</span>
            </div>
            {draft.clauses.length === 0 && (
              <div className="search-setup-empty">
                No filters yet. Add a tag or property below.
              </div>
            )}
            {draft.clauses.map((clause) => (
              <SearchClauseRow
                key={clause.id}
                clause={clause}
                propertyById={propertyById}
                definitions={definitions}
                onChange={(patch) => updateClause(clause.id, patch)}
                onRemove={() => removeClause(clause.id)}
                formatPropertyName={formatPropertyName}
              />
            ))}
            <div className="search-setup-row search-setup-actions">
              <button className="search-setup-add-button" onClick={addTagClause}>
                + Tag
              </button>
              <button className="search-setup-add-button" onClick={addPropertyClause}>
                + Property
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
