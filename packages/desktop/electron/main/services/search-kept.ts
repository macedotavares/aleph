// Every search node's results, kept current as the writes come (EA8,
// docs/plans/ea8-search-kept-current.md, §2 to §4).
//
// A search node's results are kept by its query as it resolves for the node
// ("this node" named by where it sits): the blocks the query matches by
// their own rows, in its order, up to its limit and a margin past it, and
// whether more lie past them. What a block's ancestors decide is asked as a
// node reads them (`listableAmong`): whether it is in the outline, and
// whether it is a year, month or day, which a move above it changes and no
// change set names. So is the node itself and the blocks above it, which it
// never lists, so the copies of one query share what is kept.
//
// Each change set is re-tested against the queries it could change
// (`take`): the blocks it names, by one statement a query over those blocks
// alone. A query is reached by a node its changed blocks relate to, when it
// needs one (§4's keys), by a changed block it holds, which reaches every
// row that leaves, and otherwise always. A query whose clauses read past a
// block or the clock, and one whose fields or tags changed whole, runs
// whole at its next ask. `search-kept.test.ts` holds what is kept to a
// whole run after every write of a random walk.

import type { ChangeSet, FilterNode, SearchQuery } from '@aleph/shared'
import { holdsMeaningClause, isThisNode } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import {
  comesBefore,
  compileQuery,
  listableAmong,
  matchBlocks,
  namedNodes,
  retestBlocks,
  searchLimit,
  searchNodeAndAbove,
  thisNodesOf,
  type CompiledQuery,
  type SearchMatch,
} from './search.js'

/**
 * Rows kept past a query's limit: a node's read drops itself and the blocks
 * above it, and rows can leave a list with more past it before a whole run
 * fills it again.
 */
const MARGIN = 32

/** Queries kept at most; those asked least lately go first. */
const KEPT_QUERIES = 20_000

/** What a change set names that a kept query reads. */
export type SearchChanges = Pick<ChangeSet, 'blocks' | 'tags' | 'fields' | 'places' | 'lists' | 'globals' | 'all'>

interface Kept {
  key: string
  compiled: CompiledQuery
  limit: number
  /** In the query's order: every match ordered at or before the last one, up to the limit and the margin. */
  matches: SearchMatch[]
  /** More matches lie past the last one held. */
  full: boolean
  /** Run whole at the next ask. */
  stale: boolean
  /** The nodes a block must relate to for the query to take it; null when any block can. */
  anchors: ReadonlySet<string> | null
  /** Its clauses read a block's own rows and lists alone, so a re-test keeps it current. */
  retest: boolean
  readsFields: boolean
  readsTags: boolean
  asked: number
}

const IN = 'IN (SELECT value FROM json_each(?))'

/** The open workspace's kept search results. */
export class SearchKeeper {
  private readonly kept = new Map<string, Kept>()
  /** The queries that need a node, by it. */
  private readonly byAnchor = new Map<string, Set<Kept>>()
  /** The queries any block can enter, that a re-test keeps. */
  private readonly loose = new Set<Kept>()
  /** The queries holding a block, by it. */
  private readonly byMatch = new Map<string, Set<Kept>>()
  private clock = 0

  /** `margin`: rows kept past a query's limit (a test keeps few, so lists fill). */
  constructor(private readonly margin = MARGIN) {}

  /**
   * The node's results, as its query lists them, kept current; null for a
   * query to run whole: one by meaning, which the vectors rank, or a node
   * whose list the margin can no longer fill.
   */
  async ids(ctx: Ctx, nodeId: string, query: SearchQuery): Promise<string[] | null> {
    const filter = thisNodesOf(ctx, nodeId, query).filter
    if (filter === null || filter === undefined || holdsMeaningClause(filter)) return null
    const limit = searchLimit(query)
    const key = `${limit} ${JSON.stringify(filter)}`
    let kept = this.kept.get(key)
    if (kept === undefined || kept.stale) {
      const compiled = await compileQuery(ctx, structuredClone(filter))
      if (compiled === null) return []
      kept = this.keep(key, compiled, limit, matchBlocks(ctx, compiled, new Set(), limit + this.margin, { ownRows: true }))
    }
    kept.asked = ++this.clock
    // What is kept matches by its own rows: the node and the blocks above
    // it, and those where they sit takes out of a list, leave here.
    const above = searchNodeAndAbove(ctx, nodeId)
    const candidates = kept.matches.filter((m) => !above.has(m.id)).map((m) => m.id)
    const listable = listableAmong(ctx, candidates)
    const ids = candidates.filter((id) => listable.has(id))
    if (kept.full && ids.length < limit) return null
    return ids.slice(0, limit)
  }

