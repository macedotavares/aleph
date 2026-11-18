// The graph a trail walks (TQ1, docs/plans/trail-queries.md, The graph it
// walks): every connection the index holds between two blocks, read as it
// stands when a question is asked, each edge with its reason both ways and
// its cost. It reads what the outline holds (`liveBlocks`): the Trash names
// a trashed block alone, and its rows leave the outline with it. Read whole per question; a derived table waits until measuring
// asks for one. A question's meaning hops (TQ2, `trail-meaning.ts`) join it
// after the read, kept apart from what you wrote. What says only what kind
// of thing two blocks are joins nothing (your answers, 2026-10-20): a shared
// tag is no edge, nor a value of a field with fixed values, and a stop
// passes no path along a relation it has with more than `fanOutCap` blocks.

import {
  ANCHOR_BLOCK_IDS,
  CONTAINER_KINDS,
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  TAGS_BLOCK_ID,
  TRAIL_CONFIG,
  TRAIL_KIND,
  inverseSectionName,
  plainInline,
  type BlockKind,
  type TrailHopKind,
} from '@aleph/shared'
import { holderSettingSql } from './tag-field-settings.js'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import { extractInlineLinkTargets, isPureMentionBlock } from './graph.js'
import { liveBlocks } from './library-filing.js'

/** One way along a connection: to `to`, read as `reason`, at `cost`. */
export interface TrailEdge {
  to: string
  kind: TrailHopKind
  reason: string
  cost: number
  /** A meaning hop's cosine. */
  score?: number
}

export interface TrailGraph {
  /** Each block's edges, the cheapest first, then by target. */
  edges: Map<string, TrailEdge[]>
  /** A question's meaning hops (TQ2), each block's, the cheapest first; none as read. */
  meaning: Map<string, TrailEdge[]>
  /** Each block's places' parents, a pill row's standing for its target's. */
  parents: Map<string, string[]>
  /** How many blocks each block connects to: what makes it a hub. */
  degree: Map<string, number>
  /**
   * The relations a block has with more than `fanOutCap` blocks, as
   * `crowdedKey(block, reason)`: it passes no path along them.
   */
  crowded: Set<string>
  /**
   * Never a stop in the middle: Root and the anchors, a year, month or day,
   * a tag node, a Fields, Template or Options container.
   */
  closed: Set<string>
}

/** What a stop in the middle adds to a path: 1 + ln(1 + its degree), so a busy hub costs more. */
export function hubCost(degree: number): number {
  return 1 + Math.log(1 + degree)
}

/** The key of a block's relation in `crowded`. */
export function crowdedKey(block: string, reason: string): string {
  return `${block} ${reason}`
}

/** Mark the relations of `block`'s hops that reach more than `fanOutCap` blocks. */
export function markCrowded(crowded: Set<string>, block: string, hops: readonly TrailEdge[]): void {
  const count = new Map<string, number>()
  for (const e of hops) count.set(e.reason, (count.get(e.reason) ?? 0) + 1)
  for (const [reason, n] of count) if (n > TRAIL_CONFIG.fanOutCap) crowded.add(crowdedKey(block, reason))
}

