import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { FilterNode, PropertyDefinition, PropertyOp, SearchQuery, SearchRelation, TagOp, ShapeFilter, KindFilter, OriginFilter, TaskFilterState, TimeField, TypedValue } from '@aleph/shared'
import { MEANING_DEFAULT_COUNT, PART_OF_DEFAULT_DEPTH, tagFilterParts, present } from '@aleph/shared'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { usePropertyDefinitions } from '../hooks/usePropertyDefinitions.js'
import { useSemanticStatus } from '../hooks/useSemanticSearch.js'
import { gettingReadyLine } from '../lib/meaning-status.js'
import { useTagSchemas } from '../hooks/useTagSchemas.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useHoldReveal } from '../contexts/RevealGate.js'
import { localDataService } from '../services/local-data-service.js'
import { SPRING } from '../lib/motion.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { SearchClauseRow } from './SearchClauseRow.js'
import { DashedAddButton } from './buttons/DashedAddButton.js'
import { formatPropertyName } from '../lib/property-display.js'
import { EmptyState } from './EmptyState.js'

// ---------------------------------------------------------------------------
// Draft model (UI-flat) ↔ FilterNode (recursive AST)
// ---------------------------------------------------------------------------

type Combinator = 'all' | 'any'

export type ClauseDraft =
  | { id: string; kind: 'tag'; op: TagOp; tags: string[]; not: boolean }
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
  | {
      id: string
      kind: 'relation'
      relation: SearchRelation
      target: string
      /** Part of's levels; 0, an empty field, for the whole chain. */
      depth: number
      not: boolean
    }
  | { id: string; kind: 'text'; text: string; exact: boolean; not: boolean }
  // A meaning clause offers no Not (decided with S4: "far in meaning" has
  // no edge a user could predict), so its draft keeps `not` false.
  | { id: string; kind: 'meaning'; text: string; count: number; not: boolean }
  | { id: string; kind: 'task'; state: TaskFilterState; not: boolean }
  | { id: string; kind: 'shape'; shape: ShapeFilter; not: boolean }
  | { id: string; kind: 'block-kind'; is: KindFilter; not: boolean }
  | { id: string; kind: 'origin'; from: OriginFilter; edited: 'any' | 'yes' | 'no'; not: boolean }
  | {
      id: string
      kind: 'time'
      field: TimeField
      op: 'before' | 'after' | 'on' | 'within'
      date: string
      days: number
      not: boolean
    }

interface PanelDraft {
  combinator: Combinator
  clauses: ClauseDraft[]
}

const BLOCK_KIND = 'block-kind'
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
  const inner = clauseInner(c, keyById)
  if (inner === null) return null
  // A meaning clause offers no Not (S4): written as it stands.
  if (c.kind === 'meaning') return inner
  return c.not ? { kind: 'not', child: inner } : inner
}

type DraftOf<K extends ClauseDraft['kind']> = Extract<ClauseDraft, { kind: K }>

/** The filter a clause says, without its Not; null where it says nothing yet. */
function clauseInner(c: ClauseDraft, keyById: (id: string) => string | undefined): FilterNode | null {
  switch (c.kind) {
    case 'tag':
      return tagInner(c)
    case 'relation':
      return relationInner(c)
    case 'text':
      return textInner(c)
    case 'meaning':
      return meaningInner(c)
    case 'task':
      return { kind: 'task', state: c.state }
    case 'shape':
      return { kind: 'shape', shape: c.shape }
    case BLOCK_KIND:
      return { kind: BLOCK_KIND, is: c.is }
    case 'origin':
      return { kind: 'origin', from: c.from, ...(c.edited === 'any' ? {} : { edited: c.edited }) }
    case 'time':
      return timeInner(c)
    case 'property':
      return propertyInner(c, keyById)
  }
}

function tagInner(c: DraftOf<'tag'>): FilterNode | null {
  // A list op with no tags yet says nothing; the presence ops need none.
  const takesTags = c.op === 'has-any' || c.op === 'has-all'
  if (takesTags && c.tags.length === 0) return null
  return { kind: 'tag', op: c.op, tags: takesTags ? c.tags : [] }
}

function relationInner(c: DraftOf<'relation'>): FilterNode | null {
  if (!c.target) return null
  return {
    kind: 'relation',
    relation: c.relation,
    target: c.target,
    ...(c.relation === 'part-of' && c.depth >= 1 ? { depth: Math.floor(c.depth) } : {}),
  }
}

