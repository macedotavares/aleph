// A trail's question (TQ3, docs/plans/trail-queries.md): X and Y, kept in
// `block_trails` from the trail's `:FROM:` and `:TO:`, as a search node's
// query is in `block_search_queries`. Each end is an `id:` link whose label
// follows a rename of its block as a mention's does (`labels.ts`); an end a
// hand wrote as text, with no link, keeps its text as the label and no id,
// and is written back as it was.
//
// The path is the trail's rows: each row's first `id:` link, in order.

import type { Database } from 'better-sqlite3'
import { TRAIL_KIND, formatOrgLink, type TrailRecord } from '@aleph/shared'
import { extractInlineLinks, parseOrgLink } from '@aleph/org'
import { statement } from '../db/statements.js'

/** One end of the question: the block it names, or none, and its label. */
export interface TrailEnd {
  id: string | null
  label: string
}

/** An end as the drawer holds it: a link, or text. */
export function readTrailEnd(raw: string): TrailEnd {
  const link = parseOrgLink(raw)
  return link === null ? { id: null, label: raw.trim() } : { id: link.uuid, label: link.label }
}

/** An end as the drawer writes it. */
export function formatTrailEnd(id: string | null, label: string): string {
  return id === null ? label : formatOrgLink(id, label)
}

/** Set a trail's question. */
export function setTrailQuestion(db: Database, blockId: string, from: TrailEnd, to: TrailEnd, now: number): void {
  statement(
    db,
    'INSERT OR REPLACE INTO block_trails (block_id, from_id, from_label, to_id, to_label, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(blockId, from.id, from.label, to.id, to.label, now)
}

/** A trail's question from its drawer's two lines; a trail missing either has none. */
export function setTrailQuestionFromOrg(
  db: Database,
  blockId: string,
  from: string | null,
  to: string | null,
  now: number,
): void {
  if (from === null || to === null) return
  setTrailQuestion(db, blockId, readTrailEnd(from), readTrailEnd(to), now)
}

/** A copy of a trail asks what its source asks. */
export function copyTrailQuestion(db: Database, sourceId: string, copyId: string, now: number): void {
  statement(
    db,
    'INSERT OR IGNORE INTO block_trails (block_id, from_id, from_label, to_id, to_label, updated_at) ' +
      'SELECT ?, from_id, from_label, to_id, to_label, ? FROM block_trails WHERE block_id = ?',
  ).run(copyId, now, sourceId)
}

/** Each live row's first `id:` link under `trailId`, in order: the trail's path. */
export function trailStops(db: Database, trailId: string): string[] {
  const contents = statement(
    db,
    'SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position',
    { pluck: true },
  ).all(trailId) as string[]
  const stops: string[] = []
  for (const content of contents) {
    const first = extractInlineLinks(content)[0]
    if (first !== undefined) stops.push(first[0])
  }
  return stops
}

interface TrailRow {
  block_id: string
  from_id: string | null
  from_label: string
  to_id: string | null
  to_label: string
}

function record(db: Database, row: TrailRow): TrailRecord {
  return {
    id: row.block_id,
    from: row.from_id,
    fromLabel: row.from_label,
    to: row.to_id,
    toLabel: row.to_label,
    stops: trailStops(db, row.block_id),
  }
}

/**
 * A live trail as the index holds it, or null. A block turned into another
 * kind keeps its row for an undo to turn it back (`settleTrails`), and is
 * no trail meanwhile.
 */
export function readTrail(db: Database, trailId: string): TrailRecord | null {
  const row = statement(
    db,
    'SELECT t.block_id, t.from_id, t.from_label, t.to_id, t.to_label FROM block_trails t JOIN blocks b ON b.id = t.block_id ' +
      `WHERE t.block_id = ? AND b.kind = '${TRAIL_KIND}' AND t.block_id NOT IN (SELECT block_id FROM trash)`,
  ).get(trailId) as TrailRow | undefined
  return row === undefined ? null : record(db, row)
}

/** The live trails asking "connect `from` to `to`", the newest first. */
export function keptTrails(db: Database, from: string, to: string): TrailRecord[] {
  const rows = statement(
    db,
    'SELECT t.block_id, t.from_id, t.from_label, t.to_id, t.to_label FROM block_trails t JOIN blocks b ON b.id = t.block_id ' +
      `WHERE t.from_id = ? AND t.to_id = ? AND b.kind = '${TRAIL_KIND}' AND t.block_id NOT IN (SELECT block_id FROM trash) ` +
      'ORDER BY b.created_at DESC, t.block_id',
  ).all(from, to) as TrailRow[]
  return rows.map((row) => record(db, row))
}
