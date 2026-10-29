// Graph view service: the node/edge projection of the workspace, plus the
// saved layout positions.
//
// Port of src-tauri/src/commands/graph.rs.

import {
  DAYS_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
} from '@aleph/org'
import type { GraphData, GraphEdge, GraphMembership, GraphNode, GraphPosition } from '@aleph/shared'
import { CODE_KIND, FIELDS_KIND, UNTITLED_SEARCH_LABEL, calendarLabel, codeTitle, dateBlockLabel, dateValueDayList, displayTagName, parseDateValue, plainInline } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { nowMs, type Ctx } from './context.js'
import { calendarDayDates } from './calendar-blocks.js'
import { DATE_COVERS_DAY_SQL, DATE_FIELD_SQL } from './date-values.js'
import { statement } from '../db/statements.js'

const NODE_LABEL_MAX_CHARS = 80

/**
 * The structural anchors, Home among them (O7). Note this deliberately excludes Favorites:
 * the graph's anchor filter predates that anchor and still omits it, so a
 * Favorites node would be drawn like any other block.
 */
export function isAnchor(id: string): boolean {
  return (
    id === ROOT_BLOCK_ID ||
    id === HOME_BLOCK_ID ||
    id === LIBRARY_BLOCK_ID ||
    id === DAYS_BLOCK_ID ||
    id === TAGS_BLOCK_ID ||
    id === PROPERTIES_BLOCK_ID
  )
}

/**
 * Truncate to `max` **characters** (Unicode code points), appending an
 * ellipsis when anything was dropped. Labels routinely carry non-ASCII text,
 * so this must not count UTF-16 units: `for…of` iterates code points, unlike
 * `String.prototype.slice`, which would cut a surrogate pair in half and let a
 * two-unit emoji consume two of the 80 slots.
 */
export function truncateChars(s: string, max: number): string {
  let out = ''
  let i = 0
  for (const ch of s) {
    if (i >= max) {
      out += '…'
      break
    }
    out += ch
    i += 1
  }
  return out
}

const NEEDLE = '[[id:'
const UUID_LEN = 36

/**
 * Extract every `[[id:UUID][...]]` target referenced inside a block's content.
 * Aleph's inline links are stored as raw text in `blocks.content` rather than
 * in a normalized links table, so the graph has to scan content directly to
 * find them. Same convention as the org parser uses.
 */
export function extractInlineLinkTargets(content: string): string[] {
  const out: string[] = []
  let from = 0
  for (;;) {
    const rel = content.indexOf(NEEDLE, from)
    if (rel === -1) return out
    const abs = rel + NEEDLE.length
    const slice = content.slice(abs, abs + UUID_LEN)
    // A short tail means the content ended mid-UUID; nothing to match.
    if (slice.length === UUID_LEN) {
      // Quick UUID-shape check: dashes at fixed positions. We don't
      // validate hex digits — bad UUIDs just won't match any block.
      if (slice[8] === '-' && slice[13] === '-' && slice[18] === '-' && slice[23] === '-') {
        out.push(slice)
      }
    }
    from = abs
  }
}

/**
 * True when `content` is exactly one inline `[[id:…]]` reference and
 * nothing else (whitespace around it is allowed). These "mention pill"
 * blocks have no identity of their own — they're a labelled pointer at
 * the link target — so the graph view treats them as the target rather
 * than rendering a duplicate node.
 *
 * Example: a block whose only content is `[[id:UUID][Marta]]` would
 * otherwise show up as a second "Marta" node connected to the canonical
 * Marta, which reads as "Marta connected to itself."
 */
export function isPureMentionBlock(content: string): boolean {
  const trimmed = content.trim()
  if (!trimmed.startsWith(NEEDLE) || trimmed.length < NEEDLE.length + UUID_LEN + 2) {
    return false
  }
  const afterUuidIdx = NEEDLE.length + UUID_LEN
  const afterUuid = trimmed.slice(afterUuidIdx)
  let linkEndIdx: number
  if (afterUuid.startsWith(']]')) {
    linkEndIdx = afterUuidIdx + 2
  } else if (afterUuid.startsWith('][')) {
    const labelPart = afterUuid.slice(2)
    const close = labelPart.indexOf(']]')
    if (close === -1) return false
    linkEndIdx = afterUuidIdx + 2 + close + 2
  } else {
    return false
  }
  return /^\s*$/.test(trimmed.slice(linkEndIdx))
}