function textInner(c: DraftOf<'text'>): FilterNode | null {
  if (c.text.trim() === '') return null
  return { kind: 'text', text: c.text.trim(), ...(c.exact ? { exact: true } : {}) }
}

function meaningInner(c: DraftOf<'meaning'>): FilterNode | null {
  if (c.text.trim() === '') return null
  const count = Number.isFinite(c.count) && c.count >= 1
    ? Math.min(Math.floor(c.count), 1000)
    : MEANING_DEFAULT_COUNT
  // Written out even at the default, so the `:QUERY:` line reads whole.
  return { kind: 'meaning', text: c.text.trim(), count }
}

function timeInner(c: DraftOf<'time'>): FilterNode | null {
  if (c.op === 'within') {
    if (!(c.days > 0)) return null
    return { kind: 'time', field: c.field, op: 'within', days: c.days }
  }
  if (!c.date) return null
  return { kind: 'time', field: c.field, op: c.op, date: c.date }
}

function propertyInner(c: DraftOf<'property'>, keyById: (id: string) => string | undefined): FilterNode | null {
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
    return { kind: 'property', key: c.unresolvedKey, op: c.op, values: c.values }
  }
  // A definition trashed while the panel was open keeps the key the
  // clause was read with, so the filter survives and matches nothing.
  const key = keyById(c.propertyId) ?? c.unresolvedKey
  if (!key) return null
  return { kind: 'property', key, op: c.op, values: c.values }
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
  if (!q?.filter) return { combinator: 'all', clauses: [] }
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
  switch (inner.kind) {
    case 'tag': {
      const { op, tags } = tagFilterParts(inner)
      return { id: nextDraftId(), kind: 'tag', op, tags, not }
    }
    case 'relation': {
      // A stored Part of with no depth goes through the whole chain; another
      // relation keeps the default, for a switch to Part of.
      const depth = inner.relation === 'part-of' ? (inner.depth ?? 0) : PART_OF_DEFAULT_DEPTH
      return { id: nextDraftId(), kind: 'relation', relation: inner.relation, target: inner.target, depth, not }
    }
    case 'text':
      return { id: nextDraftId(), kind: 'text', text: inner.text, exact: inner.exact ?? false, not }
    case 'meaning':
      // A Not around it (only an edit outside Aleph writes one) matches
      // nothing until saved again; the draft shows the clause itself.
      return { id: nextDraftId(), kind: 'meaning', text: inner.text, count: inner.count ?? MEANING_DEFAULT_COUNT, not: false }
    case 'task':
      return { id: nextDraftId(), kind: 'task', state: inner.state, not }
    case 'shape':
      return { id: nextDraftId(), kind: 'shape', shape: inner.shape, not }
    case BLOCK_KIND:
      return { id: nextDraftId(), kind: BLOCK_KIND, is: inner.is, not }
    case 'origin':
      return { id: nextDraftId(), kind: 'origin', from: inner.from, edited: inner.edited ?? 'any', not }
    case 'time':
      return {
        id: nextDraftId(),
        kind: 'time',
        field: inner.field,
        op: inner.op,
        date: inner.date ?? '',
        days: inner.days ?? 7,
        not,
      }
    case 'property':
      return propertyClause(inner, not, idByKey)
    default:
      // Nested groups aren't represented in the flat MVP UI — drop them.
      return null
  }
}

