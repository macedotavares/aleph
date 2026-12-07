// Blocks service — tags, block CRUD, search, tag schemas, block properties,
// property definitions and the calendar.
//
// Port of src-tauri/src/commands/blocks.rs. The SQL is carried over verbatim;
// only the parameter-binding idiom changes (rusqlite `?1`/`params![]` becomes
// better-sqlite3 `?` with positional arguments). Ordering clauses are
// load-bearing — sibling order and the canonical-placement choice both depend
// on them — so none of them were touched.
//
// Every exported function takes `ctx` first (rule §1/§2: services hold the
// logic, the IPC layer is routing only).

import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { pluckGet, rawAll } from './sql-rows.js'
import { findTagBlock, findOrCreateTagBlock, copiesUnder, seedLineageTemplates, syncTagTemplate } from './tag-blocks.js'
// Re-exported for the files the save path holds, until step 7 (seam 12):
// document/devices.test.ts, document/merge-upkeep.ts, org-sync/load.ts,
// org-sync/load-files.ts, org-sync/reload.ts and the org-sync tests
// fields-are-schema, pipeline-perf, reload, reload-drawer-keys,
// statements-once, tag-authoring, tag-containers and tag-integrity.
export { ensureTagContainer, getTagContainer, syncTagTemplate } from './tag-blocks.js'
// Re-exported for the tests the save path holds, until step 7 (seam 13):
// document/devices.test.ts and the org-sync tests kept-index, org-writer,
// pipeline-perf, snapshot, statements-once, tag-containers and
// tag-integrity.
export { addTagProperty, removeTagProperty } from './tag-schema.js'
// Re-exported for the files the save path holds, until step 7 (seam 14).
export { createBlock, setBlockNote, setTaskState, updateBlock } from './block-edits.js'
import { removePropertyValue } from './block-properties.js'
// Re-exported for the tests the save path holds, until step 7 (seam 11):
// document/devices.test.ts, document/document.test.ts and the org-sync
// tests adhoc-properties, datetime, kept-index, pipeline-perf,
// properties-outline, property-values-roundtrip, reload, reserved-keys,
// snapshot, tag-integrity, task-repeat and trash-render.
export { addPropertyValue, getBlockProperties, hideBlockField, rebindPropertyValueRef, removePropertyValue } from './block-properties.js'
// Re-exported for the tests the save path holds, until the split's step 7
// (docs/plans/split-blocks.md, seam 9): document/devices.test.ts and the
// org-sync tests adhoc-properties, field-candidates, kept-index,
// options-from-search, properties-anchor, properties-outline,
// property-value-modes, snapshot, statements-once and tag-integrity.
export {
  createPropertyDefinition,
  deletePropertyDefinition,
  getOptionsContainer,
  getPropertyDefinition,
  getPropertyDefinitions,
  updatePropertyDefinition,
} from './property-definitions.js'
// Re-exported for the org-sync tests the save path holds, until step 7 (seam
// 10): adhoc-properties, field-candidates, fields-are-schema,
// properties-anchor and tag-integrity.
export { bindTypedFieldRow, searchFieldCandidates, unbindTypedFieldRow } from './typed-field-rows.js'
import { rewriteSavedQueries, filterNamesField } from './query-rewrite.js'
export { rewriteFilterField } from './query-rewrite.js'
import { runSteps } from './write-line.js'
import type {
  AddedTag,
  Block,
  CalendarPath,
  ContentKind,
  TagUsage,
  DeletedTag,
  TagBackItem,
  TaskBoxChange,
} from '@aleph/shared'
import {
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  flattenOrgLabel,
} from '@aleph/org'
import { newBlockId, yearBlockId, monthBlockId, dayBlockId, dayHeading, monthHeading, readDayHeading, readMonthHeading, readYearHeading, zonedInstant } from '@aleph/shared'
import { notCode } from './code-blocks.js'
import { readNames } from './names.js'
import { getBlockView } from './views.js'
import { applyFieldDefaults } from './field-defaults.js'
import { fillFromParent } from './field-from-parent.js'
import { AppError, nowMs, type Ctx, type WriteSteps } from './context.js'
import { joinTag } from './tag-join.js'
import { batchPlaceCounts } from './clone-rule.js'
import { batchTaggedCounts, batchUnlistedPlacements, countBlockMentions } from './placements.js'
import { calendarPosition, findCalendarChild } from './calendar-blocks.js'
import { reconcileLibraryFiling, reconcileLibraryFilingOf } from './library-filing.js'
import { settleTrashHeld } from './trash-held.js'
import { ensureTagColors } from './tag-colors.js'
import { blocksAtOrBelow, extendedBy, lineageOf, tagsAtOrBelow } from './tag-lineage.js'
import { restoreTemplateDeclines, undeclineForTag } from './template-declines.js'
import { beginTaking, takeAwayMade } from './take-away.js'
import {
  STEP_ROWS,
  makesTaskNow,
  reconcileBoxes,
  taskStateOf,
  undoTagTaskSteps,
} from './tag-tasks.js'
import { fieldCount, firstLiveFieldHolder } from './node-places.js'
import { readIndexZone } from '../org-file-state.js'
import { asRelabel } from '../db/relabel.js'