/**
 * Replace every `[[id:UUID][LABEL]]` with just `LABEL` for human-readable
 * node labels and tooltips. Link-less variants (`[[id:UUID]]`) collapse to
 * empty string. Anything that doesn't parse cleanly is passed through
 * verbatim — labels are best-effort, never load-bearing.
 */
export function renderInlineLinks(content: string): string {
  let out = ''
  let rest = content
  for (;;) {
    const start = rest.indexOf(NEEDLE)
    if (start === -1) {
      out += rest
      return out
    }
    out += rest.slice(0, start)
    const after = rest.slice(start + NEEDLE.length)
    if (after.length < UUID_LEN) {
      out += NEEDLE
      rest = after
      continue
    }
    // PORT NOTE: the original sliced the 36 UUID bytes with a byte index and
    // would panic when a multibyte character straddled that offset (a
    // malformed link such as `[[id:` + 35 ASCII chars + `é`). Slicing by
    // string index here simply yields the split halves instead, so the
    // malformed-link path below handles it rather than crashing. Kept as a
    // divergence because the original behaviour is unreproducible.
    const afterUuid = after.slice(UUID_LEN)
    if (afterUuid.startsWith('][')) {
      const labelPart = afterUuid.slice(2)
      const end = labelPart.indexOf(']]')
      if (end !== -1) {
        out += labelPart.slice(0, end)
        rest = labelPart.slice(end + 2)
        continue
      }
    } else if (afterUuid.startsWith(']]')) {
      rest = afterUuid.slice(2)
      continue
    }
    // Malformed link — emit literally and step past the needle.
    out += NEEDLE
    rest = after
  }
}

/**
 * The pseudo-node id a tag gets in the graph. `graph_node_positions` rows for
 * tags key on exactly this string, so the prefix is a storage format, not a
 * display detail — changing it orphans every saved tag position.
 */
export function tagNodeId(tag: string): string {
  return `tag:${tag}`
}

/**
 * Node ids sort by code point, not by UTF-16 code unit. String comparison in
 * the original was over UTF-8 bytes, which is code-point order; JavaScript's
 * `<` reorders astral characters ahead of U+E000–U+FFFF. Tag pseudo-nodes
 * carry user-authored text, so the difference is reachable, and the order is
 * what makes the force simulation's first render reproducible.
 */
function compareByCodePoint(a: string, b: string): number {
  const ac = Array.from(a)
  const bc = Array.from(b)
  const n = Math.min(ac.length, bc.length)
  for (let i = 0; i < n; i += 1) {
    const x = ac[i]!.codePointAt(0)!
    const y = bc[i]!.codePointAt(0)!
    if (x !== y) return x < y ? -1 : 1
  }
  return ac.length === bc.length ? 0 : ac.length < bc.length ? -1 : 1
}

// Edge pairs are deduplicated in a Set, which needs a scalar key. NUL cannot
// occur in a block id, so it is a safe joiner.
const PAIR_SEP = '\u0000'

function pairKey(a: string, b: string): string {
  return `${a}${PAIR_SEP}${b}`
}

function splitPair(key: string): [string, string] {
  const at = key.indexOf(PAIR_SEP)
  return [key.slice(0, at), key.slice(at + 1)]
}

interface TrashRow {
  block_id: string
}
interface BlockTagRow {
  block_id: string
  tag: string
}
interface BlockContentRow {
  id: string
  content: string
  kind: string | null
}
interface RefEdgeRow {
  block_id: string
  ref_block_id: string
}
interface PlacementEdgeRow {
  parent_id: string
  block_id: string
}
interface PositionRow {
  node_id: string
  x: number
  y: number
}

/**
 * What decides the graph's nodes and edges, read once for the graph
 * (`getGraphData`). `getGraphMembership` applies the same rule to the
 * blocks it is asked about, so "Show in graph" is offered for exactly the
 * blocks the graph draws (`graph-data.test.ts` holds the two equal).
 */
