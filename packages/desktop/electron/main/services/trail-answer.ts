// "Connect X to Y" (TQ1 and TQ2, docs/plans/trail-queries.md): the question
// as the answer page asks it. The graph as the index stands, the
// question's meaning hops added, the search, and each stop at its home
// placement with its path. With no path all explicit, one search without
// meaning hops says whether what you wrote joins X and Y at all; when
// nothing does, the one path shown is the best by meaning, marked.

import { TRAIL_CONFIG, type ReferenceEntry, type TrailAnswer, type TrailMeaningTunables } from '@aleph/shared'
import { getBlockRows } from './blocks.js'
import type { Ctx } from './context.js'
import { buildAncestorPaths, pathParentId } from './placements.js'
import { dropPairs, readTrailGraph } from './trail-graph.js'
import { addMeaningHops } from './trail-meaning.js'
import { cheapestPath, findPaths, pairKey } from './trail-search.js'

/** The hops walked lately: one page after another in the activity log. */
export function walkedHops(ctx: Ctx): Set<string> {
  const views = ctx.activity?.recentViews(TRAIL_CONFIG.walkedViews) ?? []
  const out = new Set<string>()
  for (let i = 0; i + 1 < views.length; i++) {
    const a = views[i]!.block
    const b = views[i + 1]!.block
    if (a !== b) out.add(pairKey(a, b))
  }
  return out
}

/**
 * "Connect X to Y": the paths between two blocks, each stop at its home
 * placement with its path. When what you wrote joins them nowhere within the
 * cap, the one path is the best by meaning, marked. `meaning` null asks with
 * what you wrote alone; `skip` leaves out the hops between each pair, the
 * ones the page dismissed (TQ3).
 */
export async function getTrailAnswer(
  ctx: Ctx,
  from: string,
  to: string,
  meaning: TrailMeaningTunables | null = TRAIL_CONFIG.meaning,
  skip: ReadonlyArray<readonly [string, string]> = [],
): Promise<TrailAnswer> {
  if (from === to) return { from, to, paths: [], none: 'same' }
  const graph = readTrailGraph(ctx)
  const walked = walkedHops(ctx)
  const { indexing } = meaning === null ? { indexing: false } : await addMeaningHops(ctx, graph, from, to, meaning)
  // After the meaning hops: a dismissed pair would otherwise come back as
  // two blocks close in meaning that nothing ties.
  dropPairs(graph, skip)
  const marks: Pick<TrailAnswer, 'noExplicit' | 'indexing'> = indexing ? { indexing: true } : {}
  let found = findPaths(graph, from, to, walked)
  if (found.length === 0) return { from, to, paths: [], none: 'no-path', ...marks }
  if (found.every((p) => p.hops.some((h) => h.kind === 'meaning')) && cheapestPath(graph, from, to, { walked, meaning: false }) === null) {
    found = found.slice(0, 1)
    marks.noExplicit = true
  }

  const rows = getBlockRows(ctx, [...new Set(found.flatMap((p) => p.stops))])
  const starts = new Map<string, string | null>()
  for (const [id, row] of rows) starts.set(id, pathParentId(ctx, id, row.placement.parentId))
  const ancestors = buildAncestorPaths(ctx, [...starts.values()])
  const entryOf = (id: string): ReferenceEntry | null => {
    const row = rows.get(id)
    if (row === undefined) return null
    const start = starts.get(id)
    return {
      block: row.block,
      placement: row.placement,
      placementCount: row.placementCount,
      referenceCount: row.referenceCount,
      ancestors: start === null || start === undefined ? [] : (ancestors.get(start) ?? []),
    }
  }
  const paths = found.flatMap((p) => {
    const stops = p.stops.map(entryOf)
    return stops.every((s): s is ReferenceEntry => s !== null) ? [{ stops, hops: p.hops, cost: p.cost }] : []
  })
  return paths.length === 0 ? { from, to, paths, none: 'no-path', ...marks } : { from, to, paths, ...marks }
}