/**
 * Tag a block, seeding the tag's Template onto it. Its fields come with the
 * tag as the block is read (./tag-fields.ts). The receipt names what else
 * the call made, so its undo can take that away too.
 */
export function addTag(ctx: Ctx, blockId: string, tag: string, opts: { keepDeclines?: boolean; keepBox?: boolean } = {}): AddedTag {
  const { db } = ctx
  const now = nowMs()
  const wasTask = makesTaskNow(db, [blockId])
  const carried = statement(db, 'SELECT tag FROM block_tags WHERE block_id = ?', { pluck: true }).all(blockId) as string[]
  // Put on afresh, the tag gives the block every row of its Templates: the
  // rows the block kept out come back, and the undo puts the record back
  // (docs/plans/template-rows-you-delete.md). A copy's tags keep out what
  // its row kept out (`keepDeclines`, ./paste-rows.ts).
  const undeclined = carried.includes(tag) || opts.keepDeclines === true ? [] : undeclineForTag(ctx, blockId, tag, carried)
  statement(
    db,
    'INSERT OR REPLACE INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)',
  ).run(blockId, tag, now)
  // A tag that makes tasks gives the block its box (T9). A copy of a row
  // keeps the box its row had (`keepBox`, ./paste-rows.ts): one whose box
  // was taken off gets none (your answer of 2026-11-23,
  // docs/plans/every-paste-at-the-key.md), as a load of its heading builds it.
  if (opts.keepBox !== true || taskStateOf(db, blockId) !== null) reconcileBoxes(db, wasTask, now)
  // Ensure the tag block exists under the Tags anchor (lazy registry —
  // first time this tag is used, the block springs into existence).
  const hadTagBlock = findTagBlock(ctx, tag) !== null
  const tagBlockId = findOrCreateTagBlock(ctx, tag, now)
  // Seed the template (the tag's `Template` container) onto the target. Template
  // content gets prepended even when the user has their own notes
  // underneath. Template-sourced blocks are marked via
  // `blocks.template_tag` so the UI can render their bullets in a
  // distinct color and the renumber step can float them to the top.
  //
  // The templates come along the tag's lineage (T7), farthest ancestor
  // first, each copy marked with the tag whose Template it came from.
  const copiesBefore = undeclined.length > 0 ? copiesUnder(db, blockId) : null
  const seeded = seedLineageTemplates(ctx, blockId, tag, now)
  // The rows it kept out come back now, beside copies it has, and the
  // undo takes them away with the rest it seeded.
  if (copiesBefore !== null) {
    for (const { tag: t } of lineageOf(db, tag)) syncTagTemplate(ctx, t, now, [blockId])
    const made = [...copiesUnder(db, blockId)].filter(([id]) => !copiesBefore.has(id))
    const madeIds = new Set(made.map(([id]) => id))
    for (const [id, parent] of made) if (!madeIds.has(parent) && !seeded.includes(id)) seeded.push(id)
  }
  // Its fields filled from the row it stands under, where switched on
  // (docs/plans/field-from-parent.md), then the defaults where the block
  // still has no value (FD4); undo takes both away.
  const defaulted = [...fillFromParent(ctx, blockId, tag), ...applyFieldDefaults(ctx, blockId, tag)]
  // A tag files the block in the Library (./library-filing.ts).
  reconcileLibraryFiling(ctx, blockId)
  ctx.requestOrgSync()
  return { tagBlockCreated: hadTagBlock ? null : tagBlockId, seeded, defaulted, ...(undeclined.length > 0 ? { undeclined } : {}) }
}

