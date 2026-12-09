// "Connect X to Y" (TQ1 and TQ2, docs/plans/trail-queries.md): the question
// as the answer page asks it. The graph as the index stands, the
// question's meaning hops added, the search, and each path's rows as Keep
// writes them (TQ5). With no path all explicit, one search without
// meaning hops says whether what you wrote joins X and Y at all; when
// nothing does, the one path shown is the best by meaning, marked.

import { TRAIL_CONFIG, type TrailAnswer, type TrailMeaningTunables, type TrailPath, present } from '@aleph/shared'
import type { Ctx } from './context.js'
import { readTrailGraph } from './trail-graph.js'
import { addMeaningHops } from './trail-meaning.js'
import { pathRows, stopLabels } from './trail-rows.js'
import { cheapestPath, findPaths, pairKey, type FoundPath, type TagsOf } from './trail-search.js'
import { statement } from '../db/statements.js'

/** The hops walked lately: one page after another in the activity log. */
function walkedHops(ctx: Ctx): Set<string> {
  const views = ctx.activity?.recentViews(TRAIL_CONFIG.walkedViews) ?? []
  const out = new Set<string>()
  for (let i = 0; i + 1 < views.length; i++) {
    const a = present(views[i]).block
    const b = present(views[i + 1]).block
    if (a !== b) out.add(pairKey(a, b))
  }
  return out
}

/**
 * "Connect X to Y": the paths between two blocks, each with its rows as Keep
 * writes them. When what you wrote joins them nowhere within the
 * cap, the one path is the best by meaning, marked. `meaning` null asks with
 * what you wrote alone; `dismissed` holds the paths the page dismissed, each
 * by its stops (TQ3), which the answer leaves out with their near-copies.
 */
export async function getTrailAnswer(
  ctx: Ctx,
  from: string,
  to: string,
  meaning: TrailMeaningTunables | null = TRAIL_CONFIG.meaning,
  dismissed: ReadonlyArray<readonly string[]> = [],
): Promise<TrailAnswer> {
  if (from === to) return { from, to, paths: [], none: 'same' }
  const graph = readTrailGraph(ctx)
  const walked = walkedHops(ctx)
  const { indexing } = meaning === null ? { indexing: false } : await addMeaningHops(ctx, graph, from, to, meaning)
  const marks: Pick<TrailAnswer, 'noExplicit' | 'indexing'> = indexing ? { indexing: true } : {}
  let found = findPaths(graph, from, to, { walked, dismissed: new Set(dismissed.map((stops) => stops.join(' '))), tagsOf: tagsReader(ctx) })
  if (found.length === 0) {
    // Something joins them still, when every way it found was dismissed.
    const other = dismissed.length > 0 && cheapestPath(graph, from, to, { walked }) !== null
    return { from, to, paths: [], none: other ? 'no-other' : 'no-path', ...marks }
  }
  if (found.every((p) => p.hops.some((h) => h.kind === 'meaning')) && cheapestPath(graph, from, to, { walked, meaning: false }) === null) {
    found = found.slice(0, 1)
    marks.noExplicit = true
  }

  // Each path's rows as Keep writes them (TQ5): the answer shows the trail,
  // and the paths folded under it, the same way.
  const labels = stopLabels(ctx.db, found.flatMap((p) => [...p.stops, ...(p.alike ?? []).flatMap((a) => a.stops)]))
  const shown = (p: FoundPath): TrailPath | null => {
    const rows = pathRows(p, labels)
    if (rows === null) return null
    const alike = (p.alike ?? []).flatMap((a) => shown(a) ?? [])
    return { stops: p.stops, hops: p.hops, rows, cost: p.cost, ...(alike.length > 0 ? { alike } : {}) }
  }
  const paths = found.flatMap((p) => shown(p) ?? [])
  return paths.length === 0 ? { from, to, paths, none: 'no-path', ...marks } : { from, to, paths, ...marks }
}

/** A block's tags as one key, sorted, '' for none: what folds two stops in one place (`findPaths`). */
function tagsReader(ctx: Ctx): TagsOf {
  const seen = new Map<string, string>()
  return (id) => {
    let tags = seen.get(id)
    if (tags === undefined) {
      tags = (statement(ctx.db, 'SELECT tag FROM block_tags WHERE block_id = ? ORDER BY tag', { pluck: true }).all(id) as string[]).join(' ')
      seen.set(id, tags)
    }
    return tags
  }
}