interface GraphProjection {
  blockFirstTag: Map<string, string>
  tagSet: Set<string>
  supertagEdges: Array<[string, string]>
  blockContent: Map<string, string>
  searchBlockIds: Set<string>
  codeBlockIds: Set<string>
  linkEdges: Array<[string, string]>
  /** Tagged blocks, and every end of a kept link. */
  blockNodeIds: Set<string>
}

function projectGraph(ctx: Ctx): GraphProjection {
  const conn = ctx.db

  // Trash IDs once — referenced repeatedly below as a set membership
  // check, which is cheaper than NOT IN subqueries in SQLite.
  const trashed = new Set<string>()
  for (const row of conn.prepare('SELECT block_id FROM trash').all() as TrashRow[]) {
    trashed.add(row.block_id)
  }

  // Collect tagged block_ids and the tags they wear.
  const blockFirstTag = new Map<string, string>()
  const tagSet = new Set<string>()
  const supertagEdges: Array<[string, string]> = []
  {
    // ORDER BY is load-bearing: "first tag" is the block's earliest-created
    // tag, and that tag decides the node's colour.
    const rows = conn
      .prepare('SELECT block_id, tag FROM block_tags ORDER BY block_id ASC, created_at ASC')
      .all() as BlockTagRow[]
    for (const { block_id: blockId, tag } of rows) {
      if (isAnchor(blockId) || trashed.has(blockId)) {
        continue
      }
      if (!blockFirstTag.has(blockId)) {
        blockFirstTag.set(blockId, tag)
      }
      tagSet.add(tag)
      supertagEdges.push([blockId, tagNodeId(tag)])
    }
  }

  // Single-shot block-content fetch. Used for labels later. Reading every
  // block once, rather than per candidate edge, is what keeps this off the
  // N+1 path that once held the connection for minutes on a 1k-block
  // workspace.
  const blockContent = new Map<string, string>()
  const searchBlockIds = new Set<string>()
  // A tag's Fields container is configuration: its bindings are reference
  // placements of the property definitions, which drew the container and
  // every bound property as nodes. Edges that touch one are left out, so a
  // property shows only where something else links to it.
  const fieldsContainers = new Set<string>()
  // A code block's code holds no links (C3), and it goes by its first line.
  const codeBlockIds = new Set<string>()
  {
    const rows = conn.prepare('SELECT id, content, kind FROM blocks').all() as BlockContentRow[]
    for (const { id, content, kind } of rows) {
      blockContent.set(id, content)
      if (kind === 'search') searchBlockIds.add(id)
      if (kind === FIELDS_KIND) fieldsContainers.add(id)
      if (kind === CODE_KIND) codeBlockIds.add(id)
    }
  }

  // Mention-pill blocks: content is just `[[id:…]]` (with optional label).
  // These are not standalone concepts — they label a reference to another
  // block and otherwise have no content of their own. We hide them from
  // the graph (unless tagged) so they don't render as a duplicate of the
  // link target. See `isPureMentionBlock` for the precise rule.
  const pureMentionBlocks = new Set<string>()
  for (const [id, content] of blockContent) {
    if (!codeBlockIds.has(id) && isPureMentionBlock(content)) {
      pureMentionBlocks.add(id)
    }
  }
  const isHiddenPill = (id: string): boolean =>
    pureMentionBlocks.has(id) && !blockFirstTag.has(id)

  // First pass: collect all candidate link edges from three sources:
  //   1. Property-value references (block_property_values.ref_block_id)
  //   2. Inline `[[id:UUID]]` links in block content
  //   3. Reference clones (placements.is_reference = 1) — parent → block
  // All are flattened into one (source, target) list, deduplicated. Mentions
  // and clones are merged: the graph view doesn't distinguish them.
  const rawEdgeSet = new Set<string>()
  {
    const rows = conn
      .prepare(
        `SELECT bp.block_id, bpv.ref_block_id
             FROM block_property_values bpv
             JOIN block_properties bp ON bp.id = bpv.property_id
             WHERE bpv.ref_block_id IS NOT NULL`,
      )
      .all() as RefEdgeRow[]
    for (const { block_id: owner, ref_block_id: target } of rows) {
      rawEdgeSet.add(pairKey(owner, target))
    }
  }
  // Date values reach the days they fall in, matched by date
  // (docs/plans/datetime.md, DT1): a range, each day of it that exists.
  {
    const dayByDate = new Map<string, string>()
    for (const [id, iso] of calendarDayDates(conn)) dayByDate.set(iso, id)
    const rows = conn
      .prepare(
        `SELECT bp.block_id AS owner, bpv.value AS value
             FROM block_property_values bpv
             JOIN block_properties bp ON bp.id = bpv.property_id
             WHERE ${DATE_FIELD_SQL} AND bpv.value != ''`,
      )
      .all() as Array<{ owner: string; value: string }>
    for (const { owner, value } of rows) {
      const v = parseDateValue(value)
      if (v === null) continue
      for (const iso of dateValueDayList(v)) {
        const day = dayByDate.get(iso)
        if (day !== undefined) rawEdgeSet.add(pairKey(owner, day))
      }
    }
  }
  // Inline links live only in block content text. Scan once, build edges
  // wherever a `[[id:UUID]]` reference points at a block we know about.
  for (const [owner, content] of blockContent) {
    if (content.length === 0 || codeBlockIds.has(owner)) continue
    for (const target of extractInlineLinkTargets(content)) {
      if (blockContent.has(target)) {
        rawEdgeSet.add(pairKey(owner, target))
      }
    }
  }
  // Reference clones: a placement with is_reference=1 means the parent block
  // points at the child as a reference (drag-clone or @mention auto-promote).
  {
    const rows = conn
      .prepare(
        'SELECT parent_id, block_id FROM placements WHERE is_reference = 1 AND parent_id IS NOT NULL',
      )
      .all() as PlacementEdgeRow[]
    for (const { parent_id: parent, block_id: child } of rows) {
      rawEdgeSet.add(pairKey(parent, child))
    }
  }
  const linkEdges: Array<[string, string]> = []
  for (const key of rawEdgeSet) {
    const [owner, target] = splitPair(key)
    if (
      !isAnchor(owner) &&
      !isAnchor(target) &&
      owner !== target &&
      !trashed.has(owner) &&
      !trashed.has(target) &&
      // Both endpoints must reference real blocks we have content for.
      // (Targets of inline `[[id:…]]` to non-existent blocks are
      // already filtered above; this also drops clone edges to
      // already-deleted blocks not yet in trash.)
      blockContent.has(owner) &&
      blockContent.has(target) &&
      // Mention-pill blocks aren't real graph entities — drop any
      // edge that touches one. Also keeps them out of blockNodeIds
      // since the only way an untagged block enters that set is by
      // being an edge endpoint.
      !isHiddenPill(owner) &&
      !isHiddenPill(target) &&
      !fieldsContainers.has(owner) &&
      !fieldsContainers.has(target)
    ) {
      linkEdges.push([owner, target])
    }
  }

  // Final block node set: tagged blocks + every endpoint of a kept link edge.
  const blockNodeIds = new Set<string>(blockFirstTag.keys())
  for (const [a, b] of linkEdges) {
    blockNodeIds.add(a)
    blockNodeIds.add(b)
  }
  return { blockFirstTag, tagSet, supertagEdges, blockContent, searchBlockIds, codeBlockIds, linkEdges, blockNodeIds }
}