  /** What a change set's writes changed, re-tested against every kept query they could change. */
  take(ctx: Ctx, changes: SearchChanges): void {
    if (this.kept.size === 0) return
    if (changes.all === true) return this.clear()
    const definitions = changes.globals.includes('definitions')
    const tagSettings = changes.globals.includes('tag-settings')
    const touched = new Set<string>([...changes.blocks, ...changes.tags, ...changes.fields, ...changes.places])
    for (const id of changes.lists) if (id !== null) touched.add(id)
    if (touched.size === 0 && !definitions && !tagSettings) return
    for (const kept of this.kept.values()) {
      if (kept.stale) continue
      if (!kept.retest || (definitions && kept.readsFields) || (tagSettings && kept.readsTags)) this.unkeep(kept, true)
    }
    if (touched.size === 0) return
    // A value naming a changed block reads its text: its holder may match, or stop.
    const ids = [...touched]
    const changed = JSON.stringify(changes.blocks)
    for (const holder of statement(
      ctx.db,
      `SELECT DISTINCT bp.block_id FROM block_property_values v CROSS JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id ${IN}`,
      { pluck: true },
    ).all(changed) as string[]) {
      if (!touched.has(holder)) ids.push(holder)
    }
    const reach = new Set<Kept>(this.loose)
    for (const id of ids) for (const kept of this.byMatch.get(id) ?? []) reach.add(kept)
    if (this.byAnchor.size > 0) {
      for (const node of relatedNodes(ctx, ids)) for (const kept of this.byAnchor.get(node) ?? []) reach.add(kept)
    }
    for (const kept of reach) if (!kept.stale) this.retest(ctx, kept, ids)
  }

  /** Nothing kept: the index was built again. */
  clear(): void {
    this.kept.clear()
    this.byAnchor.clear()
    this.loose.clear()
    this.byMatch.clear()
  }

  private keep(key: string, compiled: CompiledQuery, limit: number, matches: SearchMatch[]): Kept {
    const old = this.kept.get(key)
    if (old !== undefined) this.unkeep(old, false)
    const retest = retestable(compiled.filter)
    const kept: Kept = {
      key,
      compiled,
      limit,
      matches,
      full: matches.length >= limit + this.margin,
      stale: false,
      anchors: retest ? anchorsOf(compiled.filter) : null,
      retest,
      readsFields: reads(compiled.filter, 'property'),
      readsTags: reads(compiled.filter, 'tag'),
      asked: 0,
    }
    this.kept.set(key, kept)
    if (retest) {
      if (kept.anchors === null) this.loose.add(kept)
      else for (const node of kept.anchors) setOf(this.byAnchor, node).add(kept)
    }
    for (const m of matches) setOf(this.byMatch, m.id).add(kept)
    if (this.kept.size > KEPT_QUERIES) this.evict()
    return kept
  }

  /** Out of every index; left in the map as stale for its next ask, or gone. */
  private unkeep(kept: Kept, stale: boolean): void {
    if (kept.anchors !== null) for (const node of kept.anchors) dropFrom(this.byAnchor, node, kept)
    this.loose.delete(kept)
    for (const m of kept.matches) dropFrom(this.byMatch, m.id, kept)
    if (stale) {
      kept.stale = true
      kept.matches = []
    } else {
      this.kept.delete(kept.key)
    }
  }

  private evict(): void {
    const byAge = [...this.kept.values()].sort((a, b) => a.asked - b.asked)
    for (const kept of byAge.slice(0, Math.ceil(KEPT_QUERIES / 10))) this.unkeep(kept, false)
  }

  /**
   * The query over `ids` alone: a block that matches takes its place in the
   * query's order, and one that no longer does leaves. Past the last row of
   * a list with more beyond it, a match waits for the next whole run, since
   * rows not held may come first.
   */
  private retest(ctx: Ctx, kept: Kept, ids: readonly string[]): void {
    const now = new Map(retestBlocks(ctx, kept.compiled, ids).map((m) => [m.id, m]))
    const tested = new Set(ids)
    const last = kept.matches[kept.matches.length - 1]
    let left = false
    const matches: SearchMatch[] = []
    for (const m of kept.matches) {
      if (!tested.has(m.id)) matches.push(m)
      else if (!now.has(m.id)) left = true
    }
    for (const m of now.values()) {
      if (kept.full && last !== undefined && comesBefore(last, m)) continue
      matches.push(m)
    }
    matches.sort((a, b) => (comesBefore(a, b) ? -1 : comesBefore(b, a) ? 1 : 0))
    const cap = kept.limit + this.margin
    for (const m of kept.matches) dropFrom(this.byMatch, m.id, kept)
    kept.full = kept.full || matches.length > cap
    kept.matches = matches.slice(0, cap)
    for (const m of kept.matches) setOf(this.byMatch, m.id).add(kept)
    // Rows left a list with more past it, and the margin is thin: a whole run fills it again.
    if (kept.full && left && kept.matches.length < kept.limit + this.margin / 2) this.unkeep(kept, true)
  }
}

