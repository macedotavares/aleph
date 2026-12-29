// A tag's Template reaching its blocks (P3,
// docs/plans/p3-tag-changes-without-a-row-per-block.md).
//
// Templates are real copies: a row added to a tag's Template becomes a row
// on every block carrying the tag or a tag below it (T7), so the file shows
// what the outline shows. The broadcast walked those blocks one at a time,
// a few queries each, each insert its own commit and its own full-text
// entry: 1.8 s for a Template row over 7,000 blocks, growing faster than
// they did. This does the same work in bulk: one read of the blocks'
// children per level of the Template, the new rows in two statements, and
// their index entries in one statement per index (./full-text.ts).

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { newBlockId } from '@aleph/shared'
import { FIELDS_KIND, OPTIONS_KIND, TEMPLATE_KIND, indexToKey } from '@aleph/org'
import { CODE_KIND, FORMULA_KIND, QUOTE_KIND, TRAIL_KIND, generateNKeysBetween } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { insertBlocksIndexedInBulk } from './full-text.js'
import { declinedBy } from './template-declines.js'
import { copyTrailQuestion } from './trail-question.js'
import { withoutShared } from './shared-guard.js'

/**
 * The kinds a Template row's copy keeps, as an SQL list: a code block's, a
 * quote block's, a search node's, a trail's and a formula's (FX2). The
 * broadcast and `deepCopySubtree` both copy by it.
 */
export const COPIED_KINDS = `'${CODE_KIND}', '${QUOTE_KIND}', 'search', '${TRAIL_KIND}', '${FORMULA_KIND}'`

/** A Template row, as copies are made of it, with the rows under it. */
interface SourceRow {
  id: string
  content: string
  position: string
  /**
   * The kind its copies keep: a code block's (C3), with its header, and a
   * search node's, with its query (FD2, docs/plans/fields.md, so "this
   * node" finds each copy's own), a trail's, with its question, a quote
   * block's, with its place and document (MD2), and a formula's (FX2), as
   * `deepCopySubtree` makes them (`COPIED_KINDS`). Null on any other row.
   */
  code: string | null
  header: string | null
  clipPlace: string | null
  clipDocument: string | null
  children: SourceRow[]
}

/**
 * The rows under `parentId` that seed, in order. A system container is
 * structure, never content: `Fields`, `Template` and `Options` are not
 * copied onto a tagged block, whatever parent is passed in. A row with no
 * text is an abandoned draft (a + clicked in the Template and nothing
 * typed), so it seeds nothing until it has some.
 */
function readSource(db: Database, parentId: string): SourceRow[] {
  const rows = statement(
    db,
    'SELECT b.id AS id, b.content AS content, p.position AS position, ' +
      `CASE WHEN b.kind IN (${COPIED_KINDS}) THEN b.kind END AS code, b.code_header AS header, ` +
      `CASE WHEN b.kind = '${QUOTE_KIND}' THEN b.clip_place END AS clipPlace, b.clip_document AS clipDocument ` +
      'FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'AND b.id NOT IN (SELECT id FROM property_definitions) ' +
      'AND (b.kind IS NULL OR b.kind NOT IN (?, ?, ?)) ' +
      // An untitled search node seeds: it is named by its query.
      "AND (b.content != '' OR b.kind = 'search') " +
      'ORDER BY p.position ASC',
  ).all(parentId, FIELDS_KIND, TEMPLATE_KIND, OPTIONS_KIND) as Array<Omit<SourceRow, 'children'>>
  return rows.map(r => ({ ...r, children: readSource(db, r.id) }))
}

/** A live child of a block the broadcast reaches. */
interface Child {
  id: string
  content: string
  position: string
  sourceId: string | null
}

/** The live children of every block in `parents`, in position order. */
function readChildren(db: Database, parents: string[]): Map<string, Child[]> {
  const out = new Map<string, Child[]>()
  if (parents.length === 0) return out
  const rows = statement(
    db,
    'SELECT p.parent_id AS parent, b.id AS id, b.content AS content, p.position AS position, ' +
      'b.template_source_id AS sourceId ' +
      'FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id IN (SELECT value FROM json_each(?)) ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY p.parent_id, p.position ASC, p.rowid ASC',
  ).all(JSON.stringify(parents)) as Array<Child & { parent: string }>
  for (const r of rows) {
    const list = out.get(r.parent)
    const child = { id: r.id, content: r.content, position: r.position, sourceId: r.sourceId }
    if (list) list.push(child)
    else out.set(r.parent, [child])
  }
  return out
}

/**
 * Keys for `n` new rows right after the child at `after` (or first, when
 * null) among `children`, before whatever follows it. Null when the keys
 * around them are not ones the fractional index reads, or not in order.
 */
function keysAfter(children: Child[], after: string | null, n: number): string[] | null {
  const next = after === null ? children[0]?.position ?? null : children.find(c => c.position > after)?.position ?? null
  try {
    return generateNKeysBetween(after, next, n)
  } catch {
    // why: keys the fractional index can't read; the caller renumbers the list.
    return null
  }
}