export function removeTag(ctx: Ctx, blockId: string, tag: string): TaskBoxChange[] {
  const { db } = ctx
  const now = nowMs()
  const wasTask = makesTaskNow(db, [blockId])
  db.prepare('DELETE FROM block_tags WHERE block_id = ? AND tag = ?').run(blockId, tag)
  // Its fields go with it, as the block is read: an empty one is not shown,
  // and one holding a value reads "No tag gives this field any more" unless another
  // tag of the block binds it too.
  // The box it gave goes, unless another tag of the block makes it a task
  // (T9). Returned, so the undo gives it back as it was.
  const { boxes } = reconcileBoxes(db, wasTask, now)
  // Untagged, it stays filed only on the rule's other terms. With no place
  // outside the Library it stays there, as a link target or an orphan.
  reconcileLibraryFiling(ctx, blockId)
  ctx.requestOrgSync()
  return boxes
}

/**
 * `tag` off each of `blockIds` in one call (EA15b part 3,
 * docs/plans/ea15-the-budgets.md): the redo of a tag's delete, which the
 * window sent as a call a block. Each block as `removeTag` takes it off, and
 * the answer is `removeTag`'s for each, in the order given.
 */
export function removeTagFromBlocks(ctx: Ctx, tag: string, blockIds: readonly string[]): TaskBoxChange[][] {
  const out = ctx.db.transaction(() => runSteps(removeTagFromBlocksSteps(ctx, tag, blockIds).steps))()
  ctx.requestOrgSync()
  return out
}

/** `removeTagFromBlocks` as steps, a block a step (`write-line.ts`). */
export function removeTagFromBlocksSteps(ctx: Ctx, tag: string, blockIds: readonly string[]): WriteSteps<TaskBoxChange[][]> {
  function* steps(): Generator<number, TaskBoxChange[][], void> {
    const out: TaskBoxChange[][] = []
    for (const blockId of blockIds) {
      out.push(removeTag(ctx, blockId, tag))
      yield out.length
    }
    return out
  }
  return { kind: 'untag', total: blockIds.length, steps: steps() }
}

/**
 * `tag` back on each of `items` in one call (EA15b part 3): the undo of a
 * tag's delete, which the window sent as several calls a block, 5,112 of
 * them for a tag on as many rows.
 */
export function putTagBackOnBlocks(ctx: Ctx, tag: string, items: readonly TagBackItem[]): void {
  ctx.db.transaction(() => runSteps(putTagBackSteps(ctx, tag, items).steps))()
  ctx.requestOrgSync()
}

/**
 * `putTagBackOnBlocks` as steps, a block a step (`write-line.ts`). Each
 * block as the undo of one `removeTag` puts the tag back (the window's
 * `history-store.ts`): only the tag comes back. Taking it off kept the
 * Template's rows, its fields' values and the rows the block kept out, so
 * what `addTag` seeds, defaults and gives back again goes; and the box the
 * tag took comes back as it was, where re-tagging gives an unticked one
 * (T9). A block that can't take the tag, gone for good since, is skipped
 * alone, as the window's replay skipped its command.
 */
export function putTagBackSteps(ctx: Ctx, tag: string, items: readonly TagBackItem[]): WriteSteps<void> {
  const { db } = ctx
  // The rows it takes away are one step's, for a redo to find (`take-away.ts`).
  beginTaking(db)
  /** One part of a block's undo, undone alone when it throws. */
  const alone = (run: () => void): boolean => {
    try {
      db.transaction(run)()
      return true
    } catch {
      return false // why: a part that throws is rolled back alone, and the rest of the undo goes on (above).
    }
  }
  function* steps(): Generator<number, void, void> {
    let done = 0
    for (const { blockId, boxes } of items) {
      alone(() => {
        const added = addTag(ctx, blockId, tag)
        // A row gone already doesn't keep the rest.
        for (const id of added.seeded) alone(() => void takeAwayMade(ctx, id))
        if ((added.undeclined?.length ?? 0) > 0) restoreTemplateDeclines(ctx, blockId, added.undeclined!)
        for (const id of added.defaulted ?? []) alone(() => removePropertyValue(ctx, id))
        if (boxes !== undefined && boxes.length > 0) {
          runSteps(undoTagTaskSteps(ctx, null, { before: null, after: null, boxes, fields: [] }).steps)
        }
      })
      yield ++done
    }
  }
  return { kind: 'tag', total: items.length, steps: steps() }
}

/**
 * Rename `oldName` to `newName` everywhere a tag string appears: on
 * `block_tags`, on `tag_properties` (preserving the schema binding), and
 * inside any `block_search_queries.query_json` that references the tag in a
 * `kind: "tag"` filter node. The carriers keep their edit time (EA13,
 * question 9). Rejects
 * empty names, no-ops on identical names, and refuses to rename onto an
 * existing tag (caller can manually re-tag if a merge is desired).
 */
