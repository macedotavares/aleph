// What a row draws beside its text, read with its list (EA6,
// docs/plans/ea6-every-write-says-what-it-changed.md §3): the places an edit
// to it reaches, and whether it has fields and whether one holds a value.
// With the counts and the clone mark `finishRows` gives every row, a row
// that carries them reads nothing for its badges and its bullet as it
// mounts, where it asked for its counts, its places and its whole fields.
//
// `row-facts.test.ts` holds each fact to the per-block read it replaces
// (`getPlaceCount`, `getBlockProperties`) over the writer's cases and walk.

import type { RowFacts } from '@aleph/shared'
import type { Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { effectiveFieldIds } from './tag-lineage.js'
import { schemaList } from './views.js'

const IN = 'IN (SELECT value FROM json_each(?))'

/**
 * How many of a list's rows carry their facts, in the order it shows them
 * (EA6, Question 4): more than a window draws, for 1.7 ms of a read at
 * 100,000 blocks. A row past them reads its own as it mounts, as every row
 * did before EA6, so the Library's 27,891 rows there read no facts they
 * won't draw (167 ms for all of them). EA10's windows read the rows in
 * view, and take the cap out.
 */
export const ROW_FACTS_CAP = 500

/**
 * Each block's fields, as its bullet reads them from `getBlockProperties`:
 * `held` when a field of it holds a value, `shown` when a tag of it binds a
 * live field and none holds one, `none` else. Two statements and one per
 * tag the blocks carry (`effectiveFieldIds`, kept per index).
 */
export function batchFieldFacts(ctx: Ctx, blockIds: readonly string[]): Map<string, RowFacts['fields']> {
  const { db } = ctx
  const out = new Map<string, RowFacts['fields']>()
  if (blockIds.length === 0) return out
  const ids = JSON.stringify([...new Set(blockIds)])
  // A stored field holds a value: an ad-hoc one, or one whose definition lives.
  for (const id of statement(
    db,
    `SELECT DISTINCT bp.block_id FROM block_properties bp
      WHERE bp.block_id ${IN}
        AND (bp.property_id IS NULL OR bp.property_id NOT IN (SELECT block_id FROM trash))
        AND EXISTS (SELECT 1 FROM block_property_values v WHERE v.property_id = bp.id)`,
    { pluck: true },
  ).all(ids) as string[]) {
    out.set(id, 'held')
  }
  // A tag binds a field whose definition lives: the field shows, empty or not.
  const tags = statement(db, `SELECT block_id, tag FROM block_tags WHERE block_id ${IN}`, { raw: true }).all(ids) as Array<[string, string]>
  if (tags.length === 0) return out
  const fieldsOf = new Map<string, string[]>()
  for (const [, tag] of tags) if (!fieldsOf.has(tag)) fieldsOf.set(tag, effectiveFieldIds(db, tag))
  const bound = [...new Set([...fieldsOf.values()].flat())]
  if (bound.length === 0) return out
  const live = new Set(
    statement(db, `SELECT id FROM property_definitions WHERE id ${IN} AND id NOT IN (SELECT block_id FROM trash)`, { pluck: true }).all(
      JSON.stringify(bound),
    ) as string[],
  )
  for (const [blockId, tag] of tags) {
    if (out.has(blockId)) continue
    if (fieldsOf.get(tag)!.some(pid => live.has(pid))) out.set(blockId, 'shown')
  }
  return out
}

/**
 * Each block's own list, as `getChildren` lists it: its rows, and its rows
 * that are tasks and done. A trashed block's rows are its own (the Trash
 * opens them), and a view that hides done tasks hides them from both.
 */
export function batchChildFacts(ctx: Ctx, blockIds: readonly string[]): Map<string, Pick<RowFacts, 'children' | 'tasks'>> {
  const out = new Map<string, Pick<RowFacts, 'children' | 'tasks'>>()
  if (blockIds.length === 0) return out
  for (const [id, children, total, done] of statement(
    ctx.db,
    `SELECT p.parent_id, COUNT(*),
            SUM(CASE WHEN b.task_state IS NOT NULL THEN 1 ELSE 0 END),
            SUM(CASE WHEN b.task_state = 'done' THEN 1 ELSE 0 END)
       FROM placements p
       JOIN blocks b ON b.id = p.block_id
       LEFT JOIN block_views v ON v.block_id = p.parent_id AND NOT ${schemaList('v.block_id')}
      WHERE p.parent_id ${IN}
        AND (b.id NOT IN (SELECT block_id FROM trash) OR p.parent_id IN (SELECT block_id FROM trash))
        AND NOT (ifnull(v.hide_done, 0) = 1 AND b.task_state IS 'done')
      GROUP BY p.parent_id`,
    { raw: true },
  ).all(JSON.stringify([...new Set(blockIds)])) as Array<[string, number, number, number]>) {
    out.set(id, { children, tasks: { done, total } })
  }
  return out
}

/**
 * Give each row its facts, the first `ROW_FACTS_CAP` of `rows` in their
 * order. `unlisted` is each block's Library entry and pin, which
 * `finishRows` counted for its reference count; a row that doesn't carry
 * its value renderings (a References entry) has them counted here.
 */
export function attachRowFacts(
  ctx: Ctx,
  all: Array<{ block: { id: string }; placementCount: number; propValueRefCount?: number; facts?: RowFacts }>,
  unlisted: ReadonlyMap<string, number>,
): void {
  const rows = all.length > ROW_FACTS_CAP ? all.slice(0, ROW_FACTS_CAP) : all
  if (rows.length === 0) return
  const ids = rows.map(r => r.block.id)
  const fields = batchFieldFacts(ctx, ids)
  const lists = batchChildFacts(ctx, ids)
  const needValues = [...new Set(rows.filter(r => r.propValueRefCount === undefined).map(r => r.block.id))]
  const valueRefs = new Map<string, number>()
  if (needValues.length > 0) {
    for (const [id, n] of statement(
      ctx.db,
      `SELECT ref_block_id, COUNT(*) FROM block_property_values WHERE ref_block_id ${IN} GROUP BY ref_block_id`,
      { raw: true },
    ).all(JSON.stringify(needValues)) as Array<[string, number]>) {
      valueRefs.set(id, n)
    }
  }
  for (const row of rows) {
    const id = row.block.id
    const renderings = row.placementCount + (row.propValueRefCount ?? valueRefs.get(id) ?? 0)
    row.facts = {
      places: renderings - (unlisted.get(id) ?? 0),
      fields: fields.get(id) ?? 'none',
      ...(lists.get(id) ?? { children: 0, tasks: { done: 0, total: 0 } }),
    }
  }
}