/**
 * Which of `ids` the graph draws, and as which node, by the rule
 * `projectGraph` applies to every block at once: a block is a node when it
 * carries a tag or ends a link the graph keeps, and a tag's own block stands
 * for its tag's node while some block carries the tag. Each block reads its
 * own tags and links, so the row the caret settles in costs what it links,
 * where every read projected the whole graph (the efficiency ledger's E16).
 */
export function getGraphMembership(ctx: Ctx, ids: readonly string[]): GraphMembership {
  const db = ctx.db
  let calendar: Calendar | null = null
  const days = (): Calendar => (calendar ??= readCalendar(db))
  const nodeOf: Record<string, string | null> = {}
  for (const id of new Set(ids)) nodeOf[id] = memberNode(db, id, days)
  return { nodeOf }
}

/** The days by date, as `projectGraph` matches a date value to its day, and each day's date. */
interface Calendar {
  dayByDate: Map<string, string>
  dateOf: Map<string, string>
}

function readCalendar(db: Database): Calendar {
  const dateOf = calendarDayDates(db)
  const dayByDate = new Map<string, string>()
  for (const [id, iso] of dateOf) dayByDate.set(iso, id)
  return { dayByDate, dateOf }
}

interface OwnText {
  content: string
  kind: string | null
}

const isTrashed = (db: Database, id: string): boolean =>
  statement(db, 'SELECT 1 FROM trash WHERE block_id = ?', { pluck: true }).get(id) !== undefined