export function renameTag(ctx: Ctx, oldName: string, newName: string): void {
  if (newName.trim() === '') {
    throw AppError.invalidInput('tag name cannot be empty')
  }
  if (oldName === newName) {
    return
  }

  const { db } = ctx
  const now = nowMs()

  // Collision guard: refuse if anything already uses newName.
  const collision =
    pluckGet<number>(
      db,
      'SELECT EXISTS(SELECT 1 FROM block_tags WHERE tag = ?) ' +
        '+ EXISTS(SELECT 1 FROM tag_properties WHERE tag = ?)',
      newName,
      newName,
    ) ?? 0
  if (collision > 0) {
    throw AppError.invalidInput(`tag '${newName}' already exists`)
  }

  // Block-tag membership: the carriers show the new name, which the
  // document keeps by the tag's id (EA13).
  asRelabel(db, () => db.prepare('UPDATE block_tags SET tag = ? WHERE tag = ?').run(newName, oldName))

  // The tag block itself, when it still carries the old name. Renaming the
  // row in the Tags outline has already saved the new one by the time this
  // runs; undo arrives with the block still named `newName`'s inverse. A
  // trashed tag of that name keeps it: a rename that joined it (its rows
  // given to this tag, then this tag named as it was) is undone this name
  // first, and the tag that comes back from the trash comes back as itself.
  const tagBlocks = db
    .prepare(
      'UPDATE blocks SET content = ?, updated_at = ? WHERE content = ? AND id IN ' +
        '(SELECT block_id FROM placements WHERE parent_id = ?) AND id NOT IN (SELECT block_id FROM trash)',
    )
    .run(newName, now, oldName, TAGS_BLOCK_ID).changes
  // A blank Tags row named this way is a tag that just came to exist
  // (docs/plans/tag-colours.md); a tag with a colour keeps it.
  if (tagBlocks > 0) ensureTagColors(db)

  // Template copies are marked with the tag's name; left alone, the next
  // template sync would not recognise them and seed a second set. And the
  // schema binding. The document keeps both by the tag's id.
  asRelabel(db, () => {
    db.prepare('UPDATE blocks SET template_tag = ? WHERE template_tag = ?').run(newName, oldName)
    db.prepare('UPDATE tag_properties SET tag = ? WHERE tag = ?').run(newName, oldName)
  })
  // A field's settings for the tag (docs/plans/inverse-by-tag.md) follow
  // it: the document keeps them by name, as the field's drawer writes them,
  // so this is a change of the field's between devices.
  db.prepare('UPDATE OR REPLACE tag_field_settings SET tag = ? WHERE tag = ?').run(newName, oldName)

  // Search-node queries: rewrite tag-kind filter nodes naming the old tag.
  rewriteSavedQueries(db, 'tag', 'tags', oldName, newName, now)

  // A tag's name is one tag, as two devices' tags of one name join and a tag
  // back from the trash joins one of its name: a rename that leaves two live
  // tag blocks of `newName` joins them into the first under Tags, the one the
  // index reads the name as. A join on rename once left two (2026-11-18: the
  // window's steps ran out of order, and the rename renamed a tag the
  // replace had just made); whatever the steps, a name stays one tag.
  const ofName = db
    .prepare(
      'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.content = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid',
    )
    .pluck()
    .all(TAGS_BLOCK_ID, newName) as string[]
  const [first, ...others] = ofName
  if (first !== undefined) for (const other of others) joinTag(ctx, now, first, other, newName)

  // Its carriers keep their edit time: the rename edited the tag alone, and
  // the document keeps a block's tags by the tag's id, so a rename is one
  // change between devices (EA13, question 9). The writer's triggers name
  // each carrier's file from `block_tags`.
  ctx.requestOrgSync()
}

/**
 * What deleting `tag` would cost, for the confirmation that precedes it.
 *
 * Two numbers, because they are affected differently. The blocks lose the
 * tag. The search nodes keep a filter naming a tag nothing carries, and go on
 * returning nothing until someone edits them — see `deleteTag` for why they
 * are not rewritten.
 */
export function getTagUsage(ctx: Ctx, tag: string): TagUsage {
  const { db } = ctx
  const blockCount =
    pluckGet<number>(
      db,
      'SELECT COUNT(*) FROM block_tags WHERE tag = ? ' +
        'AND block_id NOT IN (SELECT block_id FROM trash)',
      tag,
    ) ?? 0

  let searchNodeCount = 0
  const queries = rawAll(
    db,
    'SELECT query_json FROM block_search_queries ' +
      'WHERE block_id NOT IN (SELECT block_id FROM trash)',
  ) as Array<[string]>
  for (const [raw] of queries) {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      // why: a query we cannot parse is a query we cannot claim names this tag.
      continue
    }
    if (filterNamesField(parsed, 'tag', 'tags', tag)) {
      searchNodeCount += 1
    }
  }

  const tagBlockId = findTagBlock(ctx, tag)
  const extendedByCount = tagBlockId === null ? 0 : extendedBy(db, tagBlockId).length

  return { blockCount, searchNodeCount, extendedByCount }
}

