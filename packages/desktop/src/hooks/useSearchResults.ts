import { useContext, useEffect, useRef, useState, type RefObject } from 'react'
import type { BlockWithPlacement, SearchQuery } from '@aleph/shared'
import { holdsMeaningClause } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useSemanticFillSettled } from './useSemanticSearch.js'
import { GRAPH_CHANGED_TOPIC, GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'
import { DataVersionContext, useTopicVersion, useTravelLanding } from '../contexts/DataVersion.js'
import { historyScope } from '../lib/history-scope.js'

/**
 * A node's query run once for what the writes left it: a node on screen
 * twice (a sidebar pin that is also a row on Home) shares one run, where
 * each ran its own (TASKS.md, Search, your answer of 2026-10-13). A run is
 * shared while it is in flight and for a moment after, at the same writes,
 * query and version in view, so a query that reads the clock never answers
 * from long ago.
 */
const SHARE_MS = 2000
const runs = new Map<string, { at: string; started: number; run: Promise<BlockWithPlacement[]> }>()

function sharedRun(blockId: string, query: SearchQuery, listKey: string, at: string): Promise<BlockWithPlacement[]> {
  const now = Date.now()
  const last = runs.get(listKey)
  if (last !== undefined && last.at === at && now - last.started < SHARE_MS) return last.run
  const run = localDataService.executeSearchQuery(blockId, query)
  runs.set(listKey, { at, started: now, run })
  // A failed run isn't handed to the next caller.
  run.catch(() => { if (runs.get(listKey)?.run === run) runs.delete(listKey) })
  return run
}

interface SearchResultsOptions {
  /**
   * The search node on screen. While the last click or focus landed inside
   * it, a result that stops matching stays where it was, and it leaves at
   * the next click or focus outside.
   */
  holdWithin?: RefObject<HTMLElement | null>
  /**
   * Its results are out of sight. It runs again once the writes pause, and
   * at once when it opens, unless no write came since its last run.
   */
  collapsed?: boolean
}

/**
 * A search node's results, live: the query runs again when it changes and
 * after any write, wherever it was made (docs/plans/live-search-results.md).
 *
 * A row held by `holdWithin` never goes from under the hand working on it,
 * and a tick by mistake is undone where it happened. A changed query drops
 * those rows at once, and so does a trashed node.
 */
export function useSearchResults(
  blockId: string,
  query: SearchQuery | null,
  { holdWithin, collapsed = false }: SearchResultsOptions = {},
) {
  const searchVersion = useTopicVersion(`search:${blockId}`)
  const { getVersion } = useContext(DataVersionContext)
  // Every row calls this hook. Only one with a query listens for writes; the
  // rest stay on their own topic, which only a search node's config bumps.
  const writeTopic = collapsed ? GRAPH_SETTLED_TOPIC : GRAPH_CHANGED_TOPIC
  const graphVersion = useTopicVersion(query ? writeTopic : `search:${blockId}`)
  const [items, setItems] = useState<BlockWithPlacement[]>([])
  const [loading, setLoading] = useState(query !== null)
  const [releases, setReleases] = useState(0)
  // A refresh that moves rows lands with their travel topic, so they slide.
  const land = useTravelLanding()
  // What the list shows, and for which node and query: rows are held only
  // across writes, so a new query starts from a clean list.
  const shown = useRef({ key: '', items: [] as BlockWithPlacement[], json: '[]' })
  const held = useRef(new Set<string>())
  const inside = useRef(false)

  // A query that matches by meaning runs again when the index finishes a
  // pass, so its list completes as the vectors do (S4).
  const fillTick = useSemanticFillSettled(
    query?.filter !== null && query?.filter !== undefined && holdsMeaningClause(query.filter),
  )

  // Stable cache key so the effect doesn't fire when an equal query is
  // re-built each render.
  const queryKey = query ? JSON.stringify(query) : '__empty__'
  const listKey = `${blockId}\n${queryKey}`
  const holds = holdWithin !== undefined && query !== null

  // Where the user works: inside the search node or elsewhere. A menu, a
  // picker or a dialog renders in a portal outside the app's root and
  // counts as neither, so a result's right-click menu keeps its row inside.
  useEffect(() => {
    if (!holds) return
    const root = document.getElementById('root')
    inside.current = holdWithin.current?.contains(document.activeElement) ?? false
    const onActivity = (e: Event) => {
      if (!(e.target instanceof Node)) return
      if (root !== null && !root.contains(e.target)) return
      const now = holdWithin.current?.contains(e.target) ?? false
      if (inside.current && !now && held.current.size > 0) setReleases((n) => n + 1)
      inside.current = now
    }
    document.addEventListener('pointerdown', onActivity, true)
    document.addEventListener('focusin', onActivity, true)
    return () => {
      document.removeEventListener('pointerdown', onActivity, true)
      document.removeEventListener('focusin', onActivity, true)
    }
  }, [holds, holdWithin])

  useEffect(() => {
    let cancelled = false
    const show = (next: BlockWithPlacement[], nextHeld: Set<string>, refreshed = false) => {
      held.current = nextHeld
      // A refresh that finds the same rows leaves the list as it is; one
      // that moves them, on the list already shown, lets them travel.
      const json = JSON.stringify(next)
      if (shown.current.json !== json) {
        if (refreshed && shown.current.key === listKey) land(() => setItems(next))
        else setItems(next)
      }
      shown.current = { key: listKey, items: next, json }
      setLoading(false)
    }
    if (!query || !blockId) {
      show([], new Set())
      return
    }
    if (shown.current.key !== listKey) setLoading(true)
    const previous = shown.current.key === listKey ? shown.current.items : []
    const holding = holds && inside.current
    // Every write moves this, whichever topic this node listens to.
    const at = `${getVersion(GRAPH_CHANGED_TOPIC)}:${searchVersion}:${fillTick}:${historyScope() ?? ''}`
    void (async () => {
      try {
        const fresh = await sharedRun(blockId, query, listKey, at)
        const next = holding ? await keepLeavers(previous, fresh) : { items: fresh, held: new Set<string>() }
        if (cancelled) return
        // The user may have moved on while the query ran.
        if (holding && !inside.current) show(fresh, new Set(), true)
        else show(next.items, next.held, true)
      } catch (err) {
        if (cancelled) return
        // Surface the error to the console; the panel already renders the
        // current `items` and the user can edit the query to recover.
        console.error('[search] execute failed', err)
        show([], new Set())
      }
    })()
    return () => {
      cancelled = true
    }
  }, [blockId, queryKey, searchVersion, graphVersion, releases, collapsed, fillTick, land, getVersion])

  return { items, loading }
}

/**
 * `fresh`, with each row of `previous` that dropped out of it put back where
 * it was. Each is fetched again so it shows its new state (a tick struck
 * through); a node that is gone or in the trash stays out.
 */
async function keepLeavers(
  previous: BlockWithPlacement[],
  fresh: BlockWithPlacement[],
): Promise<{ items: BlockWithPlacement[]; held: Set<string> }> {
  const freshIds = new Set(fresh.map((r) => r.block.id))
  const leavers = previous.filter((r) => !freshIds.has(r.block.id))
  if (leavers.length === 0) return { items: fresh, held: new Set() }
  const rows = await Promise.all(leavers.map((r) => localDataService.getBlockRow(r.block.id)))
  const kept = new Map<string, BlockWithPlacement>()
  leavers.forEach((r, i) => {
    const row = rows[i]
    if (row) kept.set(r.block.id, row)
  })
  // Walk the old order: a kept row goes right after the last row seen.
  const items = [...fresh]
  let after = -1
  for (const r of previous) {
    const row = kept.get(r.block.id)
    if (row) {
      items.splice(++after, 0, row)
      continue
    }
    const at = items.findIndex((i) => i.block.id === r.block.id)
    if (at !== -1) after = at
  }
  return { items, held: new Set(kept.keys()) }
}