const carriesTag = (db: Database, id: string): boolean =>
  statement(db, 'SELECT 1 FROM block_tags WHERE block_id = ? LIMIT 1', { pluck: true }).get(id) !== undefined
const ownText = (db: Database, id: string): OwnText | undefined =>
  statement(db, 'SELECT content, kind FROM blocks WHERE id = ?').get(id) as OwnText | undefined

/**
 * A mention pill with no tag of its own: it labels a link and stands for
 * nothing, so it ends no edge (`projectGraph`'s `isHiddenPill`).
 */
const isHiddenPill = (db: Database, id: string, text: OwnText): boolean =>
  text.kind !== CODE_KIND && isPureMentionBlock(text.content) && !carriesTag(db, id)

/** The node standing for `id` in the graph, or null for none. */
function memberNode(db: Database, id: string, days: () => Calendar): string | null {
  const text = ownText(db, id)
  if (text === undefined || isAnchor(id) || isTrashed(db, id)) return null
  if (carriesTag(db, id) || endsAKeptLink(db, id, text, days)) return id
  const tag = statement(
    db,
    'SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND p.block_id = ?',
    { pluck: true },
  ).get(TAGS_BLOCK_ID, id) as string | undefined
  return tag !== undefined && tagCarried(db, tag) ? tagNodeId(tag) : null
}

/** Whether `id` is a calendar day: under a month, under a year, under the calendar. */
const isDay = (db: Database, id: string): boolean =>
  statement(
    db,
    `SELECT 1 FROM placements d JOIN placements m ON m.block_id = d.parent_id JOIN placements y ON y.block_id = m.parent_id
      WHERE d.block_id = ? AND y.parent_id = ? LIMIT 1`,
    { pluck: true },
  ).get(id, DAYS_BLOCK_ID) !== undefined

/** Some block that is no anchor and not in the trash carries `tag` (`projectGraph`'s `tagSet`). */
function tagCarried(db: Database, tag: string): boolean {
  const carriers = statement(
    db,
    `SELECT bt.block_id FROM block_tags bt
      WHERE bt.tag = ? AND NOT EXISTS (SELECT 1 FROM trash t WHERE t.block_id = bt.block_id)
        AND bt.block_id NOT IN (?, ?, ?, ?, ?, ?)
      LIMIT 1`,
    { pluck: true },
  )
  return carriers.get(tag, ROOT_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID) !== undefined
}

/**
 * Whether `id` ends an edge `projectGraph` keeps: a reference placement, a
 * field's value that is a block, a text's link or a date value's day,
 * either way, to a block that is no anchor, not in the trash, no fields
 * container and no hidden pill. Its own links are read as the graph reads a
 * text's (`extractInlineLinkTargets`), and the texts that link to it from
 * the links table (EA5), each checked the same way. The cheapest edges are
 * asked first, and the first one kept answers.
 */