/** What a broadcast will write: the new copies, their places, and the rows to fix after. */
interface CopyPlan {
  readonly now: number
  readonly blocks: Array<[id: string, content: string, sourceId: string, kind: string | null, header: string | null, clipPlace: string | null, clipDocument: string | null]>
  readonly placements: Array<[id: string, blockId: string, parentId: string, position: string]>
  readonly backfill: Array<[id: string, content: string, kind: string | null]>
  readonly renumber: string[]
  /** Copies of search nodes, and the rows whose query they take. */
  readonly searches: Array<[copyId: string, sourceId: string]>
  readonly trails: Array<[copyId: string, sourceId: string]>
}

interface LevelEntry {
  readonly parent: string
  readonly rows: SourceRow[]
  readonly top: boolean
  readonly target: string
}

/** A new copy of `row` and everything under it, under `parentId`. */
function copyRow(plan: CopyPlan, row: SourceRow, parentId: string, position: string): void {
  const id = newBlockId(plan.now)
  plan.blocks.push([id, row.content, row.id, row.code, row.code === CODE_KIND ? row.header : null, row.clipPlace, row.clipDocument])
  if (row.code === 'search') plan.searches.push([id, row.id])
  if (row.code === TRAIL_KIND) plan.trails.push([id, row.id])
  plan.placements.push([randomUUID(), id, parentId, position])
  for (const child of row.children) copyRow(plan, child, id, child.position)
}

/** One block's rows against the copies it has: the missing ones are planned, in runs between the copies it has. */
function planEntry(
  plan: CopyPlan,
  entry: LevelEntry,
  kids: Child[],
  keptOut: ReadonlySet<string> | undefined,
  next: LevelEntry[],
): void {
  const { parent, rows, top, target } = entry
  const copyOf = new Map<string, Child>()
  for (const k of kids) if (k.sourceId !== null && !copyOf.has(k.sourceId)) copyOf.set(k.sourceId, k)
  let after: string | null = null
  let run: SourceRow[] = []
  let renumbered = false
  const place = (): void => {
    if (run.length === 0) return
    const keys = top && !renumbered ? keysAfter(kids, after, run.length) : null
    if (top && keys === null && !renumbered) {
      renumbered = true
      plan.renumber.push(parent)
    }
    run.forEach((row, i) => { copyRow(plan, row, parent, keys?.[i] ?? row.position) })
    run = []
  }
  for (const row of rows) {
    const existing = copyOf.get(row.id)
    if (existing === undefined) {
      if (keptOut?.has(row.id) !== true) run.push(row)
      continue
    }
    place()
    after = existing.position
    if (existing.content === '') plan.backfill.push([existing.id, row.content, row.code])
    if (row.children.length > 0) next.push({ parent: existing.id, rows: row.children, top: false, target })
  }
  place()
}

/** Every copy the targets lack, level by level down the Template rows. */
function planCopies(db: Database, source: SourceRow[], targets: string[], declined: ReturnType<typeof declinedBy>, now: number): CopyPlan {
  const plan: CopyPlan = { now, blocks: [], placements: [], backfill: [], renumber: [], searches: [], trails: [] }
  let level: LevelEntry[] = targets.map(t => ({ parent: t, rows: source, top: true, target: t }))
  while (level.length > 0) {
    const children = readChildren(
      db,
      level.map(l => l.parent),
    )
    const next: LevelEntry[] = []
    for (const entry of level) planEntry(plan, entry, children.get(entry.parent) ?? [], declined.get(entry.target), next)
    level = next
  }
  return plan
}

/** Inserts the planned copies, their places and the search and trail queries they take. */
function writeCopies(db: Database, plan: CopyPlan, tag: string, now: number): void {
  const { blocks, placements, searches, trails } = plan
  if (blocks.length === 0) return
  insertBlocksIndexedInBulk(db, () => {
    statement(
      db,
      'INSERT INTO blocks (id, content, type, template_tag, template_source_id, kind, code_header, clip_place, clip_document, created_at, updated_at) ' +
        "SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), NULL, ?, " +
        "json_extract(j.value, '$[2]'), json_extract(j.value, '$[3]'), json_extract(j.value, '$[4]'), json_extract(j.value, '$[5]'), json_extract(j.value, '$[6]'), ?, ? FROM json_each(?) j",
    ).run(tag, now, now, JSON.stringify(blocks))
    statement(
      db,
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) ' +
        "SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), json_extract(j.value, '$[2]'), " +
        "json_extract(j.value, '$[3]'), ? FROM json_each(?) j",
    ).run(now, JSON.stringify(placements))
  })
  if (searches.length > 0) {
    statement(
      db,
      'INSERT OR IGNORE INTO block_search_queries (block_id, query_json, updated_at) ' +
        "SELECT json_extract(j.value, '$[0]'), q.query_json, ? FROM json_each(?) j " +
        "JOIN block_search_queries q ON q.block_id = json_extract(j.value, '$[1]')",
    ).run(now, JSON.stringify(searches))
  }
  for (const [copyId, sourceId] of trails) copyTrailQuestion(db, sourceId, copyId, now)
}

