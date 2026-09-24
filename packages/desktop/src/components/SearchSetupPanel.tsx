import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { FilterNode, PropertyDefinition, PropertyOp, SearchQuery, TypedValue } from '@aleph/shared'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { usePropertyDefinitions } from '../hooks/usePropertyDefinitions.js'
import { useTagSchemas } from '../hooks/useTagSchemas.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { MOTION } from '../lib/motion.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { SearchClauseRow } from './SearchClauseRow.js'
import { DashedAddButton } from './buttons/DashedAddButton.js'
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
      op: PropertyOp
      values: TypedValue[]
      not: boolean
      /**
       * Set when the stored clause named a property by a key that no
       * definition currently answers to — renamed, trashed, or not yet
       * created. The draft has no id to work with, so it keeps the key
       * verbatim and hands it back on save. See `clauseToFilter`.
       */
      unresolvedKey?: string
    }

interface PanelDraft {
  combinator: Combinator
  clauses: ClauseDraft[]
}

let draftIdSeq = 0
const nextDraftId = () => `c-${Date.now()}-${draftIdSeq++}`

// Stored queries name a property by its key rather than its UUID, so a
// `:QUERY:` line in the org file is readable (decision [130], 2026-08-27).
// The draft keeps working in UUIDs — the definitions list is keyed that way
// and ids are stable across renames — so the conversion happens here, at the
// persistence boundary, and nowhere else.
function clauseToFilter(
  c: ClauseDraft,
  keyById: (id: string) => string | undefined,
): FilterNode | null {
  let inner: FilterNode | null = null
  if (c.kind === 'tag') {
    if (!c.tag) return null
    inner = { kind: 'tag', tag: c.tag }
  } else {
    // exists / not-exists ignore the values list; everything else needs at
    // least one value to be a meaningful filter.
    const valuelessOp = c.op === 'exists' || c.op === 'not-exists'
    if (!valuelessOp && c.values.length === 0) return null
    if (!c.propertyId) {
      // No id, but the stored clause named a key we could not resolve. Write
      // the key straight back rather than returning null: dropping it would
      // silently delete a filter the user can still see on screen, because a
      // definition was renamed. It starts resolving again the moment a
      // property answers to that name.
      if (!c.unresolvedKey) return null
      inner = { kind: 'property', key: c.unresolvedKey, op: c.op, values: c.values }
    } else {
      const key = keyById(c.propertyId)
      inner = {
        kind: 'property',
        // Fall back to the UUID when the definition can't be resolved (a
        // trashed property, say) rather than dropping the clause: the legacy
        // shape still parses, so the filter survives.
        ...(key ? { key } : { propertyId: c.propertyId }),
        op: c.op,
        values: c.values,
      }
    }
  }
  return c.not ? { kind: 'not', child: inner } : inner
}