function endsAKeptLink(db: Database, id: string, text: OwnText, days: () => Calendar): boolean {
  if (text.kind === FIELDS_KIND || isHiddenPill(db, id, text)) return false
  const keeps = (other: string): boolean => {
    if (other === id || isAnchor(other) || isTrashed(db, other)) return false
    const its = ownText(db, other)
    return its !== undefined && its.kind !== FIELDS_KIND && !isHiddenPill(db, other, its)
  }
  const anyKept = (others: Iterable<string>): boolean => {
    for (const other of others) if (keeps(other)) return true
    return false
  }
  const ids = (sql: string): string[] => statement(db, sql, { pluck: true }).all(id) as string[]
  // Its reference placements, as the parent and as the block.
  if (anyKept(ids('SELECT block_id FROM placements WHERE parent_id = ? AND is_reference = 1'))) return true
  if (anyKept(ids('SELECT parent_id FROM placements WHERE block_id = ? AND is_reference = 1 AND parent_id IS NOT NULL'))) return true
  // A field's value that is a block, either way.
  if (anyKept(ids(
    `SELECT bpv.ref_block_id FROM block_properties bp JOIN block_property_values bpv ON bpv.property_id = bp.id
      WHERE bp.block_id = ? AND bpv.ref_block_id IS NOT NULL`,
  ))) return true
  if (anyKept(ids('SELECT bp.block_id FROM block_property_values bpv JOIN block_properties bp ON bp.id = bpv.property_id WHERE bpv.ref_block_id = ?'))) return true
  // Its text's links, a code block's text holding none, and the texts that link to it.
  if (text.kind !== CODE_KIND && anyKept(extractInlineLinkTargets(text.content))) return true
  const linking = statement(
    db,
    `SELECT b.id, b.content FROM block_links l JOIN blocks b ON b.id = l.source_id
      WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block' AND IFNULL(b.kind, '') != ?`,
  ).all(id, CODE_KIND) as Array<{ id: string; content: string }>
  for (const source of linking) if (extractInlineLinkTargets(source.content).includes(id) && keeps(source.id)) return true
  // Its date values reach their days, and a day the values it falls in, as
  // a day's page finds them, each read as the graph reads a date value.
  // The calendar is read for these alone.
  for (const value of ids(
    `SELECT bpv.value FROM block_property_values bpv JOIN block_properties bp ON bp.id = bpv.property_id
      WHERE ${DATE_FIELD_SQL} AND bpv.value != '' AND bp.block_id = ?`,
  )) {
    const v = parseDateValue(value)
    if (v === null) continue
    for (const iso of dateValueDayList(v)) {
      const day = days().dayByDate.get(iso)
      if (day !== undefined && keeps(day)) return true
    }
  }
  const iso = isDay(db, id) ? days().dateOf.get(id) : undefined
  if (iso === undefined || days().dayByDate.get(iso) !== id) return false
  const onDay = statement(
    db,
    `SELECT bp.block_id AS owner, bpv.value AS value FROM block_property_values bpv JOIN block_properties bp ON bp.id = bpv.property_id
      WHERE ${DATE_COVERS_DAY_SQL} AND bpv.value != ''`,
  ).all(iso, iso) as Array<{ owner: string; value: string }>
  for (const { owner, value } of onDay) {
    const v = parseDateValue(value)
    if (v !== null && dateValueDayList(v).includes(iso) && keeps(owner)) return true
  }
  return false
}