function setOf<K, V>(map: Map<K, Set<V>>, key: K): Set<V> {
  let set = map.get(key)
  if (set === undefined) map.set(key, (set = new Set()))
  return set
}

function dropFrom<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const set = map.get(key)
  if (set === undefined) return
  set.delete(value)
  if (set.size === 0) map.delete(key)
}

/**
 * Whether a re-test keeps the query current: its clauses read a block's own
 * rows and lists, and none reads past the block (its descendants, its
 * ancestors, another block's links, a chain of parts), the clock, or the
 * vectors.
 */
function retestable(node: FilterNode): boolean {
  switch (node.kind) {
    case 'all':
    case 'any':
      return node.children.every(retestable)
    case 'not':
      return retestable(node.child)
    case 'meaning':
      return false
    case 'relation':
      return node.relation === 'child-of' || node.relation === 'parent-of' || node.relation === 'links-to' || node.relation === 'references'
    case 'time':
      return node.op !== 'within' && node.date !== 'today'
    case 'property':
      return node.values.every((v) => v.dateConstant === undefined)
    default:
      return true
  }
}

/**
 * The nodes a block must relate to for the query to take it, or null when
 * any block can: a node a Field clause holds, or a relation names, at the
 * root or in every arm of an Any. A block relates to a node it sits under,
 * holds, links to, or holds as a value or mentions in one (`relatedNodes`).
 */
function anchorsOf(node: FilterNode): Set<string> | null {
  switch (node.kind) {
    case 'all': {
      for (const child of node.children) {
        const anchors = anchorsOf(child)
        if (anchors !== null) return anchors
      }
      return null
    }
    case 'any': {
      if (node.children.length === 0) return null
      const out = new Set<string>()
      for (const child of node.children) {
        const anchors = anchorsOf(child)
        if (anchors === null) return null
        for (const a of anchors) out.add(a)
      }
      return out
    }
    case 'property': {
      const nodes = namedNodes(node)
      return nodes === null || nodes.some(isThisNode) ? null : new Set(nodes)
    }
    case 'relation':
      return isThisNode(node.target) ? null : new Set([node.target])
    default:
      return null
  }
}

/** Whether a clause of `kind` sits anywhere in the tree. */
function reads(node: FilterNode, kind: 'property' | 'tag'): boolean {
  switch (node.kind) {
    case 'all':
    case 'any':
      return node.children.some((c) => reads(c, kind))
    case 'not':
      return reads(node.child, kind)
    default:
      return node.kind === kind
  }
}

/**
 * The nodes `ids` relate to, by which a query that needs a node is reached:
 * their parents and their rows, what their texts link to, the nodes their
 * values hold, and those a value block of theirs mentions.
 */
function relatedNodes(ctx: Ctx, ids: readonly string[]): Set<string> {
  const list = JSON.stringify(ids)
  const out = new Set<string>()
  for (const sql of [
    `SELECT parent_id FROM placements WHERE block_id ${IN} AND parent_id IS NOT NULL`,
    `SELECT block_id FROM placements WHERE parent_id ${IN}`,
    `SELECT target FROM block_links WHERE source_kind = 'block' AND kind = 'id' AND source_id ${IN}`,
    `SELECT v.ref_block_id FROM block_properties bp CROSS JOIN block_property_values v ON v.property_id = bp.id
      WHERE bp.block_id ${IN} AND v.ref_block_id IS NOT NULL`,
    `SELECT l.target FROM block_properties bp CROSS JOIN block_property_values v ON v.property_id = bp.id
      CROSS JOIN block_links l ON l.source_kind = 'block' AND l.kind = 'id' AND l.source_id = v.ref_block_id
      WHERE bp.block_id ${IN}`,
  ]) {
    for (const id of statement(ctx.db, sql, { pluck: true }).all(list) as string[]) out.add(id)
  }
  return out
}