/** Read the graph from the index as it stands. */
export function readTrailGraph(ctx: Ctx): TrailGraph {
  const { db } = ctx
  const edges = new Map<string, TrailEdge[]>()
  const neighbours = new Map<string, Set<string>>()
  const add = (from: string, to: string, kind: TrailHopKind, forward: string, back: string): void => {
    if (from === to) return
    const cost = TRAIL_CONFIG.cost[kind]
    push(edges, from, { to, kind, reason: forward, cost })
    push(edges, to, { to: from, kind, reason: back, cost })
    link(neighbours, from, to)
    link(neighbours, to, from)
  }

  const childrenOf = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ?', { pluck: true })
  // A kept trail and its rows (TQ3) are an answer kept, no way of their own:
  // read as links, each Keep would add a path through itself, and asking
  // again would find it. A node placed under a trail as a clone keeps its
  // place in the graph by the other.
  //
  // What the outline holds: reachable from Root through blocks out of the
  // Trash, with a live block's values. A block in the Trash takes its rows
  // out of the outline though the Trash names it alone, so a trashed
  // trail's rows read as rows of their own and fed paths back (your report,
  // 2026-10-20).
  const inOutline = liveBlocks(db)
  const keptTrails = new Set(
    (statement(db, `SELECT id FROM blocks WHERE kind = '${TRAIL_KIND}'`, { pluck: true }).all() as string[]).filter((id) => inOutline.has(id)),
  )
  const parentsOf = statement(db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL', { pluck: true })
  const kept = new Set(keptTrails)
  for (const trail of keptTrails) {
    for (const row of childrenOf.all(trail) as string[]) {
      if ((parentsOf.all(row) as string[]).filter((p) => inOutline.has(p)).every((p) => keptTrails.has(p))) kept.add(row)
    }
  }

  const blocks = (statement(db, 'SELECT id, content, kind FROM blocks').all() as Array<{
    id: string
    content: string
    kind: BlockKind | null
  }>).filter((b) => inOutline.has(b.id) && !kept.has(b.id))
  const alive = new Set(blocks.map((b) => b.id))

  // A row that is only a link stands for its target, as the graph draws it:
  // its places hold the target, and it is no stop of its own.
  const standsFor = new Map<string, string>()
  for (const b of blocks) {
    if (!isPureMentionBlock(b.content)) continue
    const target = extractInlineLinkTargets(b.content)[0]
    if (target !== undefined && alive.has(target)) standsFor.set(b.id, target)
  }

  const closed = new Set<string>(ANCHOR_BLOCK_IDS)
  for (const b of blocks) if (b.kind !== null && CONTAINER_KINDS.includes(b.kind)) closed.add(b.id)
  for (const id of childrenOf.all(TAGS_BLOCK_ID) as string[]) closed.add(id)
  // The calendar's years, months and days.
  let level = [DAYS_BLOCK_ID]
  for (let depth = 0; depth < 3; depth++) {
    level = level.flatMap((id) => childrenOf.all(id) as string[])
    for (const id of level) closed.add(id)
  }

  // Fields: the holder's field names the value; back, the field's inverse,
  // the one the holder's tag gives it or the field's own (docs/plans/inverse-by-tag.md).
  // A field with fixed values classifies its holders, as a tag does.
  const values = statement(
    db,
    `SELECT bp.block_id AS holder, bpv.ref_block_id AS value, bp.key AS key, d.content AS name,
            ${holderSettingSql('bp.block_id', 'pd', 'inverse_name')} AS inverseName, ${holderSettingSql('bp.block_id', 'pd', 'part_of')} AS partOf
       FROM block_property_values bpv
       JOIN block_properties bp ON bp.id = bpv.property_id
       LEFT JOIN property_definitions pd ON pd.id = bp.property_id
       LEFT JOIN blocks d ON d.id = bp.property_id
      WHERE bpv.ref_block_id IS NOT NULL AND bp.source != 'trashed' AND (pd.values_mode IS NULL OR pd.values_mode != 'fixed')
      ORDER BY bp.block_id, bp.key, bpv.position`,
  ).all() as Array<{ holder: string; value: string; key: string; name: string | null; inverseName: string | null; partOf: number | null }>
  for (const v of values) {
    const holder = standsFor.get(v.holder) ?? v.holder
    const value = standsFor.get(v.value) ?? v.value
    if (!alive.has(holder) || !alive.has(value)) continue
    const name = (v.name === null ? '' : plainInline(v.name).trim()) || v.key
    const inverse = inverseSectionName({ inverseName: v.inverseName || null, partOf: (v.partOf ?? 0) !== 0 })
    add(holder, value, 'field', name, inverse ?? `is the ${name} of`)
  }

  // Links in a row's text.
  for (const b of blocks) {
    if (standsFor.has(b.id)) continue
    for (const target of new Set(extractInlineLinkTargets(b.content))) {
      const to = standsFor.get(target) ?? target
      if (alive.has(to)) add(b.id, to, 'link', 'mentions', 'mentioned in')
    }
  }

  // Places: a block's first place, where you put it, is the row under its
  // parent; every other one a clone. The Library and Favorites come last,
  // as a path shown beside a node walks them.
  const places = statement(
    db,
    `SELECT block_id AS block, parent_id AS parent FROM placements
      WHERE parent_id IS NOT NULL
      ORDER BY block_id, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, (parent_id = '${LIBRARY_BLOCK_ID}') ASC, created_at ASC, rowid ASC`,
  ).all() as Array<{ block: string; parent: string }>
  const parents = new Map<string, string[]>()
  let current: string | null = null
  for (const p of places) {
    const first = p.block !== current
    current = p.block
    if (!alive.has(p.block) || !alive.has(p.parent)) continue
    const parent = standsFor.get(p.parent) ?? p.parent
    const target = standsFor.get(p.block)
    push(parents, target ?? p.block, parent)
    if (target !== undefined) {
      // A pill row: its parent holds the node it stands for.
      add(target, parent, 'clone', 'also under', 'also holds')
      continue
    }
    if (first) add(p.block, parent, 'parent', 'under', 'holds')
    else add(p.block, parent, 'clone', 'also under', 'also holds')
  }

  const degree = new Map<string, number>()
  for (const [id, set] of neighbours) degree.set(id, set.size)
  const crowded = new Set<string>()
  for (const [id, list] of edges) {
    list.sort((a, b) => a.cost - b.cost || compare(a.to, b.to) || compare(a.kind, b.kind))
    markCrowded(crowded, id, list)
  }
  return { edges, meaning: new Map(), parents, degree, crowded, closed }
}

/**
 * The blocks `id` holds one place down: its rows, a node placed under it
 * again, the node a pill row under it stands for. A path to one is the
 * single step "holds" or "also holds".
 */
export function heldBy(graph: TrailGraph, id: string): Set<string> {
  const held = new Set<string>()
  for (const e of graph.edges.get(id) ?? []) {
    if ((e.kind === 'parent' || e.kind === 'clone') && graph.parents.get(e.to)?.includes(id)) held.add(e.to)
  }
  return held
}

export function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key)
  if (list === undefined) map.set(key, [value])
  else list.push(value)
}

function link(map: Map<string, Set<string>>, from: string, to: string): void {
  const set = map.get(from)
  if (set === undefined) map.set(from, new Set([to]))
  else set.add(to)
}

/** Code-unit order: the same on every machine, whatever its locale. */
export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
