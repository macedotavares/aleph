// A search node's query as the index keeps it, one JSON row a node in
// `block_search_queries`, read and written. A leaf beside search.ts: it
// imports only the shared types and the context, so a module that reads a
// query stays out of search.ts's import loops
// (docs/plans/open-services-loop.md, Cut D).

import { meaningUnderNot, type SearchQuery } from '@aleph/shared'
import { AppError, nowMs, type Ctx } from './context.js'

export function getSearchQuery(ctx: Ctx, blockId: string): SearchQuery | null {
  const json = ctx.db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(blockId) as string | undefined
  if (json === undefined) {
    return null
  }
  try {
    // PORT NOTE: the Rust deserializes into a typed struct, so JSON that
    // parses but does not match the SearchQuery shape yields None there and
    // a loosely-shaped object here. Ported as-is.
    return JSON.parse(json) as SearchQuery
  } catch {
    // why: treat unparseable JSON as no query rather than failing — a
    // future schema change shouldn't soft-brick existing search nodes.
    return null
  }
}

export function setSearchQuery(ctx: Ctx, blockId: string, query: SearchQuery): void {
  if (query.filter !== null && query.filter !== undefined && meaningUnderNot(query.filter)) {
    // Decided with S4: "far in meaning" has no edge a user could predict.
    throw AppError.invalidInput('a meaning clause cannot sit under Not')
  }
  const now = nowMs()
  let json: string
  try {
    json = JSON.stringify(query)
  } catch (e) {
    throw AppError.invalidInput(`invalid search query: ${String(e)}`)
  }
  // A template copy follows its source's query while nobody edits it, as
  // its text does (FD2, docs/plans/fields.md): the copies holding the old
  // query, or none yet.
  const before = ctx.db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(blockId) as string | undefined
  ctx.db
    .prepare(
      'INSERT OR REPLACE INTO block_search_queries (block_id, query_json, updated_at) ' +
        "SELECT b.id, ?, ? FROM blocks b WHERE b.template_source_id = ? AND b.kind = 'search' " +
        'AND b.id NOT IN (SELECT block_id FROM trash) ' +
        'AND (NOT EXISTS (SELECT 1 FROM block_search_queries q WHERE q.block_id = b.id) ' +
        '  OR (SELECT q.query_json FROM block_search_queries q WHERE q.block_id = b.id) IS ?)',
    )
    .run(json, now, blockId, before ?? null)
  ctx.db
    .prepare(
      'INSERT INTO block_search_queries (block_id, query_json, updated_at) ' +
        'VALUES (?, ?, ?) ' +
        'ON CONFLICT(block_id) DO UPDATE SET query_json = excluded.query_json, updated_at = excluded.updated_at',
    )
    .run(blockId, json, now)
  // Also bump the block's updated_at so the org flush picks it up.
  ctx.db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(now, blockId)
  ctx.requestOrgSync()
}
