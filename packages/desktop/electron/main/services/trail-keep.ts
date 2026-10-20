// Keep (TQ3, docs/plans/trail-queries.md): one path of "connect X to Y"
// kept as a trail, a node of its own on today's day. Its heading reads
// "X → Y", its drawer keeps the question (`:FROM:`, `:TO:`), and each stop
// is a row reading the hop into it, an arrow and the stop's link, the first
// "from": a row that is more than its link is no placement line (rule 2),
// so no stop is a clone, and the whole path reads in Emacs. The rows go in
// through the paste of rows (`pasteHeadings`): one transaction, one undo
// step, redo with the same ids.

import {
  TRAIL_KIND,
  formatOrgLink,
  type KeepTrailRequest,
  type KeptTrail,
  type ReplaceTrailPathRequest,
  type ReplacedTrailPath,
  type TrailHop,
  type TrailPathIds,
  type TrailRecord,
} from '@aleph/shared'
import { plainOrgBlock, type FragmentNode } from '@aleph/org'
import type { Database } from 'better-sqlite3'
import { getOrCreateToday } from './blocks.js'
import { blockLabel } from './code-blocks.js'
import { AppError, type Ctx } from './context.js'
import { deleteRendering } from './delete-rendering.js'
import { pasteHeadings } from './paste-rows.js'
import { keptTrails, readTrail } from './trail-question.js'

/** How a hop reads on its stop's row: its reason, a meaning hop's score after it. */
function hopText(hop: TrailHop | null): string {
  if (hop === null) return 'from'
  return hop.score === undefined ? hop.reason : `${hop.reason} ${hop.score.toFixed(2)}`
}

/** The path is X to Y, one hop into each stop after the first. */
function checkPath(from: string, to: string, path: TrailPathIds): void {
  const { stops, hops } = path
  if (stops.length < 2 || hops.length !== stops.length - 1 || stops[0] !== from || stops[stops.length - 1] !== to) {
    throw AppError.invalidInput('not a path from X to Y')
  }
}

/** Each stop's label, as a mention of it reads. A stop gone since the answer was read refuses. */
function stopLabels(db: Database, stops: string[]): Map<string, string> {
  const rows = db
    .prepare(
      'SELECT id, content, kind FROM blocks WHERE id IN (SELECT value FROM json_each(?)) ' +
        'AND id NOT IN (SELECT block_id FROM trash)',
    )
    .all(JSON.stringify([...new Set(stops)])) as Array<{ id: string; content: string; kind: string | null }>
  const labels = new Map(rows.map((r) => [r.id, blockLabel(r.content, r.kind)]))
  if (stops.some((id) => !labels.has(id))) throw AppError.invalidInput('a stop of this path is gone')
  return labels
}

/** One row per stop: the hop into it, an arrow, its link. */
function stopRows(path: TrailPathIds, labels: Map<string, string>, level: number): FragmentNode[] {
  return path.stops.map((id, i) => ({
    block: plainOrgBlock(`${hopText(i === 0 ? null : path.hops[i - 1]!)} → ${formatOrgLink(id, labels.get(id)!)}`, level),
    children: [],
  }))
}

/** Keep: the path as a trail, last on today's day. */
export function keepTrail(ctx: Ctx, request: KeepTrailRequest): KeptTrail {
  const { from, to, path } = request
  checkPath(from, to, path)
  return ctx.db.transaction(() => {
    const labels = stopLabels(ctx.db, path.stops)
    const day = getOrCreateToday(ctx)
    const trail = plainOrgBlock(`${labels.get(from)!} → ${labels.get(to)!}`, 1)
    trail.kind = TRAIL_KIND
    trail.trailFrom = formatOrgLink(from, labels.get(from)!)
    trail.trailTo = formatOrgLink(to, labels.get(to)!)
    const pasted = pasteHeadings(ctx, { kind: 'end', parentId: day.dayId }, [
      { block: trail, children: stopRows(path, labels, 2) },
    ])
    return { trailId: pasted.rows[0]!.blockId, dayId: day.dayId, pasted }
  })()
}

/**
 * Answer again's Keep: the trail's rows give way to `path`, in one
 * transaction. Each row goes as Delete takes it (`deleteRendering`): one
 * whose only place is the trail to the Trash, with what is under it; a
 * clone's place lifted, its node kept. The trail keeps its question, so
 * the path must still be X to Y.
 */
export function replaceTrailPath(ctx: Ctx, request: ReplaceTrailPathRequest): ReplacedTrailPath {
  const { db } = ctx
  const trail = readTrail(db, request.trailId)
  if (trail === null || trail.from === null || trail.to === null) throw AppError.notFound('no trail to replace the path of')
  checkPath(trail.from, trail.to, request.path)
  return db.transaction(() => {
    const labels = stopLabels(db, request.path.stops)
    const rows = db
      .prepare(
        'SELECT p.id AS placementId, p.block_id AS blockId, p.position AS position FROM placements p ' +
          'WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.position',
      )
      .all(request.trailId) as Array<{ placementId: string; blockId: string; position: string }>
    const removed = rows.map((row) => ({ ...row, done: deleteRendering(ctx, row.placementId) }))
    const pasted = pasteHeadings(ctx, { kind: 'end', parentId: request.trailId }, stopRows(request.path, labels, 1))
    return { removed, pasted }
  })()
}

/** A trail as the index holds it, or null (the trail's page reads it). */
export function getTrail(ctx: Ctx, trailId: string): TrailRecord | null {
  return readTrail(ctx.db, trailId)
}

/** The trails asking "connect `from` to `to`", the newest first: what the answer page marks Kept. */
export function getKeptTrails(ctx: Ctx, from: string, to: string): TrailRecord[] {
  return keptTrails(ctx.db, from, to)
}
