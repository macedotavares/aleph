// The source of a `search-result` property (docs/plans/property-types.md).
//
// A search-result property's values are the nodes a search finds, and the
// search is the definition's own: its search-node children, read only while
// the type is `search-result`. Under any other type they are ordinary
// content, so retyping away and back finds them intact. With none, any node
// is a value.
//
// The tag a new value is given is the first source's first tag clause: one
// source of truth, the query, visible and editable under the definition.

import type { Database } from 'better-sqlite3'
import type { FilterNode, PrimitiveType, SearchQuery } from '@aleph/shared'
import { OPTIONS_KIND, tagFilterParts } from '@aleph/shared'
import { randomUUID } from 'node:crypto'
import type { Ctx } from './context.js'
import { positionAfterLast } from './positions.js'
import { getSearchQuery, setSearchQuery } from './search.js'

type TagClause = Extract<FilterNode, { kind: 'tag' }>

const LIVE = 'AND b.id NOT IN (SELECT block_id FROM trash)'

/** The search nodes directly under `parentId`, in order. */
function searchChildren(db: Database, parentId: string): string[] {
  return db
    .prepare(
      'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        `WHERE p.parent_id = ? AND b.kind = 'search' ${LIVE} ORDER BY p.position ASC`,
    )
    .pluck()
    .all(parentId) as string[]
}

/** A query's first tag clause, depth first, or null. */
function firstTagClause(node: FilterNode | null | undefined): TagClause | null {
  if (!node) return null
  if (node.kind === 'tag') return node
  if (node.kind === 'all' || node.kind === 'any') {
    for (const child of node.children) {
      const found = firstTagClause(child)
      if (found) return found
    }
  }
  return null
}

/** The first source that asks for a tag, with its query. */
function taggedSource(ctx: Ctx, defId: string): { id: string; query: SearchQuery; clause: TagClause } | null {
  for (const id of searchChildren(ctx.db, defId)) {
    const query = getSearchQuery(ctx, id)
    const clause = firstTagClause(query?.filter)
    if (query && clause) return { id, query, clause }
  }
  return null
}

/** What a definition reports about its source; nothing unless it is a search result. */
export function sourceOf(ctx: Ctx, defId: string, type: PrimitiveType): { hasSource: boolean; sourceTag: string | null } {
  if (type !== 'search-result') return { hasSource: false, sourceTag: null }
  const hasSource = searchChildren(ctx.db, defId).length > 0
  const source = hasSource ? taggedSource(ctx, defId) : null
  return { hasSource, sourceTag: source ? (tagFilterParts(source.clause).tags[0] ?? null) : null }
}

const titleFor = (tag: string) => `Nodes tagged ${tag}`

/**
 * Point the definition's source at `tag`: the first tag clause of its
 * searches is rewritten, and a search is written under the definition when
 * none asks for a tag.
 */
export function setSourceTag(ctx: Ctx, defId: string, tag: string, now: number): void {
  const { db } = ctx
  const source = taggedSource(ctx, defId)
  if (source) {
    const before = tagFilterParts(source.clause).tags[0] ?? ''
    source.clause.op = 'has-any'
    source.clause.tags = [tag]
    delete source.clause.tag
    setSearchQuery(ctx, source.id, source.query)
    // A title the setting wrote follows the tag; one the user wrote stays.
    db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ? AND content = ?')
      .run(titleFor(tag), now, source.id, titleFor(before))
    return
  }
  const id = randomUUID()
  db.prepare(
    "INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, 'search', ?, ?)",
  ).run(id, titleFor(tag), now, now)
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(randomUUID(), id, defId, positionAfterLast(db, defId), now)
  setSearchQuery(ctx, id, { filter: { kind: 'all', children: [{ kind: 'tag', op: 'has-any', tags: [tag] }] } })
}

/**
 * At load: the Values mode `tagged`, and a Fixed property whose Options hold
 * only searches, become `search-result`. Their searches move from the
 * `Options` container to directly under the definition, and the container
 * goes when that empties it. A container that mixes searches and values
 * stays Fixed; its searches stop contributing (Options hold values).
 */
export function migrateToSearchResult(db: Database, now: number): void {
  const defs = db
    .prepare("SELECT id, values_mode FROM property_definitions WHERE values_mode IN ('tagged', 'fixed')")
    .all() as Array<{ id: string; values_mode: string }>
  const children = db.prepare(
    'SELECT p.id AS placementId, b.kind AS kind FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      `WHERE p.parent_id = ? ${LIVE} ORDER BY p.position ASC`,
  )
  const containerOf = db.prepare(
    'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      `WHERE p.parent_id = ? AND b.kind = ? ${LIVE} ORDER BY p.position ASC`,
  ).pluck()
  const retype = db.prepare(
    "UPDATE property_definitions SET type = 'search-result', values_mode = 'freeform', updated_at = ? WHERE id = ?",
  )
  const move = db.prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
  for (const def of defs) {
    const containerId = (containerOf.get(def.id, OPTIONS_KIND) as string | undefined) ?? null
    const inside = containerId === null
      ? []
      : (children.all(containerId) as Array<{ placementId: string; kind: string | null }>)
    const searches = inside.filter((c) => c.kind === 'search')
    const onlySearches = searches.length > 0 && searches.length === inside.length
    if (def.values_mode !== 'tagged' && !onlySearches) continue
    retype.run(now, def.id)
    // A tagged container that also holds values keeps them, inert.
    for (const s of searches) move.run(def.id, positionAfterLast(db, def.id), s.placementId)
    if (containerId !== null && searches.length === inside.length) {
      db.prepare('DELETE FROM placements WHERE block_id = ?').run(containerId)
      db.prepare('DELETE FROM blocks WHERE id = ?').run(containerId)
    }
  }
}
