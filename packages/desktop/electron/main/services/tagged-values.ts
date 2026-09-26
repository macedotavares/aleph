// The tag of a `tagged` property (Part 1, Stage 4,
// docs/plans/tagged-reference-values.md).
//
// A tagged property's options are the nodes a search in its `Options`
// container finds, so the tag lives in that search node's query: one source
// of truth, visible and editable under the definition. The definition
// reports it back as `valuesTag`, and the Values setting points the search
// at another tag. A clause the user added to the search stays when the tag
// changes, and narrows the options.

import type { FilterNode, SearchQuery } from '@aleph/shared'
import { tagFilterParts } from '@aleph/shared'
import { randomUUID } from 'node:crypto'
import type { Ctx } from './context.js'
import { positionAfterLast } from './positions.js'
import { getSearchQuery, setSearchQuery } from './search.js'

type TagClause = Extract<FilterNode, { kind: 'tag' }>

/** The search nodes directly in the container, in order. */
function searchSources(ctx: Ctx, containerId: string): string[] {
  return ctx.db
    .prepare(
      "SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id " +
        "WHERE p.parent_id = ? AND b.kind = 'search' " +
        'AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position ASC',
    )
    .pluck()
    .all(containerId) as string[]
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
function taggedSource(ctx: Ctx, containerId: string): { id: string; query: SearchQuery; clause: TagClause } | null {
  for (const id of searchSources(ctx, containerId)) {
    const query = getSearchQuery(ctx, id)
    const clause = firstTagClause(query?.filter)
    if (query && clause) return { id, query, clause }
  }
  return null
}

/** The tag the container's search asks for, or null when it asks for none. */
export function valuesTagOf(ctx: Ctx, containerId: string | null): string | null {
  if (containerId === null) return null
  const source = taggedSource(ctx, containerId)
  return source ? (tagFilterParts(source.clause).tags[0] ?? null) : null
}

const titleFor = (tag: string) => `Nodes tagged ${tag}`

/**
 * Point the container's search at `tag`: its first tag clause is rewritten,
 * and a search is created at the end of the container when there is none.
 */
export function setValuesTag(ctx: Ctx, containerId: string, tag: string, now: number): void {
  const { db } = ctx
  const source = taggedSource(ctx, containerId)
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
  ).run(randomUUID(), id, containerId, positionAfterLast(db, containerId), now)
  setSearchQuery(ctx, id, { filter: { kind: 'all', children: [{ kind: 'tag', op: 'has-any', tags: [tag] }] } })
}