/**
 * Delete a tag: strip it from every block, drop its schema, trash its block.
 *
 * Decision #9 of the tag & property program. The gesture exists because the
 * Tags anchor is an ordinary outline now — typing a row creates a tag, so
 * deleting one has to delete a tag. Until this, it did not: the tag block
 * was trashed and `block_tags` kept every carrier, so the loader's pass 4
 * (`syncTagTemplate` over `SELECT DISTINCT tag FROM block_tags`) called
 * `findOrCreateTagBlock` and the row came back on the next sync. A user
 * could delete a tag, watch it go, and find it again later.
 *
 * Property values survive. A property the user typed into is theirs, and it
 * reads "No tag gives this field any more" (`'trashed'`), as after `removeTagProperty`.
 * A field with no value has no row (./tag-fields.ts), so nothing goes per
 * block.
 *
 * Saved queries are NOT rewritten. A rename has somewhere to point; a delete
 * does not. Stripping the filter node would silently widen a two-clause
 * query into a one-clause one, which nobody notices until the results are
 * wrong. `getTagUsage` counts them so the confirmation can say so.
 *
 * The property DEFINITIONS the schema bound are untouched — they live under
 * the Properties anchor and may be bound to other tags.
 *
 * Returns what it removed, read before the delete, so the caller can record
 * the inverse. Afterwards there is nothing left to ask.
 */
export function deleteTag(ctx: Ctx, tag: string): DeletedTag {
  const out = ctx.db.transaction(() => runSteps(deleteTagSteps(ctx, tag).steps))()
  ctx.requestOrgSync()
  return out
}

/** How many blocks carry `tag`: the size of its delete, which runs in slices from `LONG_ROWS` on. */
export function tagCarrierCount(ctx: Ctx, tag: string): number {
  return statement(ctx.db, 'SELECT COUNT(*) FROM block_tags WHERE tag = ?', { pluck: true }).get(tag) as number
}

/**
 * `deleteTag` as steps (EA15b part 3, `write-line.ts`), `STEP_ROWS` blocks a
 * step, in the order the delete always took: what it removes read, each
 * block's makes-task answer read, the bindings gone, the tag off its
 * carriers with their filing, the tag block to the trash, the boxes, the
 * carriers' times. Its progress counts carriers: 60% of them across the
 * tags, 30% across the boxes, 10% across the times.
 */
