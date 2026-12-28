// The mark that a node is published (docs/plans/n4-publish.md, 4.3 and 4.4):
// the instance's domain in the node's drawer, `:PUBLISHED: pub.alephweb.org`, which
// the index keeps in `blocks.published` as the drawer holds it. A value that
// is no domain is kept in the file and draws no mark. The mark sits on the
// node the person published and on none under it, and setting it leaves the
// node's edited time alone, so publishing changes no fingerprint.

import type { Database } from 'better-sqlite3'
import { ANCHOR_BLOCK_IDS, CONTAINER_KINDS, DOMAIN, TAGS_BLOCK_ID, isPublishedId } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { AppError, type Ctx } from './context.js'

/** The domain a drawer's `:PUBLISHED:` names, by N3's rule, or null when the text names none. */
export function publishedDomain(raw: string | null): string | null {
  return raw !== null && DOMAIN.test(raw) ? raw : null
}

/**
 * Whether `id` names a node that can be published (4.4): any block but an anchor, a tag's block, a field's
 * definition, a block of a container kind, a block in the Trash, and a block whose `:ID:` N2's rule refuses (D24).
 * A day, a month and a year can be published. Someone else's shared node, and a row of it, is its owner's to
 * publish (docs/plans/network.md, rule 3).
 */
export function publishable(db: Database, id: string): boolean {
  if (ANCHOR_BLOCK_IDS.has(id) || !isPublishedId(id)) return false
  const kinds = CONTAINER_KINDS.map(() => '?').join(', ')
  return (
    statement(
      db,
      `SELECT 1 FROM blocks b WHERE b.id = ? AND (b.kind IS NULL OR b.kind NOT IN (${kinds}))
         AND NOT EXISTS (SELECT 1 FROM trash WHERE block_id = b.id)
         AND NOT EXISTS (SELECT 1 FROM property_definitions WHERE id = b.id)
         AND NOT EXISTS (SELECT 1 FROM shared_blocks s JOIN shared_nodes n ON n.node_id = s.node_id WHERE s.block_id = b.id AND n.state = 'theirs')
         AND NOT EXISTS (SELECT 1 FROM placements WHERE block_id = b.id AND parent_id = ?)`,
    ).get(id, ...CONTAINER_KINDS, TAGS_BLOCK_ID) !== undefined
  )
}

/**
 * Marks `id` as published on `domain`, or takes its mark away with null: the column now, its drawer at the next
 * save. A mark goes only on a node that can be published, and only as a domain N3's rule accepts. Taking one away
 * works on any block, a node in the Trash among them, since Unpublish takes a deleted node down too.
 */
export function setPublished(ctx: Ctx, id: string, domain: string | null): void {
  const { db } = ctx
  if (statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(id) === undefined) throw AppError.notFound(id)
  if (domain !== null && !publishable(db, id)) throw AppError.invalidInput('this node can’t be published')
  if (domain !== null && publishedDomain(domain) === null) throw AppError.invalidInput('an instance is named by its domain')
  // The edited time stays: the mark is no edit of the node's, and its fingerprint holds.
  const changed = statement(db, 'UPDATE blocks SET published = ? WHERE id = ? AND published IS NOT ?').run(domain, id, domain).changes
  if (changed > 0) ctx.requestOrgSync()
}

/** Block `id` as the publishing keeper reads it (4.6): its mark's domain, whether it is in the Trash, and its text. Null when no block has the id. */
export function markOf(db: Database, id: string): { domain: string | null; trashed: boolean; content: string } | null {
  const row = statement(db, 'SELECT published, content, EXISTS (SELECT 1 FROM trash WHERE block_id = blocks.id) AS trashed FROM blocks WHERE id = ?').get(
    id,
  ) as { published: string | null; content: string; trashed: number } | undefined
  return row === undefined ? null : { domain: publishedDomain(row.published), trashed: row.trashed === 1, content: row.content }
}

/** The ids among `ids` whose block carries a mark that names a domain, read by id: what a take from another computer may have marked (4.6). */
export function markedAmong(db: Database, ids: readonly string[]): string[] {
  const rows = statement(db, 'SELECT id, published FROM blocks WHERE id IN (SELECT value FROM json_each(?)) AND published IS NOT NULL', { raw: true }).all(
    JSON.stringify(ids),
  ) as Array<[string, string]>
  return rows.filter(([, raw]) => publishedDomain(raw) !== null).map(([id]) => id)
}

/**
 * Every node that carries the mark, by id, with the instance's domain and whether it is in the Trash: the published
 * nodes, whichever computer marked them. A drawer whose value is no domain draws no mark and is left out. Read by the
 * index of the marked rows alone (migration v69), never `blocks` whole.
 */
export function publishedRoots(db: Database): Array<{ id: string; domain: string; trashed: boolean }> {
  const rows = statement(
    db,
    `SELECT b.id, b.published, EXISTS (SELECT 1 FROM trash t WHERE t.block_id = b.id) AS trashed
       FROM blocks b WHERE b.published IS NOT NULL`,
    { raw: true },
  ).all() as Array<[string, string, number]>
  const out: Array<{ id: string; domain: string; trashed: boolean }> = []
  for (const [id, raw, trashed] of rows) {
    const domain = publishedDomain(raw)
    if (domain !== null) out.push({ id, domain, trashed: trashed === 1 })
  }
  // In id order, sorted here: given an ORDER BY, SQLite walks the whole table by its key to keep it.
  return out.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}