function propertyClause(
  inner: Extract<FilterNode, { kind: 'property' }>,
  not: boolean,
  idByKey: (key: string) => string | undefined,
): ClauseDraft {
  // An unresolvable key yields an empty id, which renders as an unset
  // property picker rather than a silently wrong one, but the key itself
  // is kept so the next save can hand it back intact.
  const resolved = inner.key !== undefined ? idByKey(inner.key) : undefined
  const propertyId = resolved ?? ''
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

// ---------------------------------------------------------------------------
// Tag ⇄ property constraints (`all` mode only)
// ---------------------------------------------------------------------------

/** Tags a clause names positively, i.e. that a match must carry some of. */
function positiveTagsOf(c: ClauseDraft): string[] {
  if (c.kind !== 'tag' || c.not) return []
  if (c.op !== 'has-any' && c.op !== 'has-all') return []
  return c.tags
}

/**
 * Which properties a block matching every clause can carry, as far as the
 * positive tag clauses say: an `is all of` clause gives the intersection of
 * its tags' schemas, an `is one of` clause the union, since a match carries
 * at least one of them. Null when no clause constrains.
 *
 * `schemaOf` returning undefined means "not loaded yet", read as no
 * constraint from that tag, so the property picker never empties on first
 * paint.
 */
export function allowedPropertiesFor(
  clauses: ClauseDraft[],
  schemaOf: (tag: string) => Set<string> | undefined,
): Set<string> | null {
  let out: Set<string> | null = null
  for (const c of clauses) {
    const tags = positiveTagsOf(c)
    if (c.kind !== 'tag' || tags.length === 0) continue
    const clauseSet = clauseProperties(c.op, tags.map(schemaOf))
    if (clauseSet === null) continue
    if (out === null) out = clauseSet
    else keepOnly(out, clauseSet)
  }
  return out
}

/** The properties one tag clause allows, from its tags' schemas; null when they constrain nothing yet. */
function clauseProperties(op: TagOp, schemas: Array<Set<string> | undefined>): Set<string> | null {
  if (op === 'has-all') return intersectionOf(schemas)
  if (schemas.some((ids) => ids === undefined)) return null
  const union = new Set<string>()
  for (const ids of schemas) for (const v of present(ids)) union.add(v)
  return union
}

/** What every loaded schema holds; null when none is loaded. */
function intersectionOf(schemas: Array<Set<string> | undefined>): Set<string> | null {
  let clauseSet: Set<string> | null = null
  for (const ids of schemas) {
    if (!ids) continue
    if (clauseSet === null) clauseSet = new Set(ids)
    else keepOnly(clauseSet, ids)
  }
  return clauseSet
}

/** `set` without what `keep` lacks. */
function keepOnly(set: Set<string>, keep: ReadonlySet<string>): void {
  for (const v of set) if (!keep.has(v)) set.delete(v)
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

/**
 * Where the panel's query lives: a search node's own (the default), or a
 * list's filter, which the View panel keeps in the list's view
 * (docs/plans/view-filter.md). The same editor either way (rule §10).
 */
export interface QuerySource {
  load: () => Promise<SearchQuery | null>
  save: (query: SearchQuery) => Promise<void>
}

export interface SearchSetupPanelProps {
  blockId: string
  placementId?: string | undefined
  source?: QuerySource
  /** The criteria alone, with no disclosure: a panel of its own holds them. */
  bare?: boolean
}

const SAVE_DEBOUNCE_MS = 250

export function SearchSetupPanel({ blockId, placementId, source, bare = false }: SearchSetupPanelProps) {
  const sourceRef = useRef(source)
  sourceRef.current = source
  // `searchpanel:` prefix opts the key into the "default expanded" semantics
  // in CollapseContext — a freshly-created search node lands with its filter
  // UI open without requiring the user to click to reveal it. The level keys
  // never touch it: Cmd+Opt+← closes the search node, and the panel opens
  // as it was when the node opens again (your look of 2026-11-13).
  const collapseKey = placementId
    ? `searchpanel:${blockId}:${placementId}`
    : `searchpanel:${blockId}`
  const { collapsed, toggle } = useBlockCollapse(collapseKey)
  const { definitions } = usePropertyDefinitions()
  const { bump } = useDataVersion()

  const [draft, setDraft] = useState<PanelDraft>({ combinator: 'all', clauses: [] })
  const [hydrated, setHydrated] = useState(false)
  // A row opening around the panel grows once its query is here, as it does
  // once the row's children and fields are: it measured the panel with no
  // clauses, and the rest landed when its tween ended, the rows below moving
  // twice (your recording, 2026-10-26).
  useHoldReveal(!hydrated)
  // The exact draft object hydration produced. Compared by identity, so any
  // user edit — which always builds a new object — is distinguishable from
  // the state change that merely loaded the query. See the save effect.
  const hydratedDraft = useRef<PanelDraft | null>(null)
  // id → key for the save path. Saving resolves against this rather than
  // `propertyById`, for the same reason hydration fetches its own
  // definitions: the hook's list starts empty and fills asynchronously, and
  // a save that loses the race would drop every property clause. Seeded by
  // the hydrate fetch and kept current by the effect below.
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
      sourceRef.current?.load() ?? localDataService.getSearchQuery(blockId),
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
  // The pending save itself, for the unmount below to run it at once.
  const pendingSave = useRef<(() => void) | null>(null)
  // A pending save goes out on unmount. Leaving the view (the sidebar,
  // Cmd+1/2/3, a collapse) inside the 250 ms debounce cancelled it, and the
  // edit was lost (TASKS.md, 2026-09-30). Declared before the debounce
  // effect, so its cleanup runs first, while the timer is still set.
  useEffect(() => {
    return () => {
      if (saveTimer.current === null) return
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
      pendingSave.current?.()
      pendingSave.current = null
    }
  }, [])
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
    const save = () => {
      const query = draftToQuery(draft, id => keyById.current.get(id))
      void (sourceRef.current?.save(query) ?? localDataService.setSearchQuery(blockId, query)).then(() => {
        bump()
      })
    }
    pendingSave.current = save
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      pendingSave.current = null
      save()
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
    for (const c of draft.clauses) out.push(...positiveTagsOf(c))
    return Array.from(new Set(out))
  }, [draft.clauses])
  // A block with a tag has the fields the tag inherits too (T7): a search
  // on #backlog offers #tarefa's fields.
  const { schemas: tagSchemas } = useTagSchemas(positiveTags, true)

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
    void localDataService.getTagsWithProperties(positivePropertyIds).then((tags) => {
      if (cancelled) return
      setAllowedTags(new Set(tags))
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the property ids list; the combinator is its other trigger
  }, [propertyIdsKey, draft.combinator])

  // Properties a match can carry given the positive tag clauses, or null
  // when no constraint applies (any-mode or no positive tags).
  const allowedPropertyIds: Set<string> | null = useMemo(() => {
    if (draft.combinator !== 'all') return null
    return allowedPropertiesFor(draft.clauses, (tag) => tagSchemas.get(tag))
  }, [draft.combinator, draft.clauses, tagSchemas])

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

  // Every schema the given clauses name, cached ones first, the rest
  // fetched — a check that decides whether to refuse an edit can't treat an
  // unloaded schema as "no constraint".
  const loadSchemas = async (clauses: ClauseDraft[]): Promise<Map<string, Set<string>>> => {
    const tags = new Set<string>()
    for (const c of clauses) for (const t of positiveTagsOf(c)) tags.add(t)
    const out = new Map<string, Set<string>>()
    await Promise.all(
      [...tags].map(async (tag) => {
        const cached = tagSchemas.get(tag)
        if (cached) {
          out.set(tag, cached)
          return
        }
        out.set(tag, new Set(await localDataService.getTagFieldIds(tag)))
      }),
    )
    return out
  }

  // The first property clause `clauses` would leave with no possible match,
  // as a message, or null when all of them still fit.
  const firstOrphanedProperty = async (clauses: ClauseDraft[]): Promise<string | null> => {
    const schemas = await loadSchemas(clauses)
    const allowed = allowedPropertiesFor(clauses, (tag) => schemas.get(tag))
    if (allowed === null) return null
    for (const c of clauses) {
      if (c.kind !== 'property' || !c.propertyId) continue
      if (allowed.has(c.propertyId)) continue
      const def = propertyById.get(c.propertyId)
      return def ? formatPropertyName(def.name) : 'property'
    }
    return null
  }

  // Returns null on success, or an error string describing why the change
  // would be invalid (a property clause it would orphan).
  const validateTagChange = async (
    clauseId: string,
    op: TagOp,
    tags: string[],
  ): Promise<string | null> => {
    if (draft.combinator !== 'all') return null
    const next = draft.clauses.map((c) =>
      c.id === clauseId && c.kind === 'tag' ? { ...c, op, tags, not: false } : c,
    )
    const propName = await firstOrphanedProperty(next)
    if (propName === null) return null
    const added = tags.find((t) => {
      const before = draft.clauses.find((c) => c.id === clauseId)
      return !(before?.kind === 'tag' && before.tags.includes(t))
    })
    return added
      ? `Adding tag "${added}" would invalidate filter on "${propName}". Remove that filter first.`
      : `This would invalidate filter on "${propName}". Remove that filter first.`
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
    return () => { window.removeEventListener('dragover', handler, { capture: true }) }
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
        { id: nextDraftId(), kind: 'tag', op: 'has-any', tags: [], not: false },
      ],
    }))
  }

  const addClause = (clause: ClauseDraft) => {
    setDraft((prev) => ({ ...prev, clauses: [...prev.clauses, clause] }))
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
      // switching. Computed from scratch since the cached
      // `allowedPropertyIds` was derived against the *current* combinator.
      const propName = await firstOrphanedProperty(draft.clauses)
      if (propName !== null) {
        setCombinatorError(
          `Cannot switch to "all": filter on "${propName}" is incompatible with the selected tags. Remove that filter first.`,
        )
        return
      }
    }
    setCombinatorError(null)
    setDraft((prev) => ({ ...prev, combinator }))
  }

  const body = (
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
                onClick={() => {
                  void setCombinator('all')
                }}
              >
                all
              </button>
              <button
                className={`search-setup-combinator${
                  draft.combinator === 'any' ? ' is-active' : ''
                }`}
                onClick={() => {
                  void setCombinator('any')
                }}
              >
                any
              </button>
              <span className="search-setup-label">of</span>
            </div>
            {combinatorError && (
              <div className="search-setup-error">{combinatorError}</div>
            )}
            {draft.clauses.length === 0 && (
              <EmptyState size="list" className="search-setup-empty">
                No filters yet. Add one below.
              </EmptyState>
            )}
            {draft.clauses.map((clause, index) => (
              <motion.div
                key={clause.id}
                layout="position"
                transition={SPRING.row}
              >
                <SearchClauseRow
                  index={index}
                  clause={clause}
                  propertyById={propertyById}
                  definitions={effectiveDefinitions}
                  allowedTags={allowedTags}
                  onChange={(patch) => { updateClause(clause.id, patch) }}
                  onRemove={() => { removeClause(clause.id) }}
                  onValidateTags={(op, tags) => validateTagChange(clause.id, op, tags)}
                  formatPropertyName={formatPropertyName}
                  isDragging={draggingId === clause.id}
                  onDragStart={() => { beginDragging(clause.id) }}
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
              <DashedAddButton
                onClick={() =>
                  { addClause({ id: nextDraftId(), kind: 'relation', relation: 'child-of', target: '', depth: PART_OF_DEFAULT_DEPTH, not: false }) }
                }
              >
                + Node
              </DashedAddButton>
              <DashedAddButton
                onClick={() => { addClause({ id: nextDraftId(), kind: 'text', text: '', exact: false, not: false }) }}
              >
                + Text
              </DashedAddButton>
              <DashedAddButton
                onClick={() =>
                  { addClause({ id: nextDraftId(), kind: 'meaning', text: '', count: MEANING_DEFAULT_COUNT, not: false }) }
                }
              >
                + Meaning
              </DashedAddButton>
              <DashedAddButton
                onClick={() =>
                  { addClause({
                    id: nextDraftId(),
                    kind: 'time',
                    field: 'created',
                    op: 'within',
                    date: 'today',
                    days: 7,
                    not: false,
                  }) }
                }
              >
                + Date
              </DashedAddButton>
              <DashedAddButton
                onClick={() => { addClause({ id: nextDraftId(), kind: 'task', state: 'todo', not: false }) }}
              >
                + Task
              </DashedAddButton>
              <DashedAddButton
                onClick={() => { addClause({ id: nextDraftId(), kind: 'shape', shape: 'children', not: false }) }}
              >
                + Shape
              </DashedAddButton>
              <DashedAddButton
                onClick={() => { addClause({ id: nextDraftId(), kind: BLOCK_KIND, is: 'search', not: false }) }}
              >
                + Kind
              </DashedAddButton>
              <DashedAddButton
                onClick={() => { addClause({ id: nextDraftId(), kind: 'relation', relation: 'made-at', target: '', depth: 0, not: false }) }}
              >
                + Place
              </DashedAddButton>
              <DashedAddButton onClick={() => { addClause({ id: nextDraftId(), kind: 'origin', from: 'elsewhere', edited: 'any', not: false }) }}>
                + Origin
              </DashedAddButton>
            </div>
            {draft.clauses.some((c) => c.kind === 'meaning') && <SemanticIndexNote />}
          </div>
  )
  if (bare) return body
  return (
    <div className="outline-item block-properties-item">
      <DisclosureToggle expanded={!collapsed} onToggle={toggle} label="Search" />
      <CollapsibleBody open={!collapsed} className="outline-item-children outline-item-children--fade">
        {body}
      </CollapsibleBody>
    </div>
  )
}

/**
 * What the semantic index can answer right now, under a meaning clause:
 * nothing while it is healthy and full, the Cmd+F line while it fills, and
 * the error when the worker is gone.
 */
function SemanticIndexNote() {
  const status = useSemanticStatus()
  if (status === null || status.model === null) return null
  if (status.error !== null) {
    return <div className="search-setup-error">Search by meaning is unavailable: {status.error}</div>
  }
  const filling = status.total === 0 || status.indexed < status.total || status.indexing
  if (!filling) return null
  return (
    <EmptyState size="list" className="search-setup-empty">
      {gettingReadyLine(status)}
    </EmptyState>
  )
}