export function deleteTagSteps(ctx: Ctx, tag: string, rows: number = STEP_ROWS): WriteSteps<DeletedTag> {
  const { db } = ctx
  const total = tagCarrierCount(ctx, tag)
  // `rows` past every carrier is the delete as it ran before it had steps:
  // each pass whole, after the one before it. The tests hold the steps to it.
  const size = Math.max(1, rows)
  function* steps(): Generator<number, DeletedTag, void> {
    const now = nowMs()

    const carriers = db
      .prepare('SELECT block_id FROM block_tags WHERE tag = ?')
      .pluck()
      .all(tag) as string[]
    const bindings = db
      .prepare('SELECT property_id FROM tag_properties WHERE tag = ? ORDER BY position ASC')
      .pluck()
      .all(tag) as string[]
    const tagBlockId =
      pluckGet<string>(
        db,
        'SELECT b.id FROM blocks b ' +
          'JOIN placements p ON p.block_id = b.id ' +
          'WHERE p.parent_id = ? AND b.content = ? ' +
          'AND b.id NOT IN (SELECT block_id FROM trash)',
        TAGS_BLOCK_ID,
        tag,
      ) ?? null
    const part = (share: number, done: number, of: number): number => Math.round(carriers.length * share * (of === 0 ? 1 : done / of))
    // Read before the tag goes: its carriers, and the blocks of every tag that
    // extends it (T7), whose boxes may come from it. The links stay in
    // `tag_extends` while the tag is trashed, so an undo brings them back; the
    // writer leaves a trashed parent out of the file.
    const below = [...new Set(blocksAtOrBelow(db, tag))]
    const wasTask = new Map<string, boolean>()
    for (let i = 0; i < below.length; i += size) {
      for (const [id, was] of makesTaskNow(db, below.slice(i, i + size))) wasTask.set(id, was)
      yield 0
    }

    db.prepare('DELETE FROM tag_properties WHERE tag = ?').run(tag)
    // The ids as one parameter: a tag can be on more rows than a statement
    // takes parameters (E18, docs/efficiency-audit.md).
    const untag = statement(db, 'DELETE FROM block_tags WHERE tag = ? AND block_id IN (SELECT value FROM json_each(?))')
    for (let i = 0; i < carriers.length; i += size) {
      const chunk = carriers.slice(i, i + size)
      untag.run(tag, JSON.stringify(chunk))
      // Every former carrier is filed on the rule's other terms now.
      reconcileLibraryFilingOf(ctx, chunk)
      yield part(0.6, i + chunk.length, carriers.length)
    }

    // The tag block to the trash, and with it what hangs only under it, its
    // `Fields` and `Template` (`settleTrashHeld`, EA4). A field its `Fields`
    // binds lives under Properties and stays: until 2026-10-22 the delete
    // walked every placement under the tag, a binding's among them, and took
    // the fields it bound into the trash.
    if (tagBlockId !== null) {
      db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(tagBlockId, now)
      settleTrashHeld(db)
    }
    yield part(0.6, 1, 1)

    // The boxes the tag gave go, unless another tag makes the block a task (T9).
    const tasks: DeletedTag['tasks'] = { before: null, after: null, boxes: [], fields: [] }
    const was = [...wasTask]
    for (let i = 0; i < was.length; i += size) {
      const chunk = was.slice(i, i + size)
      const changed = reconcileBoxes(db, new Map(chunk), now)
      tasks.boxes.push(...changed.boxes)
      tasks.fields.push(...changed.fields)
      yield part(0.6, 1, 1) + part(0.3, i + chunk.length, was.length)
    }

    // Every former carrier is rewritten without its `:tag:` marker.
    const touch = statement(db, 'UPDATE blocks SET updated_at = ? WHERE id IN (SELECT value FROM json_each(?))')
    for (let i = 0; i < carriers.length; i += size) {
      const chunk = carriers.slice(i, i + size)
      touch.run(now, JSON.stringify(chunk))
      yield part(0.6, 1, 1) + part(0.3, 1, 1) + part(0.1, i + chunk.length, carriers.length)
    }

    return { carriers, bindings, tagBlockId, tasks }
  }
  return { kind: 'untag', total, steps: steps() }
}

/**
 * Count visible "renderings" of this block: outline placements +
 * property-value references. Drives the clone-bullet decision in both
 * outline rows and property-value rows: a block with `> 1` rendering is
 * rendered as a diamond (one of multiple); `<= 1` rendering stays round
 * (this is the only rendering, or an unplaced/private orphan). Mentions
 * are excluded — they're inline links that don't render the block's
 * structure, so they don't make the block a clone in the bullet sense.
 */
export function getRenderingCount(ctx: Ctx, id: string): number {
  const { db } = ctx
  const placements =
    pluckGet<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  const propRefs = fieldCount(db, id)
  return placements + propRefs
}

/**
 * The places an edit to this block reaches, as the clone rule counts them
 * (`batchPlaceCounts`, docs/plans/exact-clones.md, revised 2026-11-19): its
 * rows, the stand-ins naming it and the fields that hold it, its Library
 * entry and its pins left out. Drives the "editing in N places" warning,
 * so a node with one place doesn't warn, and a value's diamond: a node with
 * two or more places draws one beside each value that holds it.
 */
export function getPlaceCount(ctx: Ctx, id: string): number {
  return batchPlaceCounts(ctx, [id]).get(id)?.places ?? 0
}

/**
 * Count placements that anchor this block somewhere in the tree. Used to
 * drive the property-value clone-bullet decision: a value pointing to a
 * block with `>= 1` placement is shared with the rest of the workspace
 * (a clone-display); orphan targets stay round.
 */