export function draftToQuery(
  d: PanelDraft,
  keyById: (id: string) => string | undefined,
): SearchQuery {
  const childFilters = d.clauses
    .map(c => clauseToFilter(c, keyById))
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

export function queryToDraft(
  q: SearchQuery | null,
  idByKey: (key: string) => string | undefined,
): PanelDraft {
  if (!q || !q.filter) return { combinator: 'all', clauses: [] }
  const f = q.filter
  if (f.kind === 'all' || f.kind === 'any') {
    const clauses: ClauseDraft[] = []
    for (const child of f.children) {
      const c = filterToClause(child, idByKey)
      if (c) clauses.push(c)
    }
    return { combinator: f.kind, clauses }
  }
  // Single non-group filter at the root → wrap into AND group with one clause.
  const c = filterToClause(f, idByKey)
  return { combinator: 'all', clauses: c ? [c] : [] }
}

function filterToClause(
  node: FilterNode,
  idByKey: (key: string) => string | undefined,
): ClauseDraft | null {
  const { not, inner } = unwrap(node)
  if (inner.kind === 'tag') {
    return { id: nextDraftId(), kind: 'tag', tag: inner.tag, not }
  }
  if (inner.kind === 'property') {
    // `key` for queries written since the migration, `propertyId` for
    // those written before it. Unresolvable keys yield an empty id, which
    // renders as an unset property picker rather than a silently wrong one —
    // but the key itself is kept so the next save can hand it back intact.
    const resolved = inner.key !== undefined ? idByKey(inner.key) : undefined
    const propertyId = inner.key !== undefined
      ? resolved ?? ''
      : inner.propertyId ?? ''
    return {
      id: nextDraftId(),
      kind: 'property',
      propertyId,
      op: inner.op ?? 'has-any',
      values: inner.values ?? [],
      not,
      ...(inner.key !== undefined && resolved === undefined
        ? { unresolvedKey: inner.key }
        : {}),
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
  placementId?: string | undefined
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
  // The exact draft object hydration produced. Compared by identity, so any
  // user edit — which always builds a new object — is distinguishable from
  // the state change that merely loaded the query. See the save effect.
  const hydratedDraft = useRef<PanelDraft | null>(null)
  // id → key for the save path. Saving resolves against this rather than
  // `propertyById`, for the same reason hydration fetches its own
  // definitions: the hook's list starts empty and fills asynchronously, and
  // a save that loses the race writes every clause back in the legacy UUID
  // shape. Seeded by the hydrate fetch and kept current by the effect below.
  const keyById = useRef(new Map<string, string>())
  const [combinatorError, setCombinatorError] = useState<string | null>(null)

  // Drop the combinator error as soon as the draft changes — once the user
  // edits anything (e.g. removes the offending property clause), the stale
  // refusal message stops being relevant.
  useEffect(() => {
    setCombinatorError(null)
  }, [draft.clauses])

  // Hydrate from persisted query once on mount (and refetch if blockId
  // changes). Definitions are fetched here rather than read from
  // `usePropertyDefinitions`: stored queries name properties by key, and the
  // hook's list starts empty and fills asynchronously, so resolving against
  // it would race and silently blank every property clause. Re-hydrating
  // once the hook settled would instead clobber edits made in between, so
  // hydration owns its own fetch and stays order-independent.
  useEffect(() => {
    let cancelled = false
    void Promise.all([
      localDataService.getSearchQuery(blockId),
      localDataService.getPropertyDefinitions(),
    ]).then(([q, defs]) => {
      if (cancelled) return
      const idByKey = new Map(defs.map(d => [d.name, d.id]))
      keyById.current = new Map(defs.map(d => [d.id, d.name]))
      const next = queryToDraft(q, key => idByKey.get(key))
      hydratedDraft.current = next
      setDraft(next)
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
    // Hydration itself changes `draft`, which used to schedule a save — so
    // merely opening a search node rewrote its stored query, with whatever
    // the definitions hook happened to have loaded 250ms later. Nothing is
    // written until the user actually edits something.
    if (draft === hydratedDraft.current) return
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current)
    }
    saveTimer.current = window.setTimeout(() => {
      const query = draftToQuery(draft, id => keyById.current.get(id))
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

  // Keep the save-path map current once the hook settles, and after any
  // rename. Only ever grows from the seed hydration laid down, so a hook
  // that has not loaded yet cannot blank it.
  useEffect(() => {
    if (definitions.length === 0) return
    const next = new Map(keyById.current)
    for (const d of definitions) next.set(d.id, d.name)
    keyById.current = next
  }, [definitions])

  // Tags from positive (non-negated, non-empty) tag clauses. These are the
  // ones that constrain which properties can possibly co-occur on a block
  // matching the filter (only relevant in `all` mode).
  const positiveTags = useMemo(() => {
    const out: string[] = []
    for (const c of draft.clauses) {
      if (c.kind === 'tag' && !c.not && c.tag.length > 0) out.push(c.tag)
    }
    return out
  }, [draft.clauses])
  const { schemas: tagSchemas } = useTagSchemas(positiveTags)

  // Symmetric direction: positive property clauses constrain which tags are
  // valid (a candidate tag must include every selected property in its
  // schema). Computed via a backend query so we don't have to enumerate
  // every tag's schema client-side.
  const positivePropertyIds = useMemo(() => {
    const out: string[] = []
    for (const c of draft.clauses) {
      if (c.kind === 'property' && !c.not && c.propertyId) out.push(c.propertyId)
    }
    return Array.from(new Set(out)).sort()
  }, [draft.clauses])
  const propertyIdsKey = JSON.stringify(positivePropertyIds)
  const [allowedTags, setAllowedTags] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (draft.combinator !== 'all' || positivePropertyIds.length === 0) {
      setAllowedTags(null)
      return
    }
    let cancelled = false
    localDataService.getTagsWithProperties(positivePropertyIds).then((tags) => {
      if (cancelled) return
      setAllowedTags(new Set(tags))
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propertyIdsKey, draft.combinator])

  // Intersection of property IDs across positive tags, or null when no
  // constraint applies (any-mode or no positive tags).
  const allowedPropertyIds: Set<string> | null = useMemo(() => {
    if (draft.combinator !== 'all') return null
    if (positiveTags.length === 0) return null
    let out: Set<string> | null = null
    for (const tag of positiveTags) {
      const ids = tagSchemas.get(tag)
      // While a tag's schema is still loading, treat it as the universe so
      // we don't briefly empty the property dropdown on first paint.
      if (!ids) continue
      if (out === null) {
        out = new Set(ids)
      } else {
        for (const v of out) if (!ids.has(v)) out.delete(v)
      }
    }
    return out
  }, [draft.combinator, positiveTags, tagSchemas])

  // Definitions to show in the property picker. When constrained, also keep
  // any propertyId that an existing clause currently references — so a
  // momentary mismatch (e.g. mid-fetch schema) never strands a clause.
  const effectiveDefinitions = useMemo(() => {
    if (allowedPropertyIds === null) return definitions
    const inUse = new Set<string>()
    for (const c of draft.clauses) {
      if (c.kind === 'property' && c.propertyId) inUse.add(c.propertyId)
    }
    return definitions.filter(
      (d) => allowedPropertyIds.has(d.id) || inUse.has(d.id),
    )
  }, [definitions, allowedPropertyIds, draft.clauses])

  // Compute prospective allowed set if `nextTag` were applied to the clause
  // identified by `clauseId` (treating `nextTag` as a positive non-negated
  // tag). Returns null when no constraint would apply.
  const computeProspectiveAllowed = async (
    clauseId: string,
    nextTag: string,
  ): Promise<Set<string> | null> => {
    if (draft.combinator !== 'all') return null
    const otherPositiveTags: string[] = []
    for (const c of draft.clauses) {
      if (c.id === clauseId) continue
      if (c.kind === 'tag' && !c.not && c.tag.length > 0) {
        otherPositiveTags.push(c.tag)
      }
    }
    const newPositiveTags = nextTag ? [...otherPositiveTags, nextTag] : otherPositiveTags
    if (newPositiveTags.length === 0) return null
    // Reuse cached schemas, fall back to a fetch for unseen tags.
    const idSets = await Promise.all(
      newPositiveTags.map(async (tag) => {
        const cached = tagSchemas.get(tag)
        if (cached) return cached
        const rows = await localDataService.getTagSchema(tag)
        const ids = new Set<string>()
        for (const r of rows) ids.add(r.propertyId)
        return ids
      }),
    )
    let out: Set<string> | null = null
    for (const ids of idSets) {
      if (out === null) out = new Set(ids)
      else for (const v of out) if (!ids.has(v)) out.delete(v)
    }
    return out
  }

  // Returns null on success, or an error string describing why the change
  // would be invalid (a property clause it would orphan).
  const validateTagChange = async (
    clauseId: string,
    nextTag: string,
  ): Promise<string | null> => {
    if (!nextTag) return null
    const allowed = await computeProspectiveAllowed(clauseId, nextTag)
    if (allowed === null) return null
    for (const c of draft.clauses) {
      if (c.kind !== 'property' || !c.propertyId) continue
      if (allowed.has(c.propertyId)) continue
      const def = propertyById.get(c.propertyId)
      const propName = def ? formatPropertyName(def.name) : 'property'
      return `Adding tag "${nextTag}" would invalidate filter on "${propName}". Remove that filter first.`
    }
    return null
  }

  const updateClause = (id: string, patch: Partial<ClauseDraft>) => {
    setDraft((prev) => ({
      ...prev,
      clauses: prev.clauses.map((c) =>
        c.id === id ? ({ ...c, ...patch } as ClauseDraft) : c,
      ),
    }))
  }

  // Drag-and-drop reorder. Continuous-reorder model: as the cursor
  // crosses a row's midpoint during dragover, the list updates in real
  // time so rows physically shift to accommodate the dragged row's new
  // position. Releasing the drag is a commit no-op — the order is
  // already what it should be. `draggingId` drives the source row's
  // dimmed visual; the ref-mirror is what the dragover handler reads,
  // because dragover fires before React commits the state update from
  // dragstart, leaving the state-only closure stale.
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const draggingIdRef = useRef<string | null>(null)
  const beginDragging = (id: string) => {
    draggingIdRef.current = id
    setDraggingId(id)
    // Body attribute lets CSS suppress drag-handle :hover styles on
    // every clause row while a drag is in flight — without it, rows
    // shifting under the cursor during continuous reorder light up
    // their handle's hover state spuriously.
    document.body.dataset.clauseDragging = 'true'
  }
  const endDragging = () => {
    draggingIdRef.current = null
    setDraggingId(null)
    delete document.body.dataset.clauseDragging
  }
  // Belt-and-suspenders cleanup: if the component unmounts mid-drag
  // the dragend handler never fires. Strip the body attribute so
  // it doesn't leak into other surfaces.
  useEffect(() => () => { delete document.body.dataset.clauseDragging }, [])

  // Window-level dragover catcher in the capture phase. This runs
  // before any element-specific handler — including the source row's
  // own onDragOver — so `dropEffect = 'move'` is already pinned by
  // the time the first dragover lands. Without this the OS shows its
  // default copy ("+") cursor for the brief window between dragstart
  // and the first row-level handler running. Only active while a
  // clause drag is in flight, so it doesn't interfere with anything
  // else that may use HTML5 DnD elsewhere in the app.
  useEffect(() => {
    if (!draggingId) return
    const handler = (e: DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    }
    window.addEventListener('dragover', handler, { capture: true })
    return () => window.removeEventListener('dragover', handler, { capture: true })
  }, [draggingId])

  // Panel-wide dragover (fallback for the gap-between-rows case kept
  // as React handler too — capture-phase window handler above is the
  // primary, but this is a safety net for any frame where the
  // window listener hasn't bound yet).
  const handlePanelDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggingIdRef.current) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }

  const reorderClauses = (sourceId: string, targetId: string, position: 'above' | 'below') => {
    setDraft((prev) => {
      const fromIndex = prev.clauses.findIndex((c) => c.id === sourceId)
      if (fromIndex === -1) return prev
      const toIndex = prev.clauses.findIndex((c) => c.id === targetId)
      if (toIndex === -1) return prev
      const insertIndex = position === 'above' ? toIndex : toIndex + 1
      if (insertIndex === fromIndex || insertIndex === fromIndex + 1) return prev
      const next = [...prev.clauses]
      const [moved] = next.splice(fromIndex, 1)
      if (!moved) return prev
      const adjustedInsert = fromIndex < insertIndex ? insertIndex - 1 : insertIndex
      next.splice(adjustedInsert, 0, moved)
      return { ...prev, clauses: next }
    })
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
          propertyId: effectiveDefinitions[0]?.id ?? '',
          op: 'has-any',
          values: [],
          not: false,
        },
      ],
    }))
  }

  const setCombinator = async (combinator: Combinator) => {
    if (combinator === draft.combinator) return
    if (combinator === 'all') {
      // Verify the existing draft is consistent under all-mode before
      // switching. We compute the intersection from scratch since cached
      // `allowedPropertyIds` was derived against the *current* combinator.
      const positives: string[] = []
      for (const c of draft.clauses) {
        if (c.kind === 'tag' && !c.not && c.tag.length > 0) positives.push(c.tag)
      }
      if (positives.length > 0) {
        const idSets = await Promise.all(
          positives.map(async (tag) => {
            const cached = tagSchemas.get(tag)
            if (cached) return cached
            const rows = await localDataService.getTagSchema(tag)
            const ids = new Set<string>()
            for (const r of rows) ids.add(r.propertyId)
            return ids
          }),
        )
        let allowed: Set<string> | null = null
        for (const ids of idSets) {
          if (allowed === null) allowed = new Set(ids)
          else for (const v of allowed) if (!ids.has(v)) allowed.delete(v)
        }
        if (allowed !== null) {
          for (const c of draft.clauses) {
            if (c.kind !== 'property' || !c.propertyId) continue
            if (!allowed.has(c.propertyId)) {
              const def = propertyById.get(c.propertyId)
              const propName = def ? formatPropertyName(def.name) : 'property'
              setCombinatorError(
                `Cannot switch to "all": filter on "${propName}" is incompatible with the selected tags. Remove that filter first.`,
              )
              return
            }
          }
        }
      }
    }
    setCombinatorError(null)
    setDraft((prev) => ({ ...prev, combinator }))
  }

  return (
    <div className="outline-item block-properties-item">
      <DisclosureToggle expanded={!collapsed} onToggle={toggle} label="Search" />
      {!collapsed && (
        <div className="outline-item-children outline-item-children--fade">
          <div
            className="search-setup-panel"
            onDragOver={handlePanelDragOver}
          >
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
            {combinatorError && (
              <div className="search-setup-error">{combinatorError}</div>
            )}
            {draft.clauses.length === 0 && (
              <div className="search-setup-empty">
                No filters yet. Add a tag or property below.
              </div>
            )}
            {draft.clauses.map((clause) => (
              <motion.div
                key={clause.id}
                layout="position"
                transition={{ duration: MOTION.base, ease: MOTION.ease }}
              >
                <SearchClauseRow
                  clause={clause}
                  propertyById={propertyById}
                  definitions={effectiveDefinitions}
                  allowedTags={allowedTags}
                  onChange={(patch) => updateClause(clause.id, patch)}
                  onRemove={() => removeClause(clause.id)}
                  onValidateTag={(tag) => validateTagChange(clause.id, tag)}
                  formatPropertyName={formatPropertyName}
                  isDragging={draggingId === clause.id}
                  onDragStart={() => beginDragging(clause.id)}
                  onDragEnd={endDragging}
                  onDragOverPosition={(position) => {
                    // Read the ref, not state — dragover fires between
                    // dragstart and the state-update commit, so a state-
                    // only closure here would still see `null`.
                    const dragging = draggingIdRef.current
                    if (!dragging || dragging === clause.id) return
                    reorderClauses(dragging, clause.id, position)
                  }}
                />
              </motion.div>
            ))}
            <div className="dashed-add-row search-setup-actions">
              <DashedAddButton onClick={addTagClause}>
                + Tag
              </DashedAddButton>
              <DashedAddButton
                onClick={addPropertyClause}
                disabled={
                  allowedPropertyIds !== null && effectiveDefinitions.length === 0
                }
                title={
                  allowedPropertyIds !== null && effectiveDefinitions.length === 0
                    ? 'No properties shared by the selected tags'
                    : undefined
                }
              >
                + Property
              </DashedAddButton>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