/**
 * One copy of the Template row `from.sourceId`, a row directly under
 * `from.sourceParent` in the Template of `from.tag`, written with the ids and the place `at` gives it and none
 * of the rows under it: a row a calendar node drew, made on a gesture
 * (./drawn-template.ts). It is written as the broadcast writes a copy, its
 * kind, its query and its question with it. False where the row seeds
 * nothing (`readSource`).
 */
export function copyTemplateRow(
  db: Database,
  from: { tag: string; sourceParent: string; sourceId: string },
  at: { blockId: string; placementId: string; parentId: string; position: string },
  now: number,
): boolean {
  const row = readSource(db, from.sourceParent).find(r => r.id === from.sourceId)
  if (row === undefined) return false
  const plan: CopyPlan = {
    now,
    blocks: [[at.blockId, row.content, row.id, row.code, row.code === CODE_KIND ? row.header : null, row.clipPlace, row.clipDocument]],
    placements: [[at.placementId, at.blockId, at.parentId, at.position]],
    backfill: [],
    renumber: [],
    searches: row.code === 'search' ? [[at.blockId, row.id]] : [],
    trails: row.code === TRAIL_KIND ? [[at.blockId, row.id]] : [],
  }
  writeCopies(db, plan, from.tag, now)
  return true
}

/**
 * Make every block in `targets` carry a copy of the Template rows under
 * `sourceParent`, the copies marked with `tag`, the tag they came from.
 * Copies a block has are kept (matched by `template_source_id` under the
 * same parent), and only what is missing is added, at any depth. A copy an
 * earlier build left empty takes its row's text.
 *
 * A new row under a block goes right after the copy of the Template row
 * before it, or first when that has none: a row added at the end of the
 * Template lands after the copies already there, one added at the top lands
 * first. A new row under a copy takes its Template row's position. A block
 * whose keys the fractional index can't read takes the copies at their
 * Template positions and has its children put in order, copies first
 * (`promoteTemplateChildrenToTop`), as the broadcast always did.
 */
export function broadcastTemplate(
  db: Database,
  tag: string,
  sourceParent: string,
  targets: string[],
  now: number,
): void {
  const source = readSource(db, sourceParent)
  if (source.length === 0 || targets.length === 0) return
  // A block in the trash keeps its copies as they went: the trash holds
  // them, so they read as missing, and each broadcast (each load) made
  // them again (found by EA11's reload test, 2026-10-28).
  const trashed = new Set(
    statement(db, 'SELECT block_id FROM trash WHERE block_id IN (SELECT value FROM json_each(?))', { pluck: true }).all(
      JSON.stringify(targets),
    ) as string[],
  )
  // Nor does a shared node's row take any (rule 35, ./shared-guard.ts).
  targets = withoutShared(db, targets).filter(id => !trashed.has(id))
  // The rows each block keeps out, whose copies you took out of it
  // (docs/plans/template-rows-you-delete.md): neither they nor anything
  // under them is copied again.
  const declined = declinedBy(db, targets)

  const plan = planCopies(db, source, targets, declined, now)
  writeCopies(db, plan, tag, now)
  // Copies left empty by an earlier seeding pass (when the row was created
  // empty and named afterwards) take its text. Bounded to "the copy is
  // empty", so text the user wrote is never overwritten, and to a copy of
  // its row's kind, so code never lands in a plain row (C3).
  const fill = statement(db, "UPDATE blocks SET content = ?, updated_at = ? WHERE id = ? AND content = '' AND kind IS ?")
  for (const [id, content, kind] of plan.backfill) fill.run(content, now, id, kind)
  for (const parent of plan.renumber) promoteTemplateChildrenToTop(db, parent)
}

/**
 * Resequence every direct child of `targetBlockId` so that all blocks
 * carrying a `template_tag` come first (in their existing relative order),
 * followed by everything else (also in existing relative order). Positions
 * are reassigned with `indexToKey(0), indexToKey(1), …` so the resulting
 * keys stay valid for the fractional-indexing library the renderer uses.
 * Called after seeding a block's first copies, so they appear at the top
 * whatever the block held already.
 */
export function promoteTemplateChildrenToTop(db: Database, targetBlockId: string): void {
  const rows = statement(
    db,
    'SELECT p.id AS id, b.template_tag AS templateTag ' +
      'FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY p.position ASC',
  ).all(targetBlockId) as Array<{ id: string; templateTag: string | null }>
  const ordered = [...rows.filter(r => r.templateTag !== null), ...rows.filter(r => r.templateTag === null)]
  const update = statement(db, 'UPDATE placements SET position = ? WHERE id = ?')
  ordered.forEach((row, idx) => update.run(indexToKey(idx), row.id))
}
