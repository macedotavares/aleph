// The graph a trail walks (TQ1, docs/plans/trail-queries.md, The graph it
// walks): every connection the index holds between two blocks, read as it
// stands when a question is asked, each edge with its reason both ways and
// its cost. Read whole per question; a derived table waits until measuring
// asks for one. A question's meaning hops (TQ2, `trail-meaning.ts`) join it
// after the read, kept apart from what you wrote.

import {
  ANCHOR_BLOCK_IDS,
  CONTAINER_KINDS,
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  TAGS_BLOCK_ID,
  TRAIL_CONFIG,
  inverseSectionName,
  plainInline,
  type BlockKind,
  type TrailHopKind,
} from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import { extractInlineLinkTargets, isPureMentionBlock } from './graph.js'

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
  /** Each block's edges but its tags', the cheapest first, then by target. */
  edges: Map<string, TrailEdge[]>
  /** A question's meaning hops (TQ2), each block's, the cheapest first; none as read. */
  meaning: Map<string, TrailEdge[]>
  /** Each block's places' parents, a pill row's standing for its target's. */
  parents: Map<string, string[]>
  /** Each block's tags, by name. */
  tagsOf: Map<string, string[]>
  /** Each tag's blocks, in id order. */
  members: Map<string, string[]>
  /** How many blocks each block connects to, its tags' aside: what makes it a hub. */
  degree: Map<string, number>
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

/** A hop through a shared tag: its cost, and the tag's size paid as a hub stop's (your answer, 2026-10-19). */
export function tagHopCost(size: number): number {
  return TRAIL_CONFIG.cost.tag + hubCost(size)
}

const live = 'NOT IN (SELECT block_id FROM trash)'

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

  const blocks = statement(db, `SELECT id, content, kind FROM blocks WHERE id ${live}`).all() as Array<{
    id: string
    content: string
    kind: BlockKind | null
  }>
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
  const childrenOf = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ?', { pluck: true })
  for (const id of childrenOf.all(TAGS_BLOCK_ID) as string[]) closed.add(id)
  // The calendar's years, months and days.
  let level = [DAYS_BLOCK_ID]
  for (let depth = 0; depth < 3; depth++) {
    level = level.flatMap((id) => childrenOf.all(id) as string[])
    for (const id of level) closed.add(id)
  }

  // Fields: the holder's field names the value; back, the field's inverse.
  const values = statement(
    db,
    `SELECT bp.block_id AS holder, bpv.ref_block_id AS value, bp.key AS key, d.content AS name,
            pd.inverse_name AS inverseName, pd.part_of AS partOf
       FROM block_property_values bpv
       JOIN block_properties bp ON bp.id = bpv.property_id
       LEFT JOIN property_definitions pd ON pd.id = bp.property_id
       LEFT JOIN blocks d ON d.id = bp.property_id
      WHERE bpv.ref_block_id IS NOT NULL AND bp.source != 'trashed'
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
      WHERE parent_id IS NOT NULL AND block_id ${live} AND parent_id ${live}
      ORDER BY block_id, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, (parent_id = '${LIBRARY_BLOCK_ID}') ASC, created_at ASC, rowid ASC`,
  ).all() as Array<{ block: string; parent: string }>
  const parents = new Map<string, string[]>()
  let current: string | null = null
  for (const p of places) {
    const first = p.block !== current
    current = p.block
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

  // Tags, read through their members when a search reaches them.
  const tagsOf = new Map<string, string[]>()
  const members = new Map<string, string[]>()
  const tagged = statement(db, `SELECT block_id AS block, tag FROM block_tags WHERE block_id ${live} ORDER BY tag, block_id`).all() as Array<{
    block: string
    tag: string
  }>
  for (const t of tagged) {
    push(tagsOf, t.block, t.tag)
    push(members, t.tag, t.block)
  }

  const degree = new Map<string, number>()
  for (const [id, set] of neighbours) degree.set(id, set.size)
  for (const list of edges.values()) list.sort((a, b) => a.cost - b.cost || compare(a.to, b.to) || compare(a.kind, b.kind))
  return { edges, meaning: new Map(), parents, tagsOf, members, degree, closed }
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