export function getPlacementCount(ctx: Ctx, id: string): number {
  return (
    pluckGet<number>(ctx.db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  )
}

/**
 * Total references to a block: outline placements + appearances as a
 * property value + inline mentions in other blocks. Used by property-value
 * rows (which don't get the count from a listing query) to render the
 * reference badge.
 */
export function getReferenceCount(ctx: Ctx, id: string): number {
  const { db } = ctx
  const placements =
    pluckGet<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  const propRefs = fieldCount(db, id)
  const mentions = countBlockMentions(ctx, id)
  // What References lists: its Library entry and its pin never are
  // (`batchUnlistedPlacements`), and a tag's carriers are
  // (`batchTaggedCounts`).
  const unlisted = batchUnlistedPlacements(ctx, [id]).get(id) ?? 0
  const tagged = batchTaggedCounts(ctx, [id]).get(id) ?? 0
  return placements + propRefs + mentions + tagged - unlisted
}

/**
 * For a node with no row of its own, which lives in a field: the node whose
 * field holds it, the first of them out of the Trash, so the UI can go to
 * where it shows. Null when no live node's field holds it.
 */
export function findPropertyOwner(ctx: Ctx, blockId: string): string | null {
  return firstLiveFieldHolder(ctx.db, blockId)
}

/**
 * Which of `ids` the index holds. A page asks it after a reload: a node an
 * edit outside Aleph deleted is gone, and a view on it moves up its path
 * (`settledView`, the renderer's navigation).
 */
export function existingBlocks(ctx: Ctx, ids: readonly string[]): string[] {
  if (ids.length === 0) return []
  return ctx.db
    .prepare('SELECT id FROM blocks WHERE id IN (SELECT value FROM json_each(?))')
    .pluck()
    .all(JSON.stringify(ids)) as string[]
}

export function getBlock(ctx: Ctx, id: string): Block {
  const row = rawAll(
    ctx.db,
    'SELECT id, content, type, created_at, updated_at, kind, note, task_state, code_header, aliases, clip_place, clip_document, closed_at FROM blocks WHERE id = ?',
    id,
  )[0]
  if (row === undefined) {
    throw AppError.notFound(id)
  }
  const block: Block = {
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as ContentKind | null,
    kind: row[5] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }
  const note = row[6] as string
  if (note !== '') block.note = note
  const task = row[7] as string | null
  if (task === 'todo' || task === 'done') block.task = task
  const closedAt = row[12] as number | null
  if (task === 'done' && closedAt !== null) block.closedAt = closedAt
  const codeHeader = row[8] as string | null
  if (codeHeader !== null && codeHeader !== '') block.codeHeader = codeHeader
  // A clipping's place (MD2) and its PDF (MD2b).
  const clipPlace = row[10] as string | null
  if (clipPlace !== null && clipPlace !== '') block.clipPlace = clipPlace
  const clipDocument = row[11] as string | null
  if (clipDocument !== null && clipDocument !== '') block.clipDocument = clipDocument
  // Its other names (docs/plans/other-names.md).
  const aliases = readNames(row[9] as string | null)
  if (aliases.length > 0) block.aliases = aliases
  // How the list under it shows (V1, docs/plans/views.md).
  const view = getBlockView(ctx.db, id)
  if (view !== null) block.view = view
  return block
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

// A year, a month and a day are headed as Org's datetree heads them, `2026`,
// `2026-09 September`, `2026-09-24 Thursday` (docs/plans/datetree-names.md).
// Each is found among its siblings by the date it names, so a day Emacs wrote
// in another language, or with a wrong weekday, is the day Aleph opens.

/** The year's, the month's and the day's headings for a date; a date that is none is a typed error. */
function calendarHeadings(year: number, month: number, day: number): [string, string, string] {
  const headings: [string, string, string] = [String(year), monthHeading(year, month), dayHeading(year, month, day)]
  if (readYearHeading(headings[0]) === null || readDayHeading(headings[2]) === null) {
    throw AppError.invalidInput(`not a calendar date: ${year}-${month}-${day}`)
  }
  return headings
}

export function getOrCreateToday(ctx: Ctx): CalendarPath {
  const [year, month, day] = localToday()
  return getOrCreateDate(ctx, year, month, day)
}

/**
 * Resolve today's day block id WITHOUT creating any calendar blocks.
 * Returns null whenever any of the year/month/day blocks doesn't already
 * exist — callers that just want to check "are we on today?" (e.g. the
 * sidebar's Today button) shouldn't trigger lazy creation as a side effect.
 */
export function peekToday(ctx: Ctx): CalendarPath | null {
  return findDate(ctx, ...localToday())
}

/** A date's year, month and day blocks, if all three exist; nothing is made. */
function findDate(ctx: Ctx, year: number, month: number, day: number): CalendarPath | null {
  const { db } = ctx
  const [yearText, monthText, dayText] = calendarHeadings(year, month, day)

  const yearId = findCalendarChild(db, DAYS_BLOCK_ID, 1, yearText)
  if (yearId === null) {
    return null
  }
  const monthId = findCalendarChild(db, yearId, 2, monthText)
  if (monthId === null) {
    return null
  }
  const dayId = findCalendarChild(db, monthId, 3, dayText)
  if (dayId === null) {
    return null
  }
  return { dayId, monthId, yearId }
}

export function getOrCreateDate(
  ctx: Ctx,
  year: number,
  month: number,
  day: number,
): CalendarPath {
  // In a past version a day is found, never made: made there it was a page
  // nothing real holds, which a step through the history then landed on
  // with no way on, and Close couldn't open (2026-10-18).
  if (ctx.pastVersion === true) {
    const found = findDate(ctx, year, month, day)
    if (found === null) throw AppError.notFound(`${year}-${month}-${day}, not in this version`)
    return found
  }
  const now = nowMs()
  const [yearText, monthText, dayText] = calendarHeadings(year, month, day)

  const yearNode = findOrCreateCalendarChild(ctx.db, DAYS_BLOCK_ID, 1, yearText, now)
  const monthNode = findOrCreateCalendarChild(ctx.db, yearNode.id, 2, monthText, now)
  const dayNode = findOrCreateCalendarChild(ctx.db, monthNode.id, 3, dayText, now)

  // A day found asks for no save. Asked at every find, every open and every
  // visit to the Calendar wrote the whole file (E5, docs/efficiency-audit.md).
  if (yearNode.made || monthNode.made || dayNode.made) ctx.requestOrgSync()

  return { dayId: dayNode.id, monthId: monthNode.id, yearId: yearNode.id }
}

/**
 * Today as `[year, month, day]` on the user's clock (local time), the date
 * the day's title, the Today button and search's `today` read.
 */
function localToday(): [number, number, number] {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
}

/** `depth`: 1 for a year, 2 for a month, 3 for a day. `made`: it wasn't there. */
function findOrCreateCalendarChild(
  db: Database,
  parentId: string,
  depth: number,
  heading: string,
  now: number,
): { id: string; made: boolean } {
  const existing = findCalendarChild(db, parentId, depth, heading)
  if (existing !== null) {
    return { id: existing, made: false }
  }
  // Create new, by its date: a year since no file keeps its id (EA12c), a
  // month and a day so two devices that make one apart make the same (EA13).
  const dated = calendarIdOf(depth, heading)
  if (dated !== null && blockBackFromTrash(db, dated.id)) return { id: dated.id, made: true }
  // One with its date's id kept elsewhere (a day moved out of its month, or
  // renamed in Emacs) leaves the id to it.
  const blockId = dated !== null && !blockExists(db, dated.id) ? dated.id : newBlockId(now)
  // Its times are its date's first moment, in the home zone, as a load gives
  // them (docs/plans/leaner-files.md): the files write none. So is one whose
  // date's id another block holds, which takes a fresh id.
  const at = dated !== null ? zonedInstant(dated.y, dated.m, dated.d, 0, 0, readIndexZone(db)) : now
  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  ).run(blockId, heading, at, at)
  // In date order among its siblings.
  const nextPos = calendarPosition(db, parentId, depth, heading)
  const placementId = randomUUID()
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(placementId, blockId, parentId, nextPos, now)
  return { id: blockId, made: true }
}

/** A calendar heading's id from its date, with the date's first day; null for one that names none. */
function calendarIdOf(depth: number, heading: string): { id: string; y: number; m: number; d: number } | null {
  if (depth === 1) {
    const y = readYearHeading(heading)
    return y === null ? null : { id: yearBlockId(y), y, m: 1, d: 1 }
  }
  if (depth === 2) {
    const month = readMonthHeading(heading)
    return month === null ? null : { id: monthBlockId(month.y, month.m), y: month.y, m: month.m, d: 1 }
  }
  const day = readDayHeading(heading)
  return day === null ? null : { id: dayBlockId(day.y, day.m, day.d), ...day }
}

function blockExists(db: Database, id: string): boolean {
  return db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
}

/**
 * A year, month or day you deleted, wanted again: its id is its date's, so
 * it comes out of the trash, and what was under it stays there, each an
 * entry of its own. A new day in 2027 brings back none of the days you
 * deleted with 2027, and today's page none of the rows you deleted with it.
 */
function blockBackFromTrash(db: Database, id: string): boolean {
  const trashedAt = db.prepare('SELECT trashed_at FROM trash WHERE block_id = ? AND root_id IS NULL').pluck().get(id) as
    | number
    | undefined
  if (trashedAt === undefined) return false
  db.prepare(
    'INSERT OR REPLACE INTO trash (block_id, trashed_at) SELECT block_id, ? FROM placements WHERE parent_id = ?',
  ).run(trashedAt, id)
  db.prepare('DELETE FROM trash WHERE block_id = ?').run(id)
  settleTrashHeld(db)
  return true
}