export function getGraphData(ctx: Ctx): GraphData {
  const conn = ctx.db
  const { blockFirstTag, tagSet, supertagEdges, blockContent, searchBlockIds, codeBlockIds, linkEdges, blockNodeIds } = projectGraph(ctx)

  // A day's name comes from its heading, as everywhere else ("Friday,
  // 25 September", docs/plans/datetree-names.md).
  const dayLabels = new Map<string, string>()
  for (const { id, heading } of conn
    .prepare(
      'SELECT d.block_id AS id, db.content AS heading ' +
        'FROM placements y ' +
        'JOIN placements m ON m.parent_id = y.block_id ' +
        'JOIN placements d ON d.parent_id = m.block_id JOIN blocks db ON db.id = d.block_id ' +
        'WHERE y.parent_id = ?',
    )
    .all(DAYS_BLOCK_ID) as Array<{ id: string; heading: string }>) {
    const label = calendarLabel('day', heading)
    if (label !== null) dayLabels.set(id, label)
  }

  const blockLabels = new Map<string, string>()
  for (const id of blockNodeIds) {
    const day = dayLabels.get(id)
    if (day !== undefined) {
      blockLabels.set(id, day)
      continue
    }
    const raw = blockContent.get(id) ?? ''
    // A Date value's own block (DT1) reads as the cell shows it.
    const date = codeBlockIds.has(id) ? null : dateBlockLabel(raw)
    if (date !== null) {
      blockLabels.set(id, date)
      continue
    }
    // Links as their labels, inline code as its text (C2); a code block by
    // its first line (C3).
    const rendered = codeBlockIds.has(id) ? codeTitle(raw) : plainInline(renderInlineLinks(raw))
    const trimmed = rendered.trim()
    const empty = searchBlockIds.has(id) ? UNTITLED_SEARCH_LABEL : '(empty)'
    const label = trimmed.length === 0 ? empty : truncateChars(trimmed, NODE_LABEL_MAX_CHARS)
    blockLabels.set(id, label)
  }

  // Trim the saved positions of nodes that are gone: a block no longer in
  // the index, or a tag that no block carries and no tag block names. The
  // table has no foreign key (V12), and positions outlive a load, so this is
  // where the orphans go. A live block that is merely off the graph keeps
  // its place for when it comes back; a trashed one is still in the index,
  // so an undo finds it where it was.
  conn
    .prepare(
      `DELETE FROM graph_node_positions
         WHERE node_id NOT IN (SELECT id FROM blocks)
           AND node_id NOT IN (SELECT 'tag:' || tag FROM block_tags)
           AND node_id NOT IN (SELECT 'tag:' || b.content FROM placements p
                                 JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ?)`,
    )
    .run(TAGS_BLOCK_ID)

  // Hydrate saved positions.
  const positions = new Map<string, [number, number]>()
  {
    const rows = conn
      .prepare('SELECT node_id, x, y FROM graph_node_positions')
      .all() as PositionRow[]
    for (const { node_id: id, x, y } of rows) {
      positions.set(id, [x, y])
    }
  }

  // Compute degree across all edges before building the node list.
  const degree = new Map<string, number>()
  const bump = (k: string): void => {
    degree.set(k, (degree.get(k) ?? 0) + 1)
  }
  for (const [a, b] of linkEdges) {
    bump(a)
    bump(b)
  }
  for (const [a, b] of supertagEdges) {
    bump(a)
    bump(b)
  }

  // Build nodes.
  const nodes: GraphNode[] = []
  for (const id of blockNodeIds) {
    const label = blockLabels.get(id) ?? '(missing)'
    const pos = positions.get(id)
    nodes.push({
      id,
      kind: 'block',
      label,
      tag: blockFirstTag.get(id) ?? null,
      ...(dayLabels.has(id) ? { day: true as const } : {}),
      degree: degree.get(id) ?? 0,
      x: pos ? pos[0] : null,
      y: pos ? pos[1] : null,
    })
  }
  for (const tag of tagSet) {
    const id = tagNodeId(tag)
    const pos = positions.get(id)
    nodes.push({
      id,
      kind: 'tag',
      label: `#${displayTagName(tag)}`,
      tag,
      degree: degree.get(id) ?? 0,
      x: pos ? pos[0] : null,
      y: pos ? pos[1] : null,
    })
  }

  // Stable ordering helps the simulation produce reproducible layouts on
  // first render — d3-force will iterate in insertion order.
  nodes.sort((a, b) => compareByCodePoint(a.id, b.id))

  const edges: GraphEdge[] = []
  for (const [source, target] of linkEdges) {
    edges.push({ source, target, kind: 'link' })
  }
  for (const [source, target] of supertagEdges) {
    edges.push({ source, target, kind: 'supertag' })
  }

  return { nodes, edges }
}

export function getGraphPositions(ctx: Ctx): GraphPosition[] {
  const rows = ctx.db
    .prepare('SELECT node_id, x, y FROM graph_node_positions')
    .all() as PositionRow[]
  return rows.map((row) => ({ nodeId: row.node_id, x: row.x, y: row.y }))
}

export function saveGraphPositions(ctx: Ctx, positions: GraphPosition[]): void {
  if (positions.length === 0) {
    return
  }
  const now = nowMs()
  const stmt = ctx.db.prepare(
    `INSERT INTO graph_node_positions (node_id, x, y, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(node_id) DO UPDATE SET
               x = excluded.x,
               y = excluded.y,
               updated_at = excluded.updated_at`,
  )
  // One transaction for the whole drag-release batch: a partially written
  // layout is worse than none, and this is also what keeps the per-row
  // INSERT cost off the fsync path. In whole pixels, as the folder's copy
  // keeps them (V2, `../workspace-files.ts`), so the index holds what a
  // rebuild from that copy holds.
  const write = ctx.db.transaction((items: GraphPosition[]) => {
    for (const p of items) {
      stmt.run(p.nodeId, Math.round(p.x), Math.round(p.y), now)
    }
  })
  write(positions)
}

export function clearGraphPositions(ctx: Ctx): void {
  ctx.db.prepare('DELETE FROM graph_node_positions').run()
}
