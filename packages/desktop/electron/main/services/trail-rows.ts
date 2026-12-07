// A trail's rows (TQ3, TQ5, docs/plans/trail-queries.md): each stop a row
// reading the hop into it, an arrow and the stop's link, the first "from".
// Keep writes them, and the answer shows them as they will be written, so
// the two read the same from one builder.

import { formatOrgLink, type TrailHop, present } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { blockLabel } from './code-blocks.js'

/** How a hop reads on its stop's row: its reason, a meaning hop's score after it. */
function hopText(hop: TrailHop | null): string {
  if (hop === null) return 'from'
  return hop.score === undefined ? hop.reason : `${hop.reason} ${hop.score.toFixed(2)}`
}

/** Each live stop's label, as a mention of it reads; a stop in the Trash has none. */
export function stopLabels(db: Database, stops: readonly string[]): Map<string, string> {
  const rows = db
    .prepare(
      'SELECT id, content, kind FROM blocks WHERE id IN (SELECT value FROM json_each(?)) ' +
        'AND id NOT IN (SELECT block_id FROM trash)',
    )
    .all(JSON.stringify([...new Set(stops)])) as Array<{ id: string; content: string; kind: string | null }>
  return new Map(rows.map((r) => [r.id, blockLabel(r.content, r.kind)]))
}

/** A path's rows, one per stop, X first; null when a stop has no label (it is gone). */
export function pathRows(path: { stops: readonly string[]; hops: readonly TrailHop[] }, labels: ReadonlyMap<string, string>): string[] | null {
  const rows: string[] = []
  for (let i = 0; i < path.stops.length; i++) {
    const id = present(path.stops[i])
    const label = labels.get(id)
    if (label === undefined) return null
    rows.push(`${hopText(i === 0 ? null : present(path.hops[i - 1]))} → ${formatOrgLink(id, label)}`)
  }
  return rows
}
