// A row an undo takes away is gone for good (TASKS.md, Outliner, your answer
// of 2026-11-13): the undo of a row you made, or of the rows a paste or a
// Duplicate made, leaves nothing in the Trash, and Redo makes it again with
// its id, its place, its text, tags, fields and rows. History keeps any
// version saved in between.
//
// The rows the made blocks own (`OWNED`: the blocks, their places, tags,
// fields and their values, views, queries, trails, widths and graph
// positions) are read, then deleted; the tables kept from them (links,
// counts, the graph, search words, the days' counts) follow by their
// triggers, as for any write. The main process holds what it took for the
// session, by block id, and a redo's restore (`bringBack`) inserts it again.
// A redo can't outlive the session, so nothing is left to clean up. A
// subtree something else holds (a place, a value or a mention outside it, a
// row in the trash, a tag's or a field's block) goes to the Trash as a
// Delete takes it, as before. A tag the undone step made new, which nothing
// holds yet, goes for good too, its colour with it (`freshTag`). A row of a
// tag's Template takes the copies it seeded with it, as a Delete of the row
// takes the copies nobody edited (`cascadeTrashTemplateCopies`): for good
// while every copy is as the copying made it, and to the trash with them
// otherwise, so no copy's mark names a row gone for good (`seededCopies`).

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, FIELDS_KIND, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID, TEMPLATE_KIND, type RestoredBlock } from '@aleph/shared'
import type { Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { restoreBlock, trashBlock } from './trash.js'
import { noteCopyBroughtBack } from './template-declines.js'
import { reconcileLibraryFilingOf, valueTargets } from './library-filing.js'

type Value = string | number | bigint | null | Buffer
type Row = Record<string, Value>

/** What an undo took away for good: each table's rows, in the order they go back. */
export interface TakenRows {
  root: string
  tables: Array<[table: string, rows: Row[]]>
}

/**
 * The tables a block's own rows live in, in the order they go back, and how
 * a subtree's rows are found in each (`@ids`: its blocks). Every table of
 * the index is here, in `KEPT_FROM`, or in `ELSEWHERE`
 * (`take-away.test.ts`), so a new one can't be left out unseen.
 */
export const OWNED: ReadonlyArray<readonly [table: string, where: string]> = [
  ['blocks', 'id IN (SELECT value FROM json_each(@ids))'],
  ['placements', 'block_id IN (SELECT value FROM json_each(@ids))'],
  ['block_tags', 'block_id IN (SELECT value FROM json_each(@ids))'],
  ['block_properties', 'block_id IN (SELECT value FROM json_each(@ids))'],
  [
    'block_property_values',
    'property_id IN (SELECT id FROM block_properties WHERE block_id IN (SELECT value FROM json_each(@ids)))',
  ],
  ['block_hidden_fields', 'block_id IN (SELECT value FROM json_each(@ids))'],
  ['block_template_declines', 'block_id IN (SELECT value FROM json_each(@ids)) OR source_id IN (SELECT value FROM json_each(@ids))'],
  ['block_views', 'block_id IN (SELECT value FROM json_each(@ids))'],
  ['block_search_queries', 'block_id IN (SELECT value FROM json_each(@ids))'],
  ['block_trails', 'block_id IN (SELECT value FROM json_each(@ids))'],
  ['asset_widths', 'block_id IN (SELECT value FROM json_each(@ids))'],
  ['graph_node_positions', 'node_id IN (SELECT value FROM json_each(@ids))'],
]

/** Tables their triggers or a settle keep from the owned ones: they follow the deletes and the inserts. */
export const KEPT_FROM = new Set([
  'block_links', 'block_places', 'count_changes', 'tag_carriers', 'day_rows', 'day_rows_pending',
  'graph_chunks', 'graph_dates', 'graph_days', 'graph_edges', 'graph_folded', 'graph_free', 'graph_layout',
  'graph_nodes', 'graph_pending', 'graph_tags', 'search_words', 'search_dictionary', 'notes_fts',
  'labels_behind', 'labels_behind_names', 'list_rows', 'org_unwritten', 'place_notes', 'place_pins', 'pin_changes',
])

/** Tables no made row owns a row of: a tag's or a field's own (refused), the trash (refused), the workspace's. */
export const ELSEWHERE = new Set([
  'property_definitions', 'tag_children', 'tag_clippings', 'tag_colors', 'tag_extends', 'tag_field_settings', 'tag_properties',
  'tag_tasks', 'trash', 'aleph_file_state', 'index_zone', 'org_file_state', 'org_files', 'org_files_ahead',
  'org_preamble', 'search_fts_paused', 'workspace_settings',
])

/**
 * How many rows the session holds for a redo. Past it the oldest steps' rows
 * go (their redo then finds nothing to bring back); the step being taken
 * stays whole whatever its size, so a redo finds every row its own undo took
 * (F12, docs/plans/ea15-the-budgets.md, part 3).
 */
const HELD_MAX = 500

const held = new WeakMap<Database, Map<string, TakenRows>>()

/** The step each held row was taken in, and the step being taken now. */
const steps = new WeakMap<Database, { now: number; of: Map<string, number> }>()

function stepsOf(db: Database): { now: number; of: Map<string, number> } {
  let step = steps.get(db)
  if (step === undefined) steps.set(db, (step = { now: 0, of: new Map() }))
  return step
}

/** A call that may take rows away begins: what it takes is one step's. */
export function beginTaking(db: Database): void {
  stepsOf(db).now += 1
}

/** The rows held and their steps, as a large write found them. */
const marks = new WeakMap<Database, { rows: Map<string, TakenRows>; of: Map<string, number> }>()

/**
 * A large write of your own begins (EA15b part 3, `write-line.ts`): the rows
 * held for a redo are noted as they stand. The write may take rows away, or
 * bring held ones back, and a rollback puts every one of them where it was
 * in the index, so `refusedTaking` puts what is held back as it was too.
 */
export function markTaking(db: Database): void {
  marks.set(db, { rows: new Map(heldOf(db)), of: new Map(stepsOf(db).of) })
}

/** The write committed: what it took and brought back stands. */
export function keptTaking(db: Database): void {
  marks.delete(db)
}

/**
 * The write was refused and rolled back: the rows it began holding are let
 * go, since the index holds them again, and the rows it brought back are
 * held again, since the index lost them again. A redo then finds what it
 * found before the write.
 */
export function refusedTaking(db: Database): void {
  const mark = marks.get(db)
  if (mark === undefined) return
  marks.delete(db)
  held.set(db, mark.rows)
  stepsOf(db).of = mark.of
}

function heldOf(db: Database): Map<string, TakenRows> {
  let map = held.get(db)
  if (map === undefined) held.set(db, (map = new Map()))
  return map
}

/** Whether the session holds rows an undo took from `blockId`. */
export function isHeld(db: Database, blockId: string): boolean {
  return held.get(db)?.has(blockId) ?? false
}

/**
 * `root` and every block placed under it, each once, with the blocks of
 * their values that stand nowhere: a value's own block, which its holder's
 * value alone names, goes and comes back with it (a load makes it with the
 * value, and the reload drops it so too).
 */
function subtree(db: Database, root: string): string[] {
  return statement(
    db,
    `WITH RECURSIVE sub(id) AS (
       SELECT ?
       UNION SELECT p.block_id FROM placements p JOIN sub ON p.parent_id = sub.id
       UNION SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id JOIN sub ON bp.block_id = sub.id
              WHERE v.ref_block_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM placements WHERE block_id = v.ref_block_id)
     ) SELECT id FROM sub`,
    { pluck: true },
  ).all(root) as string[]
}

/**
 * The copies of the subtree's Template rows outside it, each with the copies
 * under it, when every one is as the copying made it, so they go with their
 * source: in one place, no value naming it, none in the trash, and nothing
 * under it but copies of those rows. Null when one is not, and the subtree
 * then goes to the trash, as a Delete of the row takes the copies nobody
 * edited and leaves the others naming it there.
 */
function seededCopies(db: Database, own: readonly string[]): string[] | null {
  const json = JSON.stringify(own)
  const copies = statement(
    db,
    'SELECT id FROM blocks WHERE template_source_id IN (SELECT value FROM json_each(?)) AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY rowid',
    { pluck: true },
  ).all(json, json) as string[]
  if (copies.length === 0) return []
  const isCopy = new Set(copies)
  for (const copy of copies) if (subtree(db, copy).some((id) => !isCopy.has(id))) return null
  const edited = statement(
    db,
    `SELECT 1 FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?)) AND (
       b.id IN (SELECT block_id FROM trash)
       OR (SELECT COUNT(*) FROM placements WHERE block_id = b.id) > 1
       OR EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = b.id))`,
  ).get(JSON.stringify(copies))
  return edited === undefined ? copies : null
}

/**
 * Whether nothing outside the subtree holds a row of it: it can go for good.
 * `copies`, the subtree's Template copies among `ids`, each in its one place
 * under the node the copying put it in.
 */
function ownedWhole(db: Database, root: string, ids: readonly string[], copies: readonly string[] = []): boolean {
  const ids_ = JSON.stringify(ids)
  const [rootPlace] = statement(db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id NOT IN (?, ?)', { pluck: true })
    .all(root, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID) as Array<string | null>
  const one = (sql: string) => {
    const asked = statement(db, sql)
    const params: Record<string, string | null> = { ids: ids_ }
    if (asked.source.includes('@root')) params['root'] = rootPlace ?? null
    if (asked.source.includes('@copies')) params['copies'] = JSON.stringify(copies)
    return asked.get(params) !== undefined
  }
  const IN = 'IN (SELECT value FROM json_each(@ids))'
  return (
    statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(root) !== undefined &&
    // A row in the trash under it, a field's or a tag's block: as before.
    !one(`SELECT 1 FROM trash WHERE block_id ${IN}`) &&
    !one(`SELECT 1 FROM property_definitions WHERE id ${IN}`) &&
    !one(`SELECT 1 FROM placements WHERE block_id ${IN} AND parent_id IN ('${TAGS_BLOCK_ID}', '${PROPERTIES_BLOCK_ID}')`) &&
    // A place outside it, but the root's own, its Library filing, a pin and a copy's one place.
    !one(
      `SELECT 1 FROM placements p WHERE p.block_id ${IN} AND p.parent_id NOT ${IN}
         AND p.parent_id IS NOT @root AND p.parent_id NOT IN ('${LIBRARY_BLOCK_ID}', '${FAVORITES_BLOCK_ID}')
         AND p.block_id NOT IN (SELECT value FROM json_each(@copies))`,
    ) &&
    // Another node placed under it, which would be left with one place fewer.
    !one(`SELECT 1 FROM placements WHERE parent_id ${IN} AND block_id NOT ${IN}`) &&
    // A value or a mention outside it pointing at it.
    !one(
      `SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
        WHERE v.ref_block_id ${IN} AND bp.block_id NOT ${IN}`,
    ) &&
    !one(
      `SELECT 1 FROM block_links l WHERE l.target ${IN}
        AND NOT (l.source_kind = 'block' AND l.source_id ${IN})
        AND NOT (l.source_kind = 'value' AND l.source_id IN (
          SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id ${IN}))`,
    )
  )
}

/**
 * Whether `root` is a tag the undone step made new that nothing holds yet
 * (TASKS.md, Properties & tags, 2026-11-16): a block under Tags that no row
 * carries, the trash's included; that extends no tag and that no tag
 * extends; with no field bound to it or set for it, no setting of its own
 * (the tag its rows take, tasks, clippings), nothing naming it, and nothing
 * under it but its empty Fields and Template. Such a tag drives no other
 * row, so it can go for good, as a made row does.
 */
function freshTag(db: Database, root: string, ids: readonly string[]): boolean {
  const row = statement(db, `SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = ? WHERE b.id = ?`)
    .get(TAGS_BLOCK_ID, root) as { content: string } | undefined
  if (row === undefined) return false
  const name = row.content
  const any = (sql: string, ...args: unknown[]) => statement(db, sql).get(...args) !== undefined
  if (any('SELECT 1 FROM trash WHERE block_id = ?', root)) return false
  if (any('SELECT 1 FROM block_tags WHERE tag = ?', name)) return false
  if (any('SELECT 1 FROM tag_extends WHERE tag_id = ? OR parent_id = ?', root, root)) return false
  if (any('SELECT 1 FROM tag_properties WHERE tag = ?', name) || any('SELECT 1 FROM tag_field_settings WHERE tag = ?', name)) return false
  if (any('SELECT 1 FROM tag_children WHERE tag_id = ? OR child_id = ?', root, root)) return false
  if (any('SELECT 1 FROM tag_tasks WHERE tag_id = ?', root) || any('SELECT 1 FROM tag_clippings WHERE tag_id = ?', root)) return false
  if (any('SELECT 1 FROM block_property_values WHERE ref_block_id = ?', root)) return false
  if (any("SELECT 1 FROM block_links WHERE target = ? AND NOT (source_kind = 'block' AND source_id = ?)", root, root)) return false
  // Its containers alone under it, each empty.
  const under = ids.filter((id) => id !== root)
  if (under.length > 2) return false
  for (const id of under) {
    const kind = statement(db, 'SELECT kind FROM blocks WHERE id = ?', { pluck: true }).get(id) as string | null
    if (kind !== FIELDS_KIND && kind !== TEMPLATE_KIND) return false
    if (any('SELECT 1 FROM placements WHERE parent_id = ?', id)) return false
  }
  // No other place of it, nor of its containers.
  return !any(
    `SELECT 1 FROM placements WHERE block_id IN (SELECT value FROM json_each(?)) AND parent_id NOT IN (SELECT value FROM json_each(?)) AND parent_id IS NOT ?`,
    JSON.stringify(ids),
    JSON.stringify(ids),
    TAGS_BLOCK_ID,
  )
}

/**
 * The subtree's own rows, read in the order they were made (by rowid), the
 * order a redo inserts them in again. Unordered, a lookup by `@ids` reads
 * them in id order, which holds random bits: the redo then made a row after
 * its own child, and the same steps built another index at every run.
 */
function read(db: Database, root: string, ids: readonly string[]): TakenRows {
  const json = JSON.stringify(ids)
  return {
    root,
    tables: OWNED.map(([table, where]) => [table, statement(db, `SELECT * FROM "${table}" WHERE ${where} ORDER BY rowid`).all({ ids: json }) as Row[]]),
  }
}

/**
 * A row an undo takes away, with what it made under it: for good when
 * nothing outside it holds a row of it, its rows held for a redo; to the
 * trash otherwise, as before.
 */
export function takeAwayMade(ctx: Ctx, blockId: string): 'taken' | 'trashed' {
  const { db } = ctx
  const own = subtree(db, blockId)
  const tag = freshTag(db, blockId, own)
  // The copies its Template rows seeded go with it (backlog 01a1fb66-1a50).
  const copies = tag ? [] : seededCopies(db, own)
  if (!tag && (copies === null || !ownedWhole(db, blockId, [...own, ...copies], copies))) {
    trashBlock(ctx, blockId)
    return 'trashed'
  }
  const ids = [...own, ...(copies ?? [])]
  const taken = read(db, blockId, ids)
  // A tag's colour is its own row; it goes and comes back with it, after its block.
  if (tag) taken.tables.push(['tag_colors', statement(db, 'SELECT * FROM tag_colors WHERE tag_id = ?').all(blockId) as Row[]])
  // The nodes its fields held, filed while a field held them beside a row
  // (docs/plans/exact-clones.md, revised 2026-11-19).
  const named = valueTargets(db, ids)
  db.transaction(() => {
    if (tag) statement(db, 'DELETE FROM tag_colors WHERE tag_id = ?').run(blockId)
    for (const [table, where] of [...OWNED].reverse()) statement(db, `DELETE FROM "${table}" WHERE ${where}`).run({ ids: JSON.stringify(ids) })
    reconcileLibraryFilingOf(ctx, named.filter((id) => !ids.includes(id)))
  })()
  const map = heldOf(db)
  map.set(blockId, taken)
  const step = stepsOf(db)
  step.of.set(blockId, step.now)
  // Past the bound the oldest steps' rows go; the step being taken stays whole.
  while (map.size > HELD_MAX) {
    const oldest = map.keys().next().value!
    if (step.of.get(oldest) === step.now) break
    map.delete(oldest)
    step.of.delete(oldest)
  }
  ctx.requestOrgSync()
  return 'taken'
}

/** A row an undo took away, back: made again from what the session holds, or restored from the trash. */
export function bringBack(ctx: Ctx, blockId: string): RestoredBlock {
  const { db } = ctx
  const taken = held.get(db)?.get(blockId)
  if (taken === undefined) return restoreBlock(ctx, blockId)
  db.transaction(() => {
    for (const [table, rows] of taken.tables) {
      for (const row of rows) {
        const columns = Object.keys(row)
        statement(db, `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(row)
      }
    }
  })()
  held.get(db)!.delete(blockId)
  steps.get(db)?.of.delete(blockId)
  reconcileLibraryFilingOf(ctx, valueTargets(db, subtree(db, blockId)))
  // A copy of a Template row made again under its node: the node takes its
  // row again (docs/plans/template-rows-you-delete.md).
  noteCopyBroughtBack(ctx, blockId)
  ctx.requestOrgSync()
  return { joinedInto: null }
}
