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
import { runSteps, type WriteSteps } from './write-line.js'
import { tagCarrierCounts } from './kept-counts.js'
import type {
  AddedTag,
  HiddenBlockField,
  AncestorEntry,
  Block,
  BlockProperty,
  BlockTag,
  BlockWithPlacement,
  CalendarPath,
  ValueHolder,
  MissingRequiredProp,
  Placement,
  PrimitiveType,
  ContentKind,
  PropertyDefinition,
  PropertyDefinitionPatch,
  PropertySource,
  PropertyValue,
  ReboundValue,
  ValuesMode,
  ReferenceEntry,
  ListWindow,
  TagSchemaProperty,
  TagUsage,
  DeletedTag,
  TagBackItem,
  BoundFieldRow,
  FieldAddress,
  FieldCandidates,
  TaskState,
  TaskBoxChange,
  TaskStateChange,
} from '@aleph/shared'
import { tagSettingsByField } from './tag-field-settings.js'
import {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  FIELDS_KIND,
  OPTIONS_KIND,
  PROPERTIES_BLOCK_ID,
  TAGS_BLOCK_ID,
  TEMPLATE_KIND,
  flattenOrgLabel,
  indexToKey,
  normalizeNote,
} from '@aleph/org'
import { ANCHOR_BLOCK_IDS, newBlockId, yearBlockId, monthBlockId, dayBlockId, CODE_KIND, QUOTE_KIND, TRAIL_KIND, WordMatch, linkSpans, canonicalTagName, matchesWords, rankByWords, searchWords, startsWithWords, typedWords, wordMatchOf, type Typed, dayHeading, formatOrgLink, formatRepeater, liveVariablesFor, monthHeading, optionsApply, parseOrgDate, readDayHeading, readMonthHeading, readValuesMode, readYearHeading, repeaterOf, type SystemVariableId, zonedInstant } from '@aleph/shared'
import { notCode } from './code-blocks.js'
import { deferLabels, keepRelabelReceipt, relabelRename, takeDeferredLabels } from './labels.js'
import { copyTrailQuestion } from './trail-question.js'
import { readNames } from './names.js'
import { getBlockView } from './views.js'
import { applyFieldDefaults } from './field-defaults.js'
import { fillFromParent } from './field-from-parent.js'
import { nodeNames } from './node-names.js'
import { insideQuery, matchQuery, nearQuery, startsQuery } from './search-match.js'
import { denser, walkNewest } from './newest-walk.js'
import { blockLabel } from './code-blocks.js'
import { AppError, nowMs, type Ctx } from './context.js'
import { joinTag } from './tag-join.js'
import { FILLED_PROPERTY_ROW_IDS_SQL } from './filled-values.js'
import { canonicalizeContentLinks, resolveCanonicalTarget, soleLinkTarget } from './canonical.js'
import { batchPlaceCounts } from './clone-rule.js'
import {
  batchCountBlockMentions,
  batchTaggedCounts,
  batchUnlistedPlacements,
  buildAncestorPaths,
  completeRows,
  pathParentId,
  countBlockMentions,
  stripOrgLinks,
} from './placements.js'
import { isSchemaBlock } from './schema-blocks.js'
import { CALENDAR_BLOCK_IDS_SQL, assertNotIntoCalendar, calendarBlockSql, calendarPosition, findCalendarChild, isCalendarBlock } from './calendar-blocks.js'
import { planning } from './candidates.js'
import { repeatTask } from './task-repeat.js'
import { assertNotIntoLibrary, fileInLibrary, liveAmong, reconcileLibraryFiling, reconcileLibraryFilingOf, valueTargets } from './library-filing.js'
import { settleTrashHeld } from './trash-held.js'
import { assertDefinitionNameFree, ensureDefinitionRow } from './properties-anchor.js'
import { positionAfterLast, positionBeforeFirst } from './positions.js'
import { routeUnderTag } from './tag-containers.js'
import { ensureTagColors } from './tag-colors.js'
import { blocksAtOrBelow, extendedBy, inheritedTagFields, lineageOf, requiredFieldIds, tagsAtOrBelow } from './tag-lineage.js'
import { boundFieldTags, ensureFieldRow, fieldRowId, isBoundOn } from './tag-fields.js'
import { broadcastTemplate, promoteTemplateChildrenToTop } from './template-broadcast.js'
import { declinesUnder, restoreTemplateDeclines, undeclineForTag } from './template-declines.js'
import { beginTaking, takeAwayMade } from './take-away.js'
import {
  STEP_ROWS,
  applyBoxToFields,
  makesTaskNow,
  reconcileBoxes,
  syncBoxFromFieldRow,
  syncBoxesFromValueBlock,
  taskStateOf,
  undoTagTaskSteps,
  writeBox,
} from './tag-tasks.js'
import { sourceOf } from './node-sources.js'
import { readIndexZone } from '../org-file-state.js'
import { asRelabel } from '../db/relabel.js'

// --- binding helpers --------------------------------------------------------
//
// rusqlite's `query_row(..., |row| row.get(0))` is a one-column fetch that
// yields `Option`/`Result`; these two wrappers give the same shape without
// repeating the prepare/pluck dance at every call site.

/** First column of the first row, or `undefined` when there is no row. */
function scalar<T>(db: Database, sql: string, params: unknown[]): T | undefined {
  return statement(db, sql, { pluck: true }).get(...params) as T | undefined
}

/**
 * Rows as positional arrays. Needed wherever a SELECT repeats a column name
 * across joined tables (`b.id` next to `p.id`) — object mode would silently
 * collapse the duplicate and lose one of them.
 */
function rawRows(db: Database, sql: string, params: unknown[]): unknown[][] {
  return statement(db, sql, { raw: true }).all(...params) as unknown[][]
}


// ---------------------------------------------------------------------------
// Block CRUD
// ---------------------------------------------------------------------------

export function getBlockTags(ctx: Ctx, blockId: string): BlockTag[] {
  const rows = rawRows(
    ctx.db,
    'SELECT block_id, tag, created_at FROM block_tags WHERE block_id = ? ORDER BY tag ASC',
    [blockId],
  )
  return rows.map((row) => ({
    blockId: row[0] as string,
    tag: row[1] as string,
    createdAt: row[2] as number,
  }))
}

/**
 * Find the canonical block under the Tags anchor whose content matches
 * `tag`, creating one if it doesn't exist. Tags are first-class blocks
 * from this point on — their children form the tag's default-content
 * template. Each tag block is uniquely identified by name (canonical
 * lowercase-kebab form, set by the caller). The block lives directly
 * under `TAGS_BLOCK_ID`; its children are the template tree.
 */
/** The tag's block under the Tags anchor, if the tag has one. */
export function findTagBlock(ctx: Ctx, tag: string): string | null {
  return (
    scalar<string>(
      ctx.db,
      'SELECT b.id FROM blocks b ' +
        'JOIN placements p ON p.block_id = b.id ' +
        'WHERE p.parent_id = ? AND b.content = ? ' +
        'AND b.id NOT IN (SELECT block_id FROM trash)',
      [TAGS_BLOCK_ID, tag],
    ) ?? null
  )
}

export function findOrCreateTagBlock(ctx: Ctx, tag: string, now: number): string {
  const { db } = ctx
  const existing = findTagBlock(ctx, tag)
  if (existing !== null) {
    return existing
  }
  const blockId = newBlockId(now)
  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  ).run(blockId, tag, now, now)
  const placementId = randomUUID()
  const pos = positionAfterLast(db, TAGS_BLOCK_ID)
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(placementId, blockId, TAGS_BLOCK_ID, pos, now)
  // A tag takes its colour when it comes to exist (docs/plans/tag-colours.md),
  // and its Fields, shown from the start, empty until a field is added.
  ensureTagColors(db)
  ensureTagContainer(ctx, blockId, FIELDS_KIND, now)
  return blockId
}

/**
 * Recursively copy every descendant of `sourceBlockId` under
 * `targetBlockId`, generating fresh UUIDs for both blocks and placements.
 * Source positions are preserved (different parent → no collision). Used by
 * `addTag` to seed the tag's template tree onto a freshly-tagged block.
 * When `templateTag` is non-null, every freshly-created block gets
 * `blocks.template_tag` set to that tag — this drives the colored-bullet UI
 * affordance and the always-on-top ordering. The marker propagates down the
 * recursive copy so a template tree two levels deep stays fully marked.
 */
export function deepCopySubtree(
  ctx: Ctx,
  sourceBlockId: string,
  targetBlockId: string,
  now: number,
  templateTag: string | null,
): void {
  const { db } = ctx
  // A code block's copy is a code block (C3): its kind and header go with
  // it. A quote block's is a quote block, with its place (MD2). A search
  // node's is a search node, with its query (FD2).
  const children = rawRows(
    db,
    'SELECT b.id, b.content, p.position, ' +
      `CASE WHEN b.kind IN ('${CODE_KIND}', '${QUOTE_KIND}', 'search') THEN b.kind END, CASE WHEN b.kind = '${CODE_KIND}' THEN b.code_header END, ` +
      `CASE WHEN b.kind = '${QUOTE_KIND}' THEN b.clip_place END, b.clip_document ` +
      'FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'AND b.id NOT IN (SELECT id FROM property_definitions) ' +
      'ORDER BY p.position ASC',
    [sourceBlockId],
  )
  for (const child of children) {
    const srcChildId = child[0] as string
    const content = child[1] as string
    const position = child[2] as string
    const copyId = newBlockId(now)
    statement(
      db,
      'INSERT INTO blocks (id, content, type, template_tag, template_source_id, kind, code_header, clip_place, clip_document, created_at, updated_at) ' +
        'VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(copyId, content, templateTag, srcChildId, child[3] ?? null, child[4] ?? null, child[5] ?? null, child[6] ?? null, now, now)
    const newPlacementId = randomUUID()
    statement(
      db,
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(newPlacementId, copyId, targetBlockId, position, now)
    if (child[3] === 'search') {
      statement(
        db,
        'INSERT OR IGNORE INTO block_search_queries (block_id, query_json, updated_at) ' +
          'SELECT ?, query_json, ? FROM block_search_queries WHERE block_id = ?',
      ).run(copyId, now, srcChildId)
    }
    if (child[3] === TRAIL_KIND) copyTrailQuestion(db, srcChildId, copyId, now)
    deepCopySubtree(ctx, srcChildId, copyId, now, templateTag)
  }
}

/**
 * If `blockId` lives inside the Tags anchor's subtree, return
 * `[tagBlockId, tagName]`. Used by mutations that change template content —
 * they need to know which tag to broadcast the change to. Returns null for
 * blocks outside the Tags subtree (the common case).
 */
export function resolveTagForTemplateBlock(
  ctx: Ctx,
  blockId: string,
): [string, string] | null {
  const { db } = ctx
  // Walk up the placement chain until we hit either TAGS_BLOCK_ID
  // (template territory) or a non-tag root (regular content). The
  // tag block is the descendant of TAGS_BLOCK_ID along this path —
  // i.e. the block whose parent_id == TAGS_BLOCK_ID.
  let cur = blockId
  for (;;) {
    const parent = scalar<string | null>(
      db,
      'SELECT parent_id FROM placements WHERE block_id = ? LIMIT 1',
      [cur],
    )
    if (parent === undefined || parent === null) {
      return null
    }
    if (parent === TAGS_BLOCK_ID) {
      const name = scalar<string>(db, 'SELECT content FROM blocks WHERE id = ?', [cur])
      if (name === undefined) {
        throw AppError.notFound(cur)
      }
      return [cur, name]
    }
    cur = parent
  }
}

/**
 * Make every block tagged with `tag`, or with a tag below it, carry a copy
 * of the current template subtree under the tag block. Existing copies are
 * preserved (matched by `template_source_id`); only missing pieces are
 * added, in bulk (./template-broadcast.ts). This is the broadcast
 * counterpart to `cascadeTrashTemplateCopies`: when the user authors new
 * template content, every existing tagged block picks it up automatically.
 */
export function syncTagTemplate(ctx: Ctx, tag: string, now: number, targets?: readonly string[]): void {
  const { db } = ctx
  const tagBlockId = findOrCreateTagBlock(ctx, tag, now)
  // The SOURCE is the tag's `Template` container, and ONLY that.
  //
  // There used to be a `?? tagBlockId` fallback here for unmigrated tags.
  // It did exactly the damage this comment warned about: once `Fields` is a
  // child of the tag block, sourcing from the tag block clones the container
  // onto every block carrying the tag. It put ~180 blocks named "Fields"
  // into the real workspace before a test caught it — and the test that was
  // supposed to catch it used a fixture that HAD a Template container, so it
  // never took the fallback.
  //
  // The fallback was unnecessary as well as harmful: `ensureTagContainers`
  // runs at load and gives any tag with loose children a Template container,
  // and it runs BEFORE this broadcast. No container means no template.
  const sourceParent = getTagContainer(ctx, tagBlockId, TEMPLATE_KIND)
  if (sourceParent === null) return
  // A tag's Template reaches the blocks of every tag that extends it too
  // (T7): their copies are marked with this tag, the one they came from.
  // `targets`, a reload's (EA11): the blocks it touched that carry the tag.
  db.transaction(() => broadcastTemplate(db, tag, sourceParent, targets === undefined ? blocksAtOrBelow(db, tag) : [...targets], now))()
}

/** A tag block's `Fields` or `Template` container, if it has one yet. */
export function getTagContainer(ctx: Ctx, tagBlockId: string, kind: string): string | null {
  return (
    scalar<string>(
      ctx.db,
      'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.kind = ? AND b.id NOT IN (SELECT block_id FROM trash) ' +
        'ORDER BY p.position ASC',
      [tagBlockId, kind],
    ) ?? null
  )
}

/** The container, created on first use. Mirrors `ensureOptionsContainer`. */
export function ensureTagContainer(ctx: Ctx, tagBlockId: string, kind: string, now: number): string {
  const existing = getTagContainer(ctx, tagBlockId, kind)
  if (existing !== null) return existing
  const { db } = ctx
  const id = newBlockId(now)
  db.prepare(
    'INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)',
  ).run(id, kind === FIELDS_KIND ? 'Fields' : 'Template', kind, now, now)
  // Fields sorts before Template, which is the reading order of a tag page:
  // what the tag records, then what it seeds.
  const position =
    kind === FIELDS_KIND ? positionBeforeFirst(db, tagBlockId) : positionAfterLast(db, tagBlockId)
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(randomUUID(), id, tagBlockId, position, now)
  return id
}

/**
 * Seed onto `blockId` the Templates along `tag`'s lineage (T7): the farthest
 * ancestor's first, then each nearer tag's, `tag`'s own last. Each source tag
 * seeds once per block: a block whose direct children already hold copies
 * marked with a tag keeps them and gets no second set, so re-applying a tag,
 * or carrying a tag and a tag that extends it, or reaching one tag through
 * two parents, copies its rows once.
 *
 * The source is each tag's `Template` container and nothing else — the same
 * rule `syncTagTemplate` follows, for the same reason. Copying from the tag
 * block put its `Fields` and `Template` containers, as plain blocks named
 * "Fields" and "Template", on every block tagged with `#`.
 *
 * Returns the top-level copies made, for the caller's undo.
 */
export function seedLineageTemplates(ctx: Ctx, blockId: string, tag: string, now: number): string[] {
  const { db } = ctx
  const copiesOf = (source: string): string[] =>
    rawRows(
      db,
      'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.template_tag = ? AND b.id NOT IN (SELECT block_id FROM trash)',
      [blockId, source],
    ).map((row) => row[0] as string)
  const seeded: string[] = []
  for (const { tag: source } of lineageOf(db, tag)) {
    const sourceBlock = findTagBlock(ctx, source)
    if (sourceBlock === null) continue
    const template = getTagContainer(ctx, sourceBlock, TEMPLATE_KIND)
    if (template === null || copiesOf(source).length > 0) continue
    // A block that keeps some of the rows out takes the rest
    // (docs/plans/template-rows-you-delete.md).
    if (declinesUnder(db, blockId, template)) broadcastTemplate(db, source, template, [blockId], now)
    else deepCopySubtree(ctx, template, blockId, now, source)
    seeded.push(...copiesOf(source))
  }
  if (seeded.length > 0) promoteTemplateChildrenToTop(db, blockId)
  return seeded
}

/**
 * Wrapper around `findOrCreateTagBlock`. Used by TagView to know which block
 * to render the template-authoring outliner against. Idempotent — callers
 * can mount/unmount freely.
 */
export function getOrCreateTagBlock(ctx: Ctx, tag: string): string {
  const now = nowMs()
  const id = findOrCreateTagBlock(ctx, tag, now)
  ctx.requestOrgSync()
  return id
}

/** The copies of Template rows under `blockId`, at every depth, each with its parent. */
function copiesUnder(db: Database, blockId: string): Map<string, string> {
  return new Map(
    db
      .prepare(
        'WITH RECURSIVE under(id, parent) AS (SELECT block_id, parent_id FROM placements WHERE parent_id = ? ' +
          'UNION SELECT p.block_id, p.parent_id FROM placements p JOIN under ON p.parent_id = under.id) ' +
          'SELECT u.id, u.parent FROM under u JOIN blocks b ON b.id = u.id ' +
          'WHERE b.template_source_id IS NOT NULL AND b.id NOT IN (SELECT block_id FROM trash)',
      )
      .raw()
      .all(blockId) as Array<[string, string]>,
  )
}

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
      return false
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
    scalar<number>(
      db,
      'SELECT EXISTS(SELECT 1 FROM block_tags WHERE tag = ?) ' +
        '+ EXISTS(SELECT 1 FROM tag_properties WHERE tag = ?)',
      [newName, newName],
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
    scalar<number>(
      db,
      'SELECT COUNT(*) FROM block_tags WHERE tag = ? ' +
        'AND block_id NOT IN (SELECT block_id FROM trash)',
      [tag],
    ) ?? 0

  let searchNodeCount = 0
  const queries = rawRows(
    db,
    'SELECT query_json FROM block_search_queries ' +
      'WHERE block_id NOT IN (SELECT block_id FROM trash)',
    [],
  ) as Array<[string]>
  for (const [raw] of queries) {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      // A query we cannot parse is a query we cannot claim names this tag.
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
      scalar<string>(
        db,
        'SELECT b.id FROM blocks b ' +
          'JOIN placements p ON p.block_id = b.id ' +
          'WHERE p.parent_id = ? AND b.content = ? ' +
          'AND b.id NOT IN (SELECT block_id FROM trash)',
        [TAGS_BLOCK_ID, tag],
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
 * Recursively walk a saved filter's JSON, rewriting any node of the given
 * `kind` whose `field` equals `old` so that it becomes `next`. Returns true
 * if at least one node was rewritten.
 *
 * Used for both identities a query can name by string:
 *   - `{"kind":"tag","tags":["<name>",…]}` — tag rename; a list field is
 *     rewritten entry by entry
 *   - `{"kind":"property","key":"<name>"}` — property rename, since stored
 *     queries name properties by key rather than UUID (decision [130])
 *
 * Walks the JSON generically rather than round-tripping through the typed
 * filter shape, so a field this code doesn't know about can't be dropped on
 * the way through.
 */
export function rewriteFilterField(
  value: unknown,
  kind: string,
  field: string,
  old: string,
  next: string,
): boolean {
  return visitFilterNodes(value, kind, field, (map) => {
    const current = map[field]
    // A list field (a tag clause's `tags`) is rewritten entry by entry.
    if (Array.isArray(current)) {
      if (!current.includes(old)) return false
      map[field] = current.map((entry) => (entry === old ? next : entry))
      return true
    }
    if (current !== old) return false
    map[field] = next
    return true
  })
}

/**
 * Does a saved filter name `old` via `kind`/`field`?
 *
 * The read-only half of the same question `rewriteFilterField` asks. Deleting
 * a tag has nothing to rewrite it TO, so the delete path counts instead and
 * reports the number in its confirmation — see `getTagUsage`.
 */
export function filterNamesField(
  value: unknown,
  kind: string,
  field: string,
  old: string,
): boolean {
  return visitFilterNodes(value, kind, field, (map) => {
    const current = map[field]
    return Array.isArray(current) ? current.includes(old) : current === old
  })
}

/**
 * Walk a saved filter's JSON, calling `visit` on every node of the given
 * `kind` that carries `field`. Returns true if any visit did.
 *
 * Generic rather than round-tripped through the typed filter shape, so a
 * field this code doesn't know about can't be dropped on the way through.
 * `visit` may mutate the node it is handed; the rename path does, the count
 * path does not.
 *
 * Deliberately not short-circuiting: the rewrite needs every match, and
 * paying for a full walk on the count keeps one traversal instead of two
 * that could drift.
 */
function visitFilterNodes(
  value: unknown,
  kind: string,
  field: string,
  visit: (node: Record<string, unknown>) => boolean,
): boolean {
  if (Array.isArray(value)) {
    let hit = false
    for (const entry of value) {
      if (visitFilterNodes(entry, kind, field, visit)) hit = true
    }
    return hit
  }
  if (typeof value === 'object' && value !== null) {
    const map = value as Record<string, unknown>
    let hit = false
    const isTargetNode = typeof map['kind'] === 'string' && map['kind'] === kind
    if (isTargetNode && Object.prototype.hasOwnProperty.call(map, field)) {
      if (visit(map)) hit = true
    }
    for (const key of Object.keys(map)) {
      if (visitFilterNodes(map[key], kind, field, visit)) hit = true
    }
    return hit
  }
  return false
}

/**
 * Serialize a parsed JSON value the way `serde_json::to_string` does: keys
 * sorted (serde_json's default `Value` map is a BTreeMap) and no whitespace.
 * The saved query text is re-parsed on read, so ordering is not semantically
 * load-bearing — but the org file carries this string verbatim on its
 * `:QUERY:` line, and matching the Rust byte-for-byte keeps the differential
 * harness comparing like with like.
 */
function stringifyStable(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value) ?? 'null'
  }
  if (Array.isArray(value)) {
    return `[${value.map(stringifyStable).join(',')}]`
  }
  if (typeof value === 'object') {
    const map = value as Record<string, unknown>
    const keys = Object.keys(map).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stringifyStable(map[k])}`).join(',')}}`
  }
  return 'null'
}

/**
 * Rewrite every saved search query that names `old` via `kind`/`field`.
 * Shared by the tag and property rename paths — both have to keep saved
 * searches pointing at the thing the user renamed, or the search silently
 * stops matching.
 */
export function rewriteSavedQueries(
  db: Database,
  kind: string,
  field: string,
  old: string,
  next: string,
  now: number,
): void {
  const rows = rawRows(db, 'SELECT block_id, query_json FROM block_search_queries', [])
  for (const row of rows) {
    const blockId = row[0] as string
    const jsonText = row[1] as string
    let value: unknown
    try {
      value = JSON.parse(jsonText)
    } catch {
      // Malformed JSON: leave it. setBlockKind clears such rows itself.
      continue
    }
    if (rewriteFilterField(value, kind, field, old, next)) {
      const updated = stringifyStable(value)
      db.prepare(
        'UPDATE block_search_queries SET query_json = ?, updated_at = ? WHERE block_id = ?',
      ).run(updated, now, blockId)
      // Bump the search-node block so org-sync picks up the JSON.
      db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(now, blockId)
    }
  }
}

/**
 * The row shape every mention / global-search hit is built from. Kept as one
 * string because `canonicalizeSearchHits` re-runs it for canonical blocks the
 * FTS match didn't reach, and two drifting copies would give the picker rows
 * with different columns.
 *
 * The LEFT JOIN picks the canonical placement (Library wins, else oldest) so
 * orphan blocks — most importantly property-value blocks that intentionally
 * have no placement — still surface. NULL placement fields are coerced to
 * safe defaults; the mention-insertion path only reads `block.id`, so
 * synthetic placement metadata is harmless.
 *
 * A pin in Favorites comes last: it is a bookmark, never where the node
 * lives, and a result or a mention suggestion showed a pinned node at its
 * pin (TASKS.md, 2026-09-30). Placements loaded together share one time, so
 * "oldest" alone left that to chance.
 */
const SEARCH_ROW_SELECT = `SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                COALESCE(p.id, '') AS p_id,
                b.id AS p_block_id,
                p.parent_id,
                COALESCE(p.position, '') AS p_position,
                COALESCE(p.created_at, b.created_at) AS p_created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind, b.task_state, b.note, b.code_header, b.template_tag, b.clip_place, b.clip_document
         FROM blocks b
         LEFT JOIN placements p ON p.id = (
             SELECT id FROM placements
             WHERE block_id = b.id
             ORDER BY (parent_id = ?) DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC
             LIMIT 1
         )`

function toSearchItem(row: unknown[]): BlockWithPlacement {
  const placementCount = row[10] as number
  const propValueRefs = row[11] as number
  const block: Block = {
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as ContentKind | null,
    kind: row[12] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }
  // What shapes the row's box comes with the row, as `toBlock` carries it,
  // so a result paints whole: its box waited on the live block's read, and
  // a search node's tasks grew their checkboxes a frame late (TASKS.md,
  // 2026-10-09).
  const task = row[13]
  if (task === 'todo' || task === 'done') block.task = task
  const note = row[14]
  if (typeof note === 'string' && note !== '') block.note = note
  const header = row[15]
  if (typeof header === 'string' && header !== '') block.codeHeader = header
  const templateTag = row[16]
  if (typeof templateTag === 'string') block.templateTag = templateTag
  // And a clipping's place (MD2) and its PDF (MD2b), so the quote's mark paints with them.
  const place = row[17]
  if (typeof place === 'string' && place !== '') block.clipPlace = place
  const document = row[18]
  if (typeof document === 'string' && document !== '') block.clipDocument = document
  return {
    block,
    placement: {
      id: row[5] as string,
      blockId: row[6] as string,
      parentId: row[7] as string | null,
      position: row[8] as string,
      createdAt: row[9] as number,
      // Search results — reify rule isn't reachable here.
      isReference: false,
    },
    placementCount,
    propValueRefCount: propValueRefs,
    referenceCount: placementCount + propValueRefs,
    tags: [],
    ancestors: [],
  }
}

/**
 * Replace every hit that is a wrapper — a block whose whole content is a link
 * — with the identity it renders, and drop the duplicates that collapse onto.
 *
 * FTS indexes `blocks.content`, and a wrapper's content carries the
 * canonical's label verbatim, so searching "lara" returns the canonical block
 * AND every wrapper of it. `SuggestionRow` renders all of them as the same
 * plain text, so the list shows one name several times with no way to tell
 * which row is the thing itself. Picking a wrapper writes a link to a
 * rendering, which is how a clone of a clone gets made. See ./canonical.ts.
 *
 * A wrapper whose chain has no canonical at the end of it (a cycle) resolves
 * to itself and stays in the list — an already-damaged node stays findable.
 */
function canonicalizeSearchHits(
  ctx: Ctx,
  hits: BlockWithPlacement[],
): BlockWithPlacement[] {
  const { db } = ctx
  const canonicalOf = new Map<string, string>()
  const needed: string[] = []
  for (const hit of hits) {
    const canonical = resolveCanonicalTarget(db, hit.block.id)
    canonicalOf.set(hit.block.id, canonical)
    if (canonical !== hit.block.id) needed.push(canonical)
  }
  if (needed.length === 0) return hits

  // One extra query for the canonicals the match itself didn't reach.
  const byId = new Map<string, BlockWithPlacement>()
  const placeholders = needed.map(() => '?').join(',')
  const rows = rawRows(
    db,
    `${SEARCH_ROW_SELECT} WHERE b.id IN (${placeholders}) ` +
      'AND b.id NOT IN (SELECT block_id FROM trash)',
    [LIBRARY_BLOCK_ID, ...needed],
  )
  for (const row of rows) {
    const item = toSearchItem(row)
    byId.set(item.block.id, item)
  }

  const seen = new Set<string>()
  const out: BlockWithPlacement[] = []
  for (const hit of hits) {
    const canonical = canonicalOf.get(hit.block.id) ?? hit.block.id
    if (seen.has(canonical)) continue
    seen.add(canonical)
    out.push(canonical === hit.block.id ? hit : byId.get(canonical) ?? hit)
  }
  return out
}

/**
 * `alias` is no Date or Number field's value with no place in the outline:
 * such a block is a value, never a node to link, and the pickers leave it
 * out (Miguel's answer of 2026-10-15).
 */
export function notDateOrNumberValue(alias: string): string {
  // Asked of the block at hand, by its values (EA5): read as the set of
  // every such value, it read every value at each keystroke.
  return (
    `(NOT EXISTS (SELECT 1 FROM block_property_values dv ` +
    `JOIN block_properties dbp ON dbp.id = dv.property_id ` +
    `JOIN property_definitions dpd ON dpd.id = dbp.property_id ` +
    `WHERE dv.ref_block_id = ${alias}.id AND dpd.type IN ('date', 'number')) ` +
    `OR EXISTS (SELECT 1 FROM placements dp WHERE dp.block_id = ${alias}.id))`
  )
}

export function searchBlocks(ctx: Ctx, query: string): BlockWithPlacement[] {
  const { db } = ctx

  // The calendar's years, months and days are left out: their headings
  // carry weekday and month names ("@mon" would list every Monday), and a
  // date comes in through the @ menu's date row, which finds its day
  // (docs/plans/datetree-names.md). So are the Date and Number fields'
  // values (`<2026-09-21 Mon>`, `12`), for the same words and digits.

  // The search rule (S5, docs/plans/s5-one-search.md): every word typed
  // starts one of the row's words, or is one of its forms, in any order,
  // read from its text as it shows and its other names. The index holds a
  // link by its label, so "pedido da marta" finds "pedido da [[id:…][Marta
  // Miranda]]" (your Move to… of 2026-10-27).
  const typed = typedWords(query)
  const match = matchQuery(typed, PICKER_SCOPE)
  if (match === null) return []
  // The blocks whose text starts with what was typed.
  const starts = startsQuery(typed.words)!

  // The 40 the list draws from: twice the rows listed, as the block named
  // what was typed goes first (below). Those whose text starts with what was
  // typed come first, so the block named it stays however many newer rows
  // hold its words apart; then the ones changed last.
  const hitIds = pickerHits(ctx, typed, match, starts, tagsNamed(db, query))
  const rank = new Map(hitIds.map((hit, i) => [hit, i]))
  const rows = rawRows(db, `${SEARCH_ROW_SELECT} WHERE b.id IN (SELECT value FROM json_each(?))`, [
    LIBRARY_BLOCK_ID,
    JSON.stringify(hitIds),
  ]).sort((a, b) => rank.get(a[0] as string)! - rank.get(b[0] as string)!)
  const merged = inOutline(ctx, canonicalizeSearchHits(ctx, rows.map(toSearchItem)))

  // A node one of whose other names holds what was typed, where its own
  // name doesn't (docs/plans/other-names.md): the @ menu lists a row for
  // each such name. A node whose own name matches is one row (Miguel's
  // answer of 2026-10-22).
  const aliases = new Map(
    (db
      .prepare('SELECT id, aliases FROM blocks WHERE aliases IS NOT NULL AND id IN (SELECT value FROM json_each(?))')
      .all(JSON.stringify(merged.map((h) => h.block.id))) as Array<{ id: string; aliases: string }>)
      .map((r) => [r.id, readNames(r.aliases)]),
  )
  const ownWords = (h: BlockWithPlacement) => searchWords(blockLabel(h.block.content, h.block.kind))
  // The block named what was typed, whole, or one of whose other names is,
  // leads; the rest keep their order by date (Miguel's look of 2026-10-10:
  // "Marta Pereira" sat under two tasks edited later that mention her).
  const exact = (h: BlockWithPlacement) =>
    wordMatchOf(ownWords(h), typed) === WordMatch.Exactly ||
    (aliases.get(h.block.id)?.some((name) => wordMatchOf(searchWords(name), typed) === WordMatch.Exactly) ?? false)
  const ordered = [...merged.filter(exact), ...merged.filter((h) => !exact(h))]
  const items = decorateSearchItems(ctx, ordered.slice(0, PICKER_ROWS))
  for (const item of items) {
    const names = (aliases.get(item.block.id) ?? []).filter((name) => wordMatchOf(searchWords(name), typed) !== null)
    if (names.length > 0 && wordMatchOf(ownWords(item), typed) === null) item.matchedNames = names
  }
  return items.length < PICKER_ROWS ? [...items, ...nearPickerRows(ctx, typed, items, PICKER_ROWS - items.length)] : items
}

/** How many rows a picker lists. */
const PICKER_ROWS = 20

/**
 * A picker with room left takes the rows what was typed may have meant
 * (S5, docs/plans/s5-one-search.md, The rule 5; your answer of 2026-10-27):
 * a typed word no row holds finds its typo's neighbours, or else the words
 * holding it inside them, and a typed word every row holds finds those
 * holding it inside a longer word too. Newest first, after the rest, each
 * marked `near`: the picker lists them under a label, and Enter alone never
 * picks one. None when the index lists more such rows than a walk would
 * read: a word that common inside others names nothing.
 */
function nearPickerRows(ctx: Ctx, typed: Typed, listed: readonly BlockWithPlacement[], room: number): BlockWithPlacement[] {
  const { db } = ctx
  const typo = nearQuery(db, typed, PICKER_SCOPE)
  const query = typo?.query ?? insideQuery(db, typed, PICKER_SCOPE)
  if (query === null || denser(db, query, planning.lookupCap(db, PICKER_HITS))) return []
  const ids = db
    .prepare(
      `SELECT b.id FROM search_words f CROSS JOIN blocks b ON b.rowid = f.rowid
        WHERE search_words MATCH ? AND ${PICKER_LISTS_SQL('b')} AND b.id NOT IN (SELECT value FROM json_each(?))
        ORDER BY b.updated_at DESC, b.rowid DESC LIMIT ${room * 2}`,
    )
    .pluck()
    .all(query, JSON.stringify(listed.map((h) => h.block.id))) as string[]
  if (ids.length === 0) return []
  const rank = new Map(ids.map((id, i) => [id, i]))
  const rows = rawRows(db, `${SEARCH_ROW_SELECT} WHERE b.id IN (SELECT value FROM json_each(?))`, [LIBRARY_BLOCK_ID, JSON.stringify(ids)])
    .sort((a, b) => rank.get(a[0] as string)! - rank.get(b[0] as string)!)
  const shown = new Set(listed.map((h) => h.block.id))
  const near = inOutline(ctx, canonicalizeSearchHits(ctx, rows.map(toSearchItem))).filter((h) => !shown.has(h.block.id))
  return decorateSearchItems(ctx, near.slice(0, room)).map((h) => ({ ...h, near: [...(typo?.near ?? [])] }))
}

/** What a picker reads (S5, The rule 3): a row's text and its other names. */
const PICKER_SCOPE = 'text names' as const

/**
 * The tags whose name the rule finds what was typed in, by the match
 * alone: a tag picker creates what was typed on Enter, so it lists no tag
 * a typo would find. Their names read off the index on `block_tags(tag)`
 * one at a time, as a tag needs no block under Tags to be carried.
 */
export function tagsNamed(db: Database, query: string): string[] {
  const names = statement(
    db,
    `WITH RECURSIVE names(tag) AS (
       SELECT MIN(tag) FROM block_tags
       UNION ALL SELECT (SELECT MIN(tag) FROM block_tags WHERE tag > names.tag) FROM names WHERE names.tag IS NOT NULL
     )
     SELECT tag FROM names WHERE tag IS NOT NULL`,
    { pluck: true },
  ).all() as string[]
  return rankByWords(names, query, (t) => t.replace(/_/g, ' '), 0).map((r) => r.item)
}

/** How many rows a picker draws its list from. */
const PICKER_HITS = 40

/** What a picker leaves out: the trash, the calendar's years, months and days, the Date and Number values. */
const PICKER_LISTS_SQL = (b: string) =>
  `${b}.id NOT IN (SELECT block_id FROM trash) AND ${b}.id NOT IN (${CALENDAR_BLOCK_IDS_SQL}) AND ${notDateOrNumberValue(b)}`

/**
 * A picker's 40: the rows whose text starts with what was typed, newest
 * first, then the rest the words find, or that carry a tag `tags` names,
 * newest first. Each kind is read from the index's list while it holds
 * fewer rows than a walk would read (EA5's `lookupCap`), and else by
 * walking the rows newest first, each tested by the rule, until the 40 are
 * found: one letter matched half the workspace, which the list read and
 * sorted at each keystroke (E19, docs/plans/s5-one-search.md).
 */
function pickerHits(ctx: Ctx, typed: Typed, match: string, starts: string, tags: readonly string[]): string[] {
  const { db } = ctx
  const cap = planning.lookupCap(db, PICKER_HITS)
  const listed = (query: string, skip: readonly string[]) =>
    db
      .prepare(
        `SELECT b.id FROM search_words f CROSS JOIN blocks b ON b.rowid = f.rowid
          WHERE search_words MATCH ? AND ${PICKER_LISTS_SQL('b')} AND b.id NOT IN (SELECT value FROM json_each(?))
          ORDER BY b.updated_at DESC, b.rowid DESC LIMIT ${PICKER_HITS}`,
      )
      .pluck()
      .all(query, JSON.stringify(skip)) as string[]
  // Of the rows a walk's page takes, those a picker lists: no calendar year,
  // month or day, no Date or Number value, asked of those rows alone.
  const listable = (ids: string[]) =>
    new Set(
      statement(
        db,
        `SELECT b.id FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?)) AND NOT ${calendarBlockSql('b.id')} AND ${notDateOrNumberValue('b')}`,
        { pluck: true },
      ).all(JSON.stringify(ids)) as string[],
    )

  const first = denser(db, starts, cap)
    ? walkNewest(db, (r) => startsWithWords(r.text, typed.words), PICKER_HITS, cap, { listable })
    : null
  const startsFirst = first?.map((r) => r.id) ?? listed(starts, [])
  if (startsFirst.length >= PICKER_HITS) return startsFirst
  const held = new Set(startsFirst)
  const want = PICKER_HITS - held.size

  if (denser(db, match, cap)) {
    const carried = new Set(carriersOf(db, tags))
    const rest = walkNewest(db, (r) => carried.has(r.id) || matchesWords([...r.text, ...r.names], typed), want, cap, {
      skip: held,
      listable,
    })
    if (rest !== null) return [...startsFirst, ...rest.map((r) => r.id)]
  }
  // The words' rows and the tags' carriers, newest first, as one list.
  const byWords = listed(match, [...held])
  const byTags = tags.length === 0
    ? []
    : (db
        .prepare(
          `SELECT b.id FROM (SELECT DISTINCT block_id AS id FROM block_tags WHERE tag IN (SELECT value FROM json_each(?))) c
            CROSS JOIN blocks b ON b.id = c.id
            WHERE ${PICKER_LISTS_SQL('b')} AND b.id NOT IN (SELECT value FROM json_each(?))
            ORDER BY b.updated_at DESC, b.rowid DESC LIMIT ${PICKER_HITS}`,
        )
        .pluck()
        .all(JSON.stringify(tags), JSON.stringify([...held])) as string[])
  const order = new Map(
    (db
      .prepare('SELECT id, updated_at AS at, rowid FROM blocks WHERE id IN (SELECT value FROM json_each(?))')
      .all(JSON.stringify([...byWords, ...byTags])) as Array<{ id: string; at: number; rowid: number }>)
      .map((r) => [r.id, r]),
  )
  const rest = [...new Set([...byWords, ...byTags])].sort((a, b) => {
    const x = order.get(a)!
    const y = order.get(b)!
    return y.at - x.at || y.rowid - x.rowid
  })
  return [...startsFirst, ...rest.slice(0, want)]
}

/** The blocks carrying one of `tags`, for the walk's test. */
function carriersOf(db: Database, tags: readonly string[]): string[] {
  if (tags.length === 0) return []
  return db
    .prepare('SELECT DISTINCT block_id FROM block_tags WHERE tag IN (SELECT value FROM json_each(?))')
    .pluck()
    .all(JSON.stringify(tags)) as string[]
}

/**
 * The search rows of `ids`, in that order, drawn as `searchBlocks` draws
 * them: clones folded into their node, what the outline doesn't hold left
 * out, tags and path filled in. Cmd+F's two groups list their hits through it
 * (docs/plans/s3-search-box.md).
 */
export function searchRowsFor(ctx: Ctx, ids: readonly string[]): BlockWithPlacement[] {
  if (ids.length === 0) return []
  const rows = rawRows(
    ctx.db,
    `${SEARCH_ROW_SELECT} WHERE b.id IN (${ids.map(() => '?').join(',')}) ` +
      'AND b.id NOT IN (SELECT block_id FROM trash)',
    [LIBRARY_BLOCK_ID, ...ids],
  )
  const byId = new Map(rows.map((r) => {
    const item = toSearchItem(r)
    return [item.block.id, item] as const
  }))
  const ordered = ids.map((id) => byId.get(id)).filter((x): x is BlockWithPlacement => x !== undefined)
  return decorateSearchItems(ctx, inOutline(ctx, canonicalizeSearchHits(ctx, ordered)))
}

/**
 * The hits the outline holds (`liveAmong`): the rows of a block in the
 * Trash go with it, though the Trash names it alone. Asked after clones
 * fold into their node, so a clone under a trashed block still finds its
 * node where it lives.
 */
function inOutline(ctx: Ctx, items: BlockWithPlacement[]): BlockWithPlacement[] {
  const live = liveAmong(ctx.db, items.map((i) => i.block.id))
  return items.filter((i) => live.has(i.block.id))
}

/**
 * `alias` has no place of its own and is the node of a field's value: its
 * only place is the field (FD5), which a node picker counts as a place, as
 * `liveBlocks` does ("a named entry is where it's named"). `inOutline` then
 * keeps it when its holder is live. `placed` is the alias of the row's
 * chosen placement, null for a block with none.
 */
const VALUE_NODE_SQL = (alias: string, placed: string) =>
  `(${placed}.id IS NULL AND EXISTS (SELECT 1 FROM block_property_values nv WHERE nv.ref_block_id = ${alias}.id))`

/**
 * The blocks edited most recently, for a node picker with nothing typed yet:
 * the search node's node clause and `move to…` open on these. Live, placed
 * blocks with a name, drawn like a search hit, and a field's value that is a
 * node of its own (shown by its field's breadcrumb), Date and Number values
 * too, as nothing is typed to match; anchors, schema blocks and calendar
 * structure are left out.
 */
export function recentBlocks(ctx: Ctx, limit = 12, within?: ReadonlySet<string>): BlockWithPlacement[] {
  const { db } = ctx
  // `within` keeps the list to those blocks (Connect…'s picker).
  const rows = rawRows(
    db,
    `${SEARCH_ROW_SELECT}
         WHERE b.id NOT IN (SELECT block_id FROM trash)
         AND TRIM(b.content) <> ''
         AND (p.parent_id IS NOT NULL OR ${VALUE_NODE_SQL('b', 'p')})
         ${within === undefined ? '' : 'AND b.id IN (SELECT value FROM json_each(?))'}
         ORDER BY b.updated_at DESC
         LIMIT ?`,
    // Over-fetched: the filters below drop some, and a wrapper collapses
    // into the block it links to.
    within === undefined ? [LIBRARY_BLOCK_ID, limit * 4] : [LIBRARY_BLOCK_ID, JSON.stringify([...within]), limit * 4],
  )
  const items = inOutline(ctx, canonicalizeSearchHits(ctx, rows.map(toSearchItem)))
    .filter((h) => !ANCHOR_BLOCK_IDS.has(h.block.id) && !isSchemaBlock(db, h.block.id) && !isCalendarBlock(db, h.block.id))
    .slice(0, limit)
  return decorateSearchItems(ctx, items)
}

/**
 * Fill in what a mention / global-search row displays beyond the block
 * itself: its reference count, its #tags and the breadcrumb of its
 * canonical placement. Batched, one query per kind for the whole list.
 */
function decorateSearchItems(ctx: Ctx, items: BlockWithPlacement[]): BlockWithPlacement[] {
  const { db } = ctx
  const ids = items.map((i) => i.block.id)
  const mentionCounts = batchCountBlockMentions(ctx, ids)
  // A Library entry and a pin are placements References never lists
  // (`batchUnlistedPlacements`).
  const unlisted = batchUnlistedPlacements(ctx, ids)

  // Batch-load tags so mention / global-search rows can render the
  // block's #tags inline without a per-row fetch. One IN-list query
  // for the whole result set.
  const tagMap = new Map<string, string[]>()
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',')
    const sql = `SELECT block_id, tag FROM block_tags
             WHERE block_id IN (${placeholders})
             ORDER BY tag ASC`
    for (const row of rawRows(db, sql, ids)) {
      const blockId = row[0] as string
      const tag = row[1] as string
      const list = tagMap.get(blockId)
      if (list === undefined) {
        tagMap.set(blockId, [tag])
      } else {
        list.push(tag)
      }
    }
  }

  // Batch-walk ancestor chains for breadcrumb display. Reuses the same
  // helper that powers the references panel breadcrumbs.
  // Where each node lives, past its Library entry or pin
  // (docs/plans/library-out-of-paths.md, §3).
  const parentIds = items.map((i) => pathParentId(ctx, i.block.id, i.placement.parentId))
  const ancestorMap = buildAncestorPaths(ctx, parentIds)
  const holders = valueHolders(ctx, items.filter((i) => i.placementCount === 0).map((i) => i.block.id))

  for (const item of items) {
    const c = mentionCounts.get(item.block.id)
    if (c !== undefined) {
      item.referenceCount += c
    }
    item.referenceCount -= unlisted.get(item.block.id) ?? 0
    const tags = tagMap.get(item.block.id)
    if (tags !== undefined) {
      item.tags = tags
      tagMap.delete(item.block.id)
    }
    const pid = pathParentId(ctx, item.block.id, item.placement.parentId)
    if (pid !== null && pid !== undefined) {
      const entries = ancestorMap.get(pid)
      if (entries !== undefined) {
        item.ancestors = [...entries]
      }
    }
    const heldIn = holders.get(item.block.id)
    if (heldIn !== undefined) item.heldIn = heldIn
  }
  return items
}

/**
 * Where each field value among `valueIds` is held: its node's path, the node
 * last, and the field's name, the definition's title. A value held twice
 * names its first holder.
 */
function valueHolders(ctx: Ctx, valueIds: string[]): Map<string, ValueHolder> {
  const out = new Map<string, ValueHolder>()
  if (valueIds.length === 0) return out
  const rows = rawRows(
    ctx.db,
    `SELECT v.ref_block_id, bp.block_id, hb.content, COALESCE(db.content, bp.key)
       FROM block_property_values v
       JOIN block_properties bp ON bp.id = v.property_id
       JOIN blocks hb ON hb.id = bp.block_id
       LEFT JOIN blocks db ON db.id = bp.property_id
      WHERE v.ref_block_id IN (${valueIds.map(() => '?').join(', ')})
        AND hb.id NOT IN (SELECT block_id FROM trash)
      ORDER BY v.created_at ASC, v.position ASC`,
    valueIds,
  )
  const first = new Map<string, { holder: string; content: string; field: string }>()
  for (const row of rows) {
    const value = row[0] as string
    if (!first.has(value)) first.set(value, { holder: row[1] as string, content: row[2] as string, field: row[3] as string })
  }
  const holderParents = [...first.values()].map(({ holder }) => {
    const parent = scalar<string>(ctx.db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL ORDER BY created_at ASC LIMIT 1', [holder])
    return pathParentId(ctx, holder, parent ?? null)
  })
  const paths = buildAncestorPaths(ctx, holderParents)
  ;[...first.entries()].forEach(([value, { holder, content, field }], i) => {
    const parent = holderParents[i]
    const above = parent === null || parent === undefined ? [] : (paths.get(parent) ?? [])
    out.set(value, { path: [...above, { blockId: holder, content }], field })
  })
  return out
}

/**
 * One block as a row: its canonical placement (Library first, else the
 * oldest), decorated like a search hit. Null for a block that is gone or in
 * the trash. The search node's node clause renders its target through this
 * (O2b), as a real outline row.
 */
export function getBlockRow(ctx: Ctx, blockId: string): BlockWithPlacement | null {
  return getBlockRows(ctx, [blockId]).get(blockId) ?? null
}

/** Several blocks as rows, as `getBlockRow` makes one, in one read: Recent's. */
export function getBlockRows(ctx: Ctx, blockIds: string[]): Map<string, BlockWithPlacement> {
  const ids = [...new Set(blockIds)]
  if (ids.length === 0) return new Map()
  const rows = rawRows(
    ctx.db,
    `${SEARCH_ROW_SELECT}
         WHERE b.id IN (${ids.map(() => '?').join(', ')}) AND b.id NOT IN (SELECT block_id FROM trash)`,
    [LIBRARY_BLOCK_ID, ...ids],
  )
  return new Map(decorateSearchItems(ctx, rows.map(toSearchItem)).map(r => [r.block.id, r]))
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
    scalar<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', [id]) ?? 0
  const propRefs =
    scalar<number>(db, 'SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?', [
      id,
    ]) ?? 0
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
    scalar<number>(ctx.db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', [id]) ?? 0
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
    scalar<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', [id]) ?? 0
  const propRefs =
    scalar<number>(db, 'SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?', [
      id,
    ]) ?? 0
  const mentions = countBlockMentions(ctx, id)
  // What References lists: its Library entry and its pin never are
  // (`batchUnlistedPlacements`), and a tag's carriers are
  // (`batchTaggedCounts`).
  const unlisted = batchUnlistedPlacements(ctx, [id]).get(id) ?? 0
  const tagged = batchTaggedCounts(ctx, [id]).get(id) ?? 0
  return placements + propRefs + mentions + tagged - unlisted
}

/**
 * For a block that has no placement (e.g. an orphan property-value block),
 * return the id of the block that owns the property field referencing it,
 * so the UI can navigate "to where this block is visible". Returns null if
 * no such reference exists.
 */
export function findPropertyOwner(ctx: Ctx, blockId: string): string | null {
  const owner = scalar<string>(
    ctx.db,
    `SELECT bp.block_id
             FROM block_property_values bpv
             JOIN block_properties bp ON bp.id = bpv.property_id
             WHERE bpv.ref_block_id = ?
             LIMIT 1`,
    [blockId],
  )
  return owner ?? null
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
  const row = rawRows(
    ctx.db,
    'SELECT id, content, type, created_at, updated_at, kind, note, task_state, code_header, aliases, clip_place, clip_document, closed_at FROM blocks WHERE id = ?',
    [id],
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

/**
 * Set a block's note (O6): plain text, stored as the file will hold it
 * (`normalizeNote`), so the index and the org file agree. An empty note is
 * no note. A block with no placement is refused: it has no heading in the
 * file to carry one (an orphan value block's content lives on its drawer
 * line). docs/plans/o6-block-notes.md.
 */
export function setBlockNote(
  ctx: Ctx,
  id: string,
  note: string,
  /** The time the window wrote it, a merge at the key (P4). */
  at?: number,
): string {
  const { db } = ctx
  const normalized = normalizeNote(note)
  const exists = scalar<number>(db, 'SELECT COUNT(*) FROM blocks WHERE id = ?', [id]) ?? 0
  if (exists === 0) throw AppError.notFound(id)
  const placed = scalar<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', [id]) ?? 0
  if (placed === 0 && normalized !== '') {
    throw AppError.invalidInput('a block with no place in the outline cannot hold a note')
  }
  db.prepare('UPDATE blocks SET note = ?, updated_at = ? WHERE id = ?').run(normalized, at ?? nowMs(), id)
  ctx.requestOrgSync()
  return normalized
}

/**
 * Give a block a checkbox, tick or untick it, or take it off (`null`) (O8,
 * docs/plans/o8-task-blocks.md). Only content can be a task: anchors, the
 * calendar's years, months and days, schema blocks, search nodes, option
 * containers, and a block with no place in the outline (a value's block,
 * whose text lives on a drawer line) are refused. Returns the parents the
 * block sits under, whose counts of finished tasks just changed.
 */
export function setTaskState(
  ctx: Ctx,
  id: string,
  state: TaskState | null,
  /** The time the window ticked it, a tick at the key (P4). */
  at?: number,
): TaskStateChange {
  const { db } = ctx
  if (state !== null && state !== 'todo' && state !== 'done') {
    throw AppError.invalidInput(`unknown task state: ${String(state)}`)
  }
  const row = db.prepare('SELECT kind FROM blocks WHERE id = ?').get(id) as { kind: string | null } | undefined
  if (row === undefined) throw AppError.notFound(id)
  const parents = db
    .prepare('SELECT DISTINCT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL')
    .pluck()
    .all(id) as string[]
  if (state !== null) {
    if (ANCHOR_BLOCK_IDS.has(id) || isCalendarBlock(db, id) || isSchemaBlock(db, id)) {
      throw AppError.invalidInput('only content can be a task')
    }
    if (row.kind !== null && row.kind !== '') throw AppError.invalidInput(`a ${row.kind} block cannot be a task`)
    if (parents.length === 0) throw AppError.invalidInput('a block with no place in the outline cannot be a task')
  }
  const now = at ?? nowMs()
  const before = (db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id) as TaskState | null) ?? null
  // A tick on a repeating task moves its dates on and leaves it to do, as
  // Emacs does (docs/plans/datetime.md, DT3): the box and its fields stay.
  const repeat = state === 'done' && before === 'todo' ? repeatTask(db, id, now) : null
  if (repeat !== null) {
    ctx.requestOrgSync()
    return { parents, fields: [], repeat }
  }
  writeBox(db, id, state, now)
  // A tick or an untick sets the fields a tag maps the box onto (T9);
  // taking the box off sets none.
  const fields = state !== null && state !== before ? applyBoxToFields(db, id, state, now) : []
  ctx.requestOrgSync()
  return { parents, fields, repeat: null }
}

export function createBlock(
  ctx: Ctx,
  content: string,
  blockType: string | null,
  requestedParentId: string | null,
  requestedPosition: string,
  /**
   * The id and the time made the block keeps when they come with it: a
   * phone's capture keeps its own (M2). Otherwise a new id, and now. A row
   * the window made at the key (P4) brings its placement's id too, and its
   * time, `at`, which the block takes as made and as edited, and the
   * placement as made. `origin`: where a row a paste made came from (F6).
   */
  given: { id?: string; created?: number; placementId?: string; at?: number; origin?: string } = {},
): BlockWithPlacement {
  const { db } = ctx

  // The Library files itself: new rows go to Home (./library-filing.ts).
  assertNotIntoLibrary(null, requestedParentId)

  // Only the calendar's commands (getOrCreateToday) make years, months and
  // days: a row goes in a day.
  assertNotIntoCalendar(db, requestedParentId)

  // A row created directly under a tag goes into its Template (C2,
  // ./tag-containers.ts): no row is typed on a tag.
  const routedParent = routeUnderTag(ctx, requestedParentId, { id: null, kind: null })
  const parentId = routedParent
  const position =
    routedParent === requestedParentId ? requestedPosition : positionAfterLast(db, routedParent as string)

  // A row created under Properties IS a definition (see
  // ./properties-anchor.ts). Checked before anything is written.
  const underProperties = parentId === PROPERTIES_BLOCK_ID
  if (underProperties) assertDefinitionNameFree(db, content, null)

  const now = given.at ?? nowMs()
  const createdAt = given.created ?? now
  const blockId = given.id ?? newBlockId(createdAt)
  const placementId = given.placementId ?? randomUUID()

  statement(
    db,
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run(blockId, content, blockType, createdAt, now)
  // A row an app made through a connection you turned on says so
  // (docs/plans/mcp-and-api.md, F6).
  if (ctx.actor !== undefined) statement(db, 'UPDATE blocks SET origin = ? WHERE id = ?').run(`mcp ${ctx.actor}`, blockId)
  else if (given.origin !== undefined) statement(db, 'UPDATE blocks SET origin = ? WHERE id = ?').run(given.origin, blockId)
  if (underProperties) ensureDefinitionRow(db, blockId, now)

  // `parentId = null` means "orphan block, not placed in the tree" —
  // used for property-value blocks whose only existence is the prop@
  // reference in another block's drawer. Skip the placements insert in
  // that case; callers that want a tree node must pass a real parent.
  let placementCount = 0
  if (parentId !== null) {
    statement(
      db,
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(placementId, blockId, parentId, position, now)
    placementCount = 1
  }

  // Template-content authoring: if this block was created inside a tag
  // block's subtree, broadcast the current template to every block
  // tagged with that tag. This is what makes "default content" feel
  // alive — adding a new line to a tag's template instantly seeds it
  // on every existing tagged node.
  if (parentId !== null) {
    let resolved: [string, string] | null = null
    try {
      resolved = resolveTagForTemplateBlock(ctx, parentId)
    } catch {
      // The Rust matched only on `Ok(Some(_))`; an error walking the
      // chain leaves the template untouched rather than failing the
      // create.
      resolved = null
    }
    if (resolved !== null) {
      syncTagTemplate(ctx, resolved[1], now)
    }
  }

  const result: BlockWithPlacement = {
    block: {
      id: blockId,
      content,
      type: blockType as ContentKind | null,
      kind: null,
      createdAt,
      updatedAt: now,
    },
    placement: {
      id: placementId,
      blockId,
      parentId,
      position,
      createdAt: now,
      // Fresh block = its own home, not a reference to anything.
      isReference: false,
    },
    placementCount,
    // Newly-created blocks have no property-value references yet.
    propValueRefCount: 0,
    referenceCount: placementCount,
    tags: [],
    ancestors: [],
  }

  ctx.requestOrgSync()

  return result
}

export function updateBlock(
  ctx: Ctx,
  id: string,
  rawContent: string,
  blockType: string | null,
  /**
   * `at`: the time the window wrote it, a text written at the key (P4).
   * `origin`: the block's origin the write sets, exactly, in place of the
   * mark your edit leaves: a paste that fills an empty row, and its undo (F6).
   */
  { labels = 'now', at, origin }: { labels?: 'now' | 'later' | 'keep'; at?: number; origin?: string | null } = {},
): Block {
  const { db } = ctx
  const now = at ?? nowMs()

  // A year's, a month's or a day's heading is its date: the calendar names
  // it, and the folder of org files writes each year and month in a file
  // named for it (EA12a).
  if (isCalendarBlock(db, id) && scalar<string>(db, 'SELECT content FROM blocks WHERE id = ?', [id]) !== rawContent) {
    throw AppError.invalidInput('A date’s heading is the calendar’s own.')
  }

  // A code block's content is its code, as typed (C3): nothing in it is a
  // link, so nothing is canonicalised and no sole link is trimmed.
  const priorKind = scalar<string | null>(db, 'SELECT kind FROM blocks WHERE id = ?', [id]) ?? null
  const isCode = priorKind === CODE_KIND

  // Every link in the incoming content has to name an identity, not a
  // rendering of one. The mention picker matches on content, and a wrapper's
  // content carries the canonical's label verbatim, so `@lara` offers the
  // canonical block and every wrapper of it as identical-looking rows. Left
  // alone, picking the wrong one lands here and is written straight to disk —
  // that is how ACME.org ended up with a "lara" whose two halves link to each
  // other and to no canonical at all. See ./canonical.ts.
  const linked = isCode ? rawContent : canonicalizeContentLinks(db, rawContent, id)

  // Two tag blocks sharing a name are one tag in every lookup and two rows
  // in the Tags outline. Same rule, same inline refusal, as definitions.
  const isTagRow =
    scalar<number>(
      db,
      'SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)',
      [id, TAGS_BLOCK_ID],
    ) ?? 0

  // A tag block's name is always in Org form (`canonicalTagName`). The Tags
  // outline shows it with spaces (`displayTagName`), and every path that
  // saves the row's text (Enter, paste, a merge, the typing autosave) handed
  // the spaced form over: the tag then named nothing its carriers carry, its
  // new fields bound to that name, and the next load made a second block for
  // the real one. A name that folds to nothing stays as typed.
  const orgName = isTagRow > 0 ? canonicalTagName(linked) : ''
  // Whitespace around a sole link is stored trimmed, for the same reason the
  // loader trims it (packages/org parse.ts): content that differs from one
  // link only by invisible spaces wore a clone's look while behaving as a
  // wrapper (TASKS.md, Xavier, 2026-10-02).
  const soleTrimmed = linked.trim()
  const normalized =
    !isCode && soleTrimmed !== linked && soleLinkTarget(soleTrimmed) !== null ? soleTrimmed : linked
  const content = orgName !== '' ? orgName : normalized
  if (isTagRow > 0 && content.trim() !== '') {
    const taken =
      scalar<number>(
        db,
        'SELECT EXISTS(SELECT 1 FROM placements p JOIN blocks b ON b.id = p.block_id ' +
          'WHERE p.parent_id = ? AND b.content = ? AND b.id != ? ' +
          'AND b.id NOT IN (SELECT block_id FROM trash))',
        [TAGS_BLOCK_ID, content.trim(), id],
      ) ?? 0
    if (taken > 0) throw AppError.invalidInput(`Tag "${content.trim()}" already exists.`)
  }

  // Property-definition rename collision check. Property defs are
  // matched by name via `findOrCreatePropertyDefinition`; two defs
  // sharing a name produces undefined lookup behavior. When this block
  // is a property def and the new name (trimmed) is already owned by a
  // different def, reject the rename. Caller surfaces the error inline.
  const isPropertyDef =
    scalar<number>(db, 'SELECT EXISTS(SELECT 1 FROM property_definitions WHERE id = ?)', [
      id,
    ]) ?? 0
  if (isPropertyDef > 0) {
    const trimmed = content.trim()
    if (trimmed !== '') {
      const collision =
        scalar<number>(
          db,
          'SELECT EXISTS( ' +
            'SELECT 1 FROM property_definitions pd ' +
            'CROSS JOIN blocks b ON b.id = pd.id ' +
            'WHERE b.content = ? AND pd.id != ? ' +
            'AND b.id NOT IN (SELECT block_id FROM trash))',
          [trimmed, id],
        ) ?? 0
      if (collision > 0) {
        throw AppError.invalidInput(`Property "${trimmed}" already exists.`)
      }
    }
  }

  // Capture the pre-update content so we can decide which template
  // copies are still "unedited" (i.e., match the source) and should
  // therefore receive the new content. Copies that have diverged from
  // the source's old content are user-edited and stay put.
  const priorContent = scalar<string>(db, 'SELECT content FROM blocks WHERE id = ?', [id])

  const rows = db
    .prepare('UPDATE blocks SET content = ?, type = ?, updated_at = ? WHERE id = ?')
    .run(content, blockType, now, id).changes

  if (rows === 0) {
    throw AppError.notFound(id)
  }
  if (origin !== undefined && ctx.actor === undefined) db.prepare('UPDATE blocks SET origin = ?, changed_by = NULL WHERE id = ?').run(origin, id)
  else if (priorContent !== content) markTextEdit(ctx, id)

  // A blank Tags row just named is a tag that came to exist, and takes its
  // colour here (docs/plans/tag-colours.md), and its Fields: a tag
  // has its Fields row from the start (Miguel's answer of 2026-10-08, asked
  // again 2026-10-13), empty until a field is added.
  if (isTagRow > 0 && (priorContent ?? '').trim() === '' && content.trim() !== '') {
    ensureTagColors(db)
    ensureTagContainer(ctx, id, FIELDS_KIND, now)
  }

  // If this block is a template source (has copies elsewhere via
  // `template_source_id`), propagate the content change to copies
  // that haven't been edited by the user. The "unedited" gate is
  // `copy.content == priorContent` — copies that already diverged
  // from the source represent user authorship and must not be
  // overwritten. Without this, users would have to type their template
  // names twice (once at the source, once on every existing copy),
  // and the bullet-but-no-content rendering bug returns.
  if (priorContent !== undefined && priorContent !== null) {
    if (priorContent !== content) {
      // Only a copy of the same kind: code never lands in a plain row's
      // heading, nor a row's text in a code block (C3).
      db.prepare(
        'UPDATE blocks SET content = ?, updated_at = ? ' +
          'WHERE template_source_id = ? AND content = ? AND kind IS ? ' +
          'AND id NOT IN (SELECT block_id FROM trash)',
      ).run(content, now, id, priorContent, priorKind)
    }
  }

  // When the edit is on a tag-template node (descendant of a tag
  // block under the Tags anchor), re-run the tag-wide sync. The
  // createBlock hook above only seeds non-empty sources, so a
  // brand-new template item is born blank → unseeded; the user's
  // first keystroke into it lands here, which is when the sync
  // should propagate. Idempotent for non-template blocks (resolves
  // to null and does nothing).
  let resolvedTag: [string, string] | null = null
  try {
    resolvedTag = resolveTagForTemplateBlock(ctx, id)
  } catch {
    resolvedTag = null
  }
  if (resolvedTag !== null) {
    // Skip when the source is still empty — same rule as
    // the broadcast (./template-broadcast.ts) — and when priorContent was already
    // non-empty (in which case the in-place propagation above
    // covered it; running sync would be redundant).
    if (content !== '' && (priorContent ?? '') === '') {
      syncTagTemplate(ctx, resolvedTag[1], now)
    }
  }

  const blockRow = rawRows(
    db,
    'SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?',
    [id],
  )[0]
  if (blockRow === undefined) {
    throw AppError.notFound(id)
  }
  const block: Block = {
    id: blockRow[0] as string,
    content: blockRow[1] as string,
    type: blockRow[2] as ContentKind | null,
    kind: blockRow[5] as Block['kind'],
    createdAt: blockRow[3] as number,
    updatedAt: blockRow[4] as number,
  }

  // The labels that follow the block's main name, on mentions and on values
  // (./labels.ts). A typing save defers them to the edit's end; any other
  // write relabels from the text they still read; a swap of names
  // (./other-names.ts) relabels nothing.
  // What the relabel changed is kept for the step that records this write
  // (`takeRelabelReceipt`); `keep` is undo's, which puts labels back itself.
  const labelsFrom = takeDeferredLabels(db, id) ?? priorContent ?? ''
  if (labels === 'later') {
    deferLabels(db, id, labelsFrom)
    keepRelabelReceipt(db, id, undefined)
  } else if (labels === 'now') {
    keepRelabelReceipt(db, id, relabelRename(db, id, labelsFrom, content, priorKind, now))
  } else {
    keepRelabelReceipt(db, id, undefined)
  }

  // If this block is a property definition, update block_properties.key
  // for all properties referencing this definition.
  db.prepare(
    'UPDATE block_properties SET key = ?, updated_at = ? WHERE property_id = ?',
  ).run(content, now, id)

  // A row that stood in for a block (its whole content one link) and no
  // longer does, or starts to: that block's places changed.
  const stoodFor = isCode ? null : soleLinkTarget(priorContent ?? '')
  const standsFor = isCode ? null : soleLinkTarget(content)
  if (stoodFor !== standsFor) {
    reconcileLibraryFiling(ctx, ...[stoodFor, standsFor].filter((t): t is string => t !== null))
  }

  // A value's text is a Boolean's value: `true` ticks a box it maps (T9).
  syncBoxesFromValueBlock(db, id, now)

  ctx.requestOrgSync()

  return block
}

/**
 * A node made from an @-mention ("Create …"): a link target with no place of
 * its own, filed in the Library, where the rule keeps it while something
 * links to it (./library-filing.ts).
 */
export function createLinkTarget(ctx: Ctx, content: string): BlockWithPlacement {
  const { db } = ctx
  const now = nowMs()
  const id = newBlockId(now)
  db.prepare('INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(
    id,
    content,
    now,
    now,
  )
  const placement = fileInLibrary(db, id)
  ctx.requestOrgSync()
  return {
    block: { id, content, type: null, kind: null, createdAt: now, updatedAt: now },
    placement,
    placementCount: 1,
    propValueRefCount: 0,
    referenceCount: 1,
    tags: [],
    ancestors: [],
  }
}

/**
 * Link the first whole-word, case-insensitive occurrence of any of the
 * target's names in `sourceBlockId`'s content: its text, or one of its
 * other names (docs/plans/other-names.md), the longer where two start at one
 * place. The link is labelled with the words as written. Spans inside a
 * link or an address (`linkSpans`) are skipped, so the operation is
 * idempotent against repeat clicks and never breaks an address. Returns the updated block.
 */
export function linkUnlinkedMention(
  ctx: Ctx,
  sourceBlockId: string,
  targetBlockId: string,
): Block {
  const { db } = ctx
  const now = nowMs()

  const content = scalar<string>(db, 'SELECT content FROM blocks WHERE id = ?', [
    sourceBlockId,
  ])
  if (content === undefined) {
    throw AppError.notFound(sourceBlockId)
  }

  // The reference section lists a rendering per row, so the id arriving here
  // can be a wrapper. Link the identity behind it.
  const target = resolveCanonicalTarget(db, targetBlockId)
  if (target === sourceBlockId) {
    throw AppError.invalidInput('a block cannot link to itself')
  }

  let first: { start: number; end: number } | null = null
  for (const name of nodeNames(db, target)) {
    const at = findFirstWholeWord(content, name)
    if (at === null) continue
    if (first === null || at.start < first.start || (at.start === first.start && at.end > first.end)) first = at
  }
  if (first === null) {
    throw AppError.invalidInput('no unlinked mention found in source block')
  }
  const newContent = spliceLink(content, first, target)

  db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(
    newContent,
    now,
    sourceBlockId,
  )

  const row = rawRows(
    db,
    'SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?',
    [sourceBlockId],
  )[0]
  if (row === undefined) {
    throw AppError.notFound(sourceBlockId)
  }
  const block: Block = {
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as ContentKind | null,
    kind: row[5] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }

  ctx.requestOrgSync()
  return block
}

// Rust's `char::is_alphanumeric` is `is_alphabetic() || is_numeric()`, i.e.
// the Alphabetic derived property plus the numeric general categories.
const ALPHANUMERIC = /[\p{Alphabetic}\p{Nd}\p{Nl}\p{No}]/u

/** The code point starting at `idx`, or null when `idx` is past the end. */
function charAt(s: string, idx: number): string | null {
  if (idx >= s.length) return null
  const cp = s.codePointAt(idx)
  return cp === undefined ? null : String.fromCodePoint(cp)
}

/** The code point ending just before `idx`, or null at the start of the string. */
function charBefore(s: string, idx: number): string | null {
  if (idx === 0) return null
  const prev = s.charCodeAt(idx - 1)
  // A trailing surrogate means the character actually starts one unit earlier.
  if (prev >= 0xdc00 && prev <= 0xdfff && idx >= 2) {
    const lead = s.charCodeAt(idx - 2)
    if (lead >= 0xd800 && lead <= 0xdbff) {
      return s.slice(idx - 2, idx)
    }
  }
  return s[idx - 1] ?? null
}

/**
 * Is `idx` a character boundary? The Rust asked this of byte offsets; the
 * JS analogue is "not the trailing half of a surrogate pair".
 */
function isCharBoundary(s: string, idx: number): boolean {
  if (idx <= 0 || idx >= s.length) return true
  const unit = s.charCodeAt(idx)
  return !(unit >= 0xdc00 && unit <= 0xdfff)
}

/**
 * Find the first whole-word, case-insensitive occurrence of `label` in
 * `content` that is not inside a link or an address, and replace
 * it with `[[id:<targetId>][<matched>]]`. The matched casing from the
 * source is preserved as the link label so the visible text doesn't
 * shift. Returns null if no unlinked occurrence exists.
 *
 * Scanning walks code points (not code units) for the same reason the Rust
 * walked `char_indices` rather than raw bytes: a candidate must never start
 * or end inside a character, or "não" and friends would match spuriously.
 */
export function spliceFirstWholeWord(
  content: string,
  label: string,
  targetId: string,
): string | null {
  const at = findFirstWholeWord(content, label)
  return at === null ? null : spliceLink(content, at, targetId)
}

/** `content` with the span `at` made a link to `targetId`, labelled as written. */
function spliceLink(content: string, at: { start: number; end: number }, targetId: string): string {
  return `${content.slice(0, at.start)}${formatOrgLink(targetId, content.slice(at.start, at.end))}${content.slice(at.end)}`
}

/** Where `spliceFirstWholeWord` would link `label` in `content`, or null. */
function findFirstWholeWord(content: string, label: string): { start: number; end: number } | null {
  if (label === '') {
    return null
  }
  const labelLower = label.toLowerCase()
  const lower = content.toLowerCase()
  const n = labelLower.length
  const total = lower.length

  // A name inside an address or a link is no mention to link (`linkSpans`).
  const spans = linkSpans(content)
  let span = 0

  // Iterate at character boundaries only.
  for (let i = 0; i < content.length; ) {
    const cp = content.codePointAt(i)
    const step = cp !== undefined && cp > 0xffff ? 2 : 1
    const advance = (): void => {
      i += step
    }

    if (i + n > total) {
      break
    }
    while (span < spans.length && spans[span]![1] <= i) span++
    if (span < spans.length && spans[span]![0] <= i) {
      i = spans[span]![1]
      continue
    }
    // Whole-word boundary check + case-insensitive match.
    const end = i + n
    // `end` must land on a character boundary in `lower` before we can
    // slice or compare. `lower` and `content` share offsets only when
    // lowercasing preserves length, so slice from `lower` and inspect
    // word boundaries in `content` (whose boundaries match `i`).
    if (!isCharBoundary(lower, end)) {
      advance()
      continue
    }
    if (lower.slice(i, end) !== labelLower) {
      advance()
      continue
    }
    const before = charBefore(content, i)
    const beforeOk = before === null ? true : !ALPHANUMERIC.test(before)
    const after = charAt(content, end)
    const afterOk = after === null ? true : !ALPHANUMERIC.test(after)
    if (!beforeOk || !afterOk) {
      advance()
      continue
    }
    return { start: i, end }
  }
  return null
}

/**
 * A window of a tag's rows (EA10, docs/plans/ea10-long-lists-by-window.md,
 * §2): the blocks carrying it or a tag extending it, newest edit first,
 * `count` of them from `start`, and how many carry it, from the count kept as
 * they change (EA8, `tag_carriers`), which counts the rows this lists.
 */
export function readTaggedWindow(ctx: Ctx, tag: string, start: number, count: number): ListWindow<ReferenceEntry> {
  const length = tagCarrierCounts(ctx.db, [tag]).get(tag) ?? 0
  const from = Math.max(0, Math.min(Math.floor(start), length))
  return { length, start: from, rows: taggedRows(ctx, tag, from, Math.max(0, Math.floor(count)), length) }
}

/** A tag's rows, newest edit first, `limit` of them past `offset`; `carriers` is how many carry it. */
function taggedRows(ctx: Ctx, tag: string, offset: number, limit: number, carriers: number): ReferenceEntry[] {
  const { db } = ctx
  // One row per tagged block, at its canonical placement (Library wins;
  // otherwise oldest), so the Tagged blocks listing isn't multiplied by
  // clones. A pin in Favorites comes last, as in search results
  // (`SEARCH_ROW_SELECT`): a listing shows a node where it lives. The file's
  // own rule, `pickCanonicalPlacement`, stays as it is.
  // A block tagged with a tag that extends this one counts as its (T7),
  // once however many it carries. Its carriers are looked up first when they
  // are few, and the walk in update order finds them when most rows carry
  // it (`planning.lookupCap`, EA5).
  const TAGS = '(bt.tag = ? OR bt.tag IN (SELECT tag FROM tag_lineage WHERE ancestor = ?))'
  const from = carriers <= planning.lookupCap(db, 200)
    ? `FROM (SELECT DISTINCT bt.block_id AS id FROM block_tags bt WHERE ${TAGS}) c CROSS JOIN blocks b ON b.id = c.id`
    : 'FROM blocks b'
  const tagged = from === 'FROM blocks b' ? `EXISTS (SELECT 1 FROM block_tags bt WHERE bt.block_id = b.id AND ${TAGS}) AND ` : ''
  // The window's ids are ordered first, and its rows alone are built: a
  // placement and two counts for every carrier cost 8 µs each, 35 ms a window
  // of a tag on 4,500 rows (EA10's probe).
  const rawResults = rawRows(
    db,
    `SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind
         FROM (
             SELECT b.id, b.updated_at AS at, b.rowid AS r
             ${from}
             WHERE ${tagged}b.id NOT IN (SELECT block_id FROM trash)
               AND EXISTS (SELECT 1 FROM placements WHERE block_id = b.id)
             ORDER BY b.updated_at DESC, b.rowid DESC
             LIMIT ${limit} OFFSET ${offset}
         ) w
         CROSS JOIN blocks b ON b.id = w.id
         JOIN placements p ON p.id = (
             SELECT id FROM placements
             WHERE block_id = b.id
             ORDER BY (parent_id = ?) DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC
             LIMIT 1
         )
         ORDER BY w.at DESC, w.r DESC`,
    // The placeholders in the statement's order: the window's tag, then the
    // ordering clause's Library.
    [tag, tag, LIBRARY_BLOCK_ID],
  )

  const rows = rawResults.map((row) => {
    const placementCount = row[10] as number
    const propValueRefs = row[11] as number
    const block: Block = {
      id: row[0] as string,
      content: row[1] as string,
      type: row[2] as ContentKind | null,
      kind: row[12] as Block['kind'],
      createdAt: row[3] as number,
      updatedAt: row[4] as number,
    }
    const placement: Placement = {
      id: row[5] as string,
      blockId: row[6] as string,
      parentId: row[7] as string | null,
      position: row[8] as string,
      createdAt: row[9] as number,
      // A tag's listing: the reify rule isn't reachable here.
      isReference: false,
    }
    return {
      block,
      placement,
      placementCount,
      referenceCount: placementCount + propValueRefs,
    }
  })

  const parentIds = rows.map((r) => pathParentId(ctx, r.block.id, r.placement.parentId))
  const ancestorMap = buildAncestorPaths(ctx, parentIds)

  const entries: ReferenceEntry[] = rows.map(({ block, placement, placementCount, referenceCount }) => {
    const pid = pathParentId(ctx, block.id, placement.parentId)
    const ancestors: AncestorEntry[] =
      pid !== null && pid !== undefined ? [...(ancestorMap.get(pid) ?? [])] : []
    return {
      block,
      placement,
      placementCount,
      referenceCount,
      ancestors,
    }
  })
  // Each as a row its list brought, with its counts and facts (EA6).
  return completeRows(ctx, entries)
}

// ---------------------------------------------------------------------------
// Tag-property linking (replaces tag_schemas)
// ---------------------------------------------------------------------------

export function getTagSchema(ctx: Ctx, tag: string): TagSchemaProperty[] {
  return getTagSchemaInner(ctx.db, tag)
}

/**
 * The fields a block with `tag` has: the tag's own and the ones it inherits
 * through the tags it extends (T7), by id. `getTagSchema` is the tag's own
 * bindings alone, which is what binding a field to it reads; a search on
 * the tag's blocks reads these.
 */
export function getTagFieldIds(ctx: Ctx, tag: string): string[] {
  return statement(ctx.db, 'SELECT property_id FROM effective_tag_properties WHERE tag = ? ORDER BY property_id', {
    pluck: true,
  }).all(tag) as string[]
}

export function addTagProperty(
  ctx: Ctx,
  tag: string,
  propertyId: string,
): TagSchemaProperty[] {
  const { db } = ctx
  const now = nowMs()
  // Get next position
  const maxPos =
    scalar<number>(
      db,
      'SELECT COALESCE(MAX(position), -1) FROM tag_properties WHERE tag = ?',
      [tag],
    ) ?? -1
  db.prepare(
    'INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) VALUES (?, ?, ?, ?)',
  ).run(tag, propertyId, maxPos + 1, now)
  // The binding is a REAL clone under the tag's `Fields` container — that
  // placement is what the org file carries, and `tag_properties` is the
  // index rebuilt from it. `is_reference = 1` keeps it a reference to the
  // definition instead of a claim that the definition lives under the tag.
  {
    const tagBlockId = findOrCreateTagBlock(ctx, tag, now)
    const fieldsId = ensureTagContainer(ctx, tagBlockId, FIELDS_KIND, now)
    db.prepare(
      'INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at, is_reference) ' +
        'VALUES (?, ?, ?, ?, ?, 1)',
    ).run(randomUUID(), propertyId, fieldsId, positionAfterLast(db, fieldsId), now)
  }
  // Re-home the property def under the Properties anchor if its placement
  // there has gone missing (def was created earlier, then removed from
  // the Properties listing). Without this, binding the def to a tag
  // schema leaves it invisible — `useChildren(PROPERTIES_BLOCK_ID)` won't
  // surface it and the schema row renders as a blank placeholder.
  const hasPlacement =
    db
      .prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ? LIMIT 1')
      .get(propertyId, PROPERTIES_BLOCK_ID) !== undefined
  if (!hasPlacement) {
    const placementId = randomUUID()
    const pos = positionAfterLast(db, PROPERTIES_BLOCK_ID)
    db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(placementId, propertyId, PROPERTIES_BLOCK_ID, pos, now)
  }
  // Every block carrying the tag or a tag that extends it has the field as
  // it is read (./tag-fields.ts): nothing is written per block.
  ctx.requestOrgSync()
  // Return updated schema
  return getTagSchemaInner(db, tag)
}

export function removeTagProperty(
  ctx: Ctx,
  tag: string,
  propertyId: string,
): TagSchemaProperty[] {
  const { db } = ctx
  const now = nowMs()
  db.prepare('DELETE FROM tag_properties WHERE tag = ? AND property_id = ?').run(
    tag,
    propertyId,
  )
  // …and the clone under `Fields`, which is what the org file actually
  // holds. Leaving it would resurrect the binding on the next load.
  {
    const tagBlockId = findOrCreateTagBlock(ctx, tag, now)
    const fieldsId = getTagContainer(ctx, tagBlockId, FIELDS_KIND)
    if (fieldsId !== null) {
      db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(
        propertyId,
        fieldsId,
      )
    }
  }
  ctx.requestOrgSync()
  return getTagSchemaInner(db, tag)
}

export function removeSchemaProperty(
  ctx: Ctx,
  tag: string,
  key: string,
): TagSchemaProperty[] {
  const { db } = ctx
  // Find property definition by name
  const defId = scalar<string>(
    db,
    'SELECT pd.id FROM property_definitions pd ' +
      'CROSS JOIN blocks b ON b.id = pd.id ' +
      'WHERE b.content = ?',
    [key],
  )
  if (defId !== undefined && defId !== null) {
    return removeTagProperty(ctx, tag, defId)
  }
  return getTagSchemaInner(db, tag)
}

function getTagSchemaInner(db: Database, tag: string): TagSchemaProperty[] {
  const rows = rawRows(
    db,
    'SELECT tp.tag, tp.property_id, tp.position, tp.required, tp.created_at ' +
      'FROM tag_properties tp ' +
      'WHERE tp.tag = ? ' +
      'ORDER BY tp.position ASC',
    [tag],
  )
  return rows.map((row) => ({
    tag: row[0] as string,
    propertyId: row[1] as string,
    position: row[2] as number,
    required: (row[3] as number) !== 0,
    createdAt: row[4] as number,
  }))
}

export function updateTagPropertyRequired(
  ctx: Ctx,
  tag: string,
  propertyId: string,
  required: boolean,
): void {
  ctx.db
    .prepare('UPDATE tag_properties SET required = ? WHERE tag = ? AND property_id = ?')
    .run(required ? 1 : 0, tag, propertyId)
  ctx.requestOrgSync()
}

/**
 * Reorder a tag's schema rows. `orderedPropertyIds` is the full new ordering
 * — every property id currently bound to the tag must appear exactly once.
 * Positions are assigned 0..N matching the supplied order. The user invokes
 * this from TagSchemaList via Cmd+↑/↓ on a focused schema row. See
 * architecture-audit R10 for the larger refactor (schema bindings as
 * `is_reference=1` placements under the tag block) that would let the
 * canvas-level reorder hooks just work, retiring this command.
 */
export function reorderTagProperties(
  ctx: Ctx,
  tag: string,
  orderedPropertyIds: string[],
): void {
  const { db } = ctx
  db.transaction(() => {
    const update = db.prepare(
      'UPDATE tag_properties SET position = ? WHERE tag = ? AND property_id = ?',
    )
    // The org file records the order as the placement order inside `Fields`,
    // so the clones move with the index. Updating only the table would put
    // the old order back on the next load.
    const tagBlockId = findOrCreateTagBlock(ctx, tag, nowMs())
    const fieldsId = getTagContainer(ctx, tagBlockId, FIELDS_KIND)
    const movePlacement = db.prepare(
      'UPDATE placements SET position = ? WHERE block_id = ? AND parent_id = ?',
    )
    orderedPropertyIds.forEach((pid, idx) => {
      update.run(idx, tag, pid)
      if (fieldsId !== null) movePlacement.run(indexToKey(idx), pid, fieldsId)
    })
  })()
  ctx.requestOrgSync()
}

/**
 * Return the set of required property definitions on `tag` that `blockId`
 * has not yet filled. A property counts as filled when at least one
 * `block_property_values` row carries a non-empty `value` (post-trim) OR a
 * non-null `ref_block_id`. The frontend uses this to drive the inline
 * apply-tag prompt. Boolean properties are excluded — they're always
 * "filled" by definition (true / false).
 */
export function getMissingRequiredProps(
  ctx: Ctx,
  blockId: string,
  tag: string,
): MissingRequiredProp[] {
  const { db } = ctx
  // The tag's fields in its page's order, inherited ones first (T7), each
  // with the flag its nearest binding gives it.
  const own = rawRows(
    db,
    'SELECT property_id, required FROM tag_properties WHERE tag = ? ORDER BY position ASC',
    [tag],
  ).map((row) => ({ propertyId: row[0] as string, required: (row[1] as number) !== 0 }))
  const fields = [
    ...inheritedTagFields(db, tag).map((f) => ({ propertyId: f.propertyId, required: f.required })),
    ...own,
  ]
  const unfilled = db.prepare(
    'SELECT b.content, pd.type, pd.multi FROM property_definitions pd ' +
      'CROSS JOIN blocks b ON b.id = pd.id ' +
      "WHERE pd.id = ? AND pd.type != 'boolean' " +
      'AND NOT EXISTS ( ' +
      'SELECT 1 FROM block_property_values bpv ' +
      'JOIN block_properties bp ON bp.id = bpv.property_id ' +
      'WHERE bp.block_id = ? ' +
      'AND bp.property_id = pd.id ' +
      "AND (TRIM(bpv.value) != '' OR bpv.ref_block_id IS NOT NULL) " +
      ')',
  ).raw()
  const missing: MissingRequiredProp[] = []
  for (const f of fields) {
    if (!f.required) continue
    const row = unfilled.get(f.propertyId, blockId) as unknown[] | undefined
    if (row === undefined) continue
    missing.push({
      propertyId: f.propertyId,
      name: row[0] as string,
      propertyType: row[1] as PrimitiveType,
      propertyMulti: (row[2] as number) !== 0,
    })
  }
  return missing
}

export function searchTags(ctx: Ctx, query: string): string[] {
  // A tag's name by the search rule (S5): an `_` in its stored form is a
  // space (`displayTagName` shows it so), so "nova e" finds nova_etiqueta.
  // By the match alone: a tag picker creates what was typed on Enter.
  // Tags are first-class blocks under the Tags anchor (their schema
  // and template content live there). The canonical roster is that
  // set of children, not `block_tags` — which only records *usage*
  // and would erase a tag the moment the user removes it from every
  // block. Union with `block_tags` covers a tag typed on a heading in Emacs,
  // which has no tag block until it is opened or applied in Aleph.
  const rows = rawRows(
    ctx.db,
    'SELECT DISTINCT tag FROM ( ' +
      'SELECT b.content AS tag FROM placements p ' +
      'JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'UNION ' +
      'SELECT tag FROM block_tags ' +
      ') ORDER BY tag',
    [TAGS_BLOCK_ID],
  )
  const names = rows.map((row) => row[0] as string)
  return rankByWords(names, query, (t) => t.replace(/_/g, ' '), 0).map((r) => r.item)
}

/**
 * Tags whose schema contains *every* property in `propertyIds`. Used by the
 * search setup panel to constrain tag suggestions to those compatible with
 * already-selected property filters under match-all mode.
 */
export function getTagsWithProperties(ctx: Ctx, propertyIds: string[]): string[] {
  if (propertyIds.length === 0) {
    return []
  }
  const placeholders = propertyIds.map(() => '?').join(',')
  // Effective bindings (T7): a tag has a field it inherits.
  const sql =
    'SELECT tag FROM effective_tag_properties ' +
    `WHERE property_id IN (${placeholders}) ` +
    'GROUP BY tag ' +
    `HAVING COUNT(DISTINCT property_id) = ?${propertyIds.length + 1} ` +
    'ORDER BY tag'
  // The trailing `?N` is a numbered placeholder; better-sqlite3 treats it as
  // a named parameter, so the count is bound by name alongside the
  // positional IN-list.
  const stmt = ctx.db.prepare<unknown[], unknown[]>(sql).raw()
  const rows = stmt.all(propertyIds, { [propertyIds.length + 1]: propertyIds.length })
  return rows.map((row) => row[0] as string)
}

// ---------------------------------------------------------------------------
// Property values
// ---------------------------------------------------------------------------

/**
 * A block's fields (docs/plans/p3-tag-changes-without-a-row-per-block.md).
 *
 * For each tag of the block, in the order the block got them, the tag's
 * effective fields, each once (`boundFieldTags`), each joined to its stored
 * row when it has one. An empty field has none: it reads under the id its
 * first value creates the row with (`fieldRowId`). The fields the block
 * hides are left out of that run and come last, marked `hidden`, with no
 * values, for the section's tray. Then the stored rows no tag of the block
 * binds, in the order they were made: a hand-added key reads `adhoc`, and a
 * row that came through a tag that has since stopped binding it reads
 * `trashed` ("No tag gives this field any more") until the next open.
 *
 * A definition in the trash is left out, so its field leaves every block
 * when it is trashed and comes back, values and all, with it.
 */
export function getBlockProperties(ctx: Ctx, blockId: string): BlockProperty[] {
  const { db } = ctx
  const fieldTags = boundFieldTags(db, blockId)
  const bound = [...fieldTags.keys()]
  const stored = statement(
    db,
    `SELECT bp.id, bp.block_id, bp.key, bp.source, bp.property_id,
            bp.created_at, bp.updated_at,
            COALESCE(pd.type, 'free'), COALESCE(pd.multi, 1),
            COALESCE(pd.values_mode, 'freeform'), COALESCE(pd.suggest_saved, 1)
       FROM block_properties bp
       LEFT JOIN property_definitions pd ON pd.id = bp.property_id
      WHERE bp.block_id = ?
        AND (bp.property_id IS NULL
             OR bp.property_id NOT IN (SELECT block_id FROM trash))
      ORDER BY bp.created_at ASC, bp.rowid ASC`,
    { raw: true },
  ).all(blockId) as unknown[][]
  if (bound.length === 0 && stored.length === 0) return []

  const storedByDef = new Map<string, unknown[]>()
  for (const row of stored) if (row[4] !== null) storedByDef.set(row[4] as string, row)
  // The definitions of the bound fields with no row yet, for their name and
  // declaration. The id list goes in as JSON, so the statement is one text.
  const missing = bound.filter((pid) => !storedByDef.has(pid))
  const defs = new Map<string, unknown[]>()
  if (missing.length > 0) {
    for (const row of statement(
      db,
      `SELECT pd.id, b.content, pd.type, pd.multi, pd.values_mode, pd.suggest_saved, b.created_at, b.updated_at
         FROM property_definitions pd CROSS JOIN blocks b ON b.id = pd.id
        WHERE pd.id IN (SELECT value FROM json_each(?))
          AND pd.id NOT IN (SELECT block_id FROM trash)`,
      { raw: true },
    ).all(JSON.stringify(missing)) as unknown[][]) {
      defs.set(row[0] as string, row)
    }
  }
  const hidden =
    missing.length > 0
      ? new Set(
          statement(db, 'SELECT property_id FROM block_hidden_fields WHERE block_id = ?', { pluck: true }).all(
            blockId,
          ) as string[],
        )
      : new Set<string>()
  // Required when some tag of the block marks it so, by the nearest binding
  // up the tag's lineage (T7).
  const required = bound.length > 0 ? requiredFieldIds(db, blockId) : new Set<string>()

  // Every stored row's values, in one query.
  const valuesMap = new Map<string, PropertyValue[]>()
  if (stored.length > 0) {
    for (const row of statement(
      db,
      `SELECT bpv.property_id, bpv.id, bpv.value, bpv.ref_block_id,
              bpv.position, bpv.created_at, bpv.updated_at,
              CASE WHEN vb.content LIKE '<%' THEN vb.content END
         FROM block_property_values bpv
         LEFT JOIN blocks vb ON vb.id = bpv.ref_block_id
        WHERE bpv.property_id IN (SELECT id FROM block_properties WHERE block_id = ?)
        ORDER BY bpv.property_id, bpv.position ASC`,
      { raw: true },
    ).all(blockId) as unknown[][]) {
      const propId = row[0] as string
      const pv: PropertyValue = {
        id: row[1] as string,
        propertyId: propId,
        // As stored: empty while it follows its node (EA15b part 2). The
        // window draws a value naming a node as the node's own row.
        value: row[2] as string,
        refBlockId: row[3] as string | null,
        position: row[4] as number,
        createdAt: row[5] as number,
        updatedAt: row[6] as number,
      }
      // A Date value's repeater, read off its stamp (DT4).
      const stamp = row[7] as string | null
      const repeat = stamp === null ? null : repeaterOf(parseOrgDate(stamp)?.cookies ?? '')
      if (repeat !== null) pv.repeat = formatRepeater(repeat)
      const list = valuesMap.get(propId)
      if (list === undefined) valuesMap.set(propId, [pv])
      else list.push(pv)
    }
  }

  const fromRow = (row: unknown[], source: PropertySource): BlockProperty => {
    const id = row[0] as string
    const propertyId = row[4] as string | null
    const type = row[7] as PrimitiveType
    // An ad-hoc property has no definition, so COALESCE supplies the
    // defaults: accept anything, offer what has been used before.
    const declaration = readDeclaration(row, 9)
    return {
      id,
      blockId: row[1] as string,
      propertyId,
      key: row[2] as string,
      propertyType: type,
      propertyMulti: (row[8] as number) !== 0,
      propertyValuesMode: declaration.valuesMode,
      propertySuggestSaved: declaration.suggestSaved,
      ...valueRowSource(ctx, propertyId, type, declaration.valuesMode),
      isRequired: propertyId !== null && required.has(propertyId),
      source,
      fromTag: propertyId === null ? null : (fieldTags.get(propertyId) ?? null),
      values: valuesMap.get(id) ?? [],
      createdAt: row[5] as number,
      updatedAt: row[6] as number,
    }
  }
  const fromDef = (def: unknown[]): BlockProperty => {
    const propertyId = def[0] as string
    const type = def[2] as PrimitiveType
    const declaration = readDeclaration(def, 4)
    return {
      id: fieldRowId(blockId, propertyId),
      blockId,
      propertyId,
      key: def[1] as string,
      propertyType: type,
      propertyMulti: (def[3] as number) !== 0,
      propertyValuesMode: declaration.valuesMode,
      propertySuggestSaved: declaration.suggestSaved,
      ...valueRowSource(ctx, propertyId, type, declaration.valuesMode),
      isRequired: required.has(propertyId),
      source: 'tag',
      fromTag: fieldTags.get(propertyId) ?? null,
      values: [],
      createdAt: def[6] as number,
      updatedAt: def[7] as number,
    }
  }

  const shown: BlockProperty[] = []
  const hiddenFields: BlockProperty[] = []
  const used = new Set<string>()
  for (const pid of bound) {
    const row = storedByDef.get(pid)
    if (row !== undefined) {
      used.add(row[0] as string)
      shown.push(fromRow(row, 'tag'))
      continue
    }
    const def = defs.get(pid)
    if (def === undefined) continue
    if (hidden.has(pid)) hiddenFields.push({ ...fromDef(def), hidden: true })
    else shown.push(fromDef(def))
  }
  for (const row of stored) {
    if (used.has(row[0] as string)) continue
    shown.push(fromRow(row, row[3] === 'adhoc' ? 'adhoc' : 'trashed'))
  }
  return [...shown, ...hiddenFields]
}

/**
 * Add a value to a field. An empty tag field has no row yet, so the call
 * names the field by its address, and the first value creates the row
 * under the address's id (./tag-fields.ts).
 */
export function addPropertyValue(
  ctx: Ctx,
  field: FieldAddress,
  value: string,
  refBlockId: string | null,
  /** The value's id, where the caller makes it: a move's fill (./field-from-parent.ts). */
  id?: string,
): PropertyValue {
  const { db } = ctx
  const now = nowMs()
  const propertyId = ensureFieldRow(db, field, now)
  const maxPos =
    scalar<number>(
      db,
      'SELECT COALESCE(MAX(position), -1) FROM block_property_values WHERE property_id = ?',
      [propertyId],
    ) ?? -1
  const position = maxPos + 1
  const valId = id ?? randomUUID()
  // Defensive: callers pass plain text in `value`, but if pill source
  // ever leaks in we'd round-trip into the same nested-link corruption
  // that updateBlock guards against. Strip pills here too.
  const stripped = stripOrgLinks(value)
  db.prepare(
    'INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(valId, propertyId, stripped, refBlockId, position, now, now)
  db.prepare('UPDATE block_properties SET value = ?, updated_at = ? WHERE id = ?').run(
    stripped,
    now,
    propertyId,
  )
  // A field a tag maps the checkbox onto ticks or unticks it (T9).
  syncBoxFromFieldRow(db, propertyId, now)
  // A field that holds a node with a row elsewhere is one of its places, and
  // files it in the Library as a second row would; a value typed here for
  // the first time files nothing (your answer of 2026-11-19,
  // docs/plans/exact-clones.md).
  if (refBlockId !== null) reconcileLibraryFiling(ctx, refBlockId)
  ctx.requestOrgSync()
  return {
    id: valId,
    propertyId,
    value: stripped,
    refBlockId,
    position,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Repoint a property value to an existing block — the value-field analog of
 * "convert to clone" for outline rows. Used when a value's content reduces
 * to a single `[[id:UUID][label]]` link: instead of leaving the value as an
 * orphan block whose content happens to be a pill, we swap the value's
 * `ref_block_id` to the linked block (filing it in the Library when it is
 * already placed or referenced elsewhere; see the gate below), trash the
 * abandoned orphan, and let the row re-render against the canonical target.
 *
 * `fromTrash` is a rebind's undo or redo: the target is the node the other
 * direction put in the Trash, brought back first. Without it the undo of a
 * pick asked for a node in the Trash, was refused, and did nothing.
 */
export function rebindPropertyValueRef(
  ctx: Ctx,
  valueId: string,
  newRefBlockId: string,
  label: string,
  fromTrash = false,
): ReboundValue {
  const { db } = ctx
  const now = nowMs()

  const oldRef =
    scalar<string | null>(
      db,
      'SELECT ref_block_id FROM block_property_values WHERE id = ?',
      [valueId],
    ) ?? null

  // The node was trashed below, with no place and no rows under it, so
  // nothing went with it.
  if (fromTrash) db.prepare('DELETE FROM trash WHERE block_id = ? AND root_id IS NULL').run(newRefBlockId)

  const targetExists =
    (scalar<number>(
      db,
      'SELECT COUNT(*) FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)',
      [newRefBlockId],
    ) ?? 0) > 0
  if (!targetExists) {
    throw AppError.notFound(newRefBlockId)
  }

  // A value field points at an identity. The suggestion list it is picked
  // from is mention search, which also surfaces wrappers — resolve past them
  // so the value doesn't bind to a rendering. See ./canonical.ts.
  const refBlockId = resolveCanonicalTarget(db, newRefBlockId)

  // A block private to its value stays unplaced, the way every value block
  // starts. A node with a row elsewhere is filed by the field that holds it,
  // as a second row would file it, and the one it leaves may go (your answer
  // of 2026-11-19, docs/plans/exact-clones.md): refiled below.

  db.prepare(
    'UPDATE block_property_values SET ref_block_id = ?, value = ?, updated_at = ? WHERE id = ?',
  ).run(refBlockId, label, now, valueId)
  // Picking a mapped field's Done ticks the box; another value unticks it (T9).
  const fieldRow = scalar<string>(db, 'SELECT property_id FROM block_property_values WHERE id = ?', [valueId])
  if (fieldRow !== undefined && fieldRow !== null) syncBoxFromFieldRow(db, fieldRow, now)

  let trashed: string | null = null
  if (oldRef !== null && oldRef !== refBlockId) {
    // Trash the abandoned ref only if it was a private orphan with no
    // placements, no children, no remaining property-value users —
    // otherwise it's still legitimately reachable somewhere.
    const placements =
      scalar<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', [oldRef]) ?? 0
    const children =
      scalar<number>(db, 'SELECT COUNT(*) FROM placements WHERE parent_id = ?', [oldRef]) ?? 0
    const otherRefs =
      scalar<number>(
        db,
        'SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?',
        [oldRef],
      ) ?? 0
    if (placements === 0 && children === 0 && otherRefs === 0) {
      db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(
        oldRef,
        now,
      )
      trashed = oldRef
    }
  }
  reconcileLibraryFiling(ctx, ...[refBlockId, oldRef].filter((id): id is string => id !== null && id !== trashed))

  ctx.requestOrgSync()
  return { trashed }
}

/**
 * Show a tag field × took off this block: its hidden mark goes, and the
 * field reads again, empty. The section's tray offers it.
 */
export function showBlockField(ctx: Ctx, blockId: string, propertyId: string): void {
  ctx.db.prepare('DELETE FROM block_hidden_fields WHERE block_id = ? AND property_id = ?').run(blockId, propertyId)
  ctx.requestOrgSync()
}

/**
 * × on a field of this block. Its values and its row go. A field a tag of
 * the block binds is then hidden on this block (`block_hidden_fields`, the
 * block's `:HIDDEN:` line), whichever tag binds it, until "+ field" in the
 * tray shows it again; the tag's other blocks keep it. The mark stays while
 * no tag binds the field, so a tag taken off and put back keeps it hidden.
 * A field no tag binds just goes.
 */
export function hideBlockField(ctx: Ctx, blockId: string, propertyId: string): HiddenBlockField {
  const { db } = ctx
  const now = nowMs()
  const receipt: HiddenBlockField = { blockId, propertyId, row: null, values: [], hidden: false }
  db.transaction(() => {
    const row = db
      .prepare('SELECT * FROM block_properties WHERE block_id = ? AND property_id = ?')
      .get(blockId, propertyId) as Record<string, unknown> | undefined
    if (row !== undefined) {
      receipt.row = row
      receipt.values = db
        .prepare('SELECT * FROM block_property_values WHERE property_id = ? ORDER BY position')
        .all(row['id']) as Array<Record<string, unknown>>
      db.prepare('DELETE FROM block_property_values WHERE property_id = ?').run(row['id'])
      db.prepare('DELETE FROM block_properties WHERE id = ?').run(row['id'])
      // The nodes its values named have one place fewer.
      reconcileLibraryFilingOf(ctx, receipt.values.flatMap(v => (v['ref_block_id'] === null ? [] : [v['ref_block_id'] as string])))
    }
    if (isBoundOn(db, blockId, propertyId)) {
      receipt.hidden =
        db
          .prepare('INSERT OR IGNORE INTO block_hidden_fields (block_id, property_id, created_at) VALUES (?, ?, ?)')
          .run(blockId, propertyId, now).changes > 0
    }
  })()
  ctx.requestOrgSync()
  return receipt
}

/** Undo of `hideBlockField`: the field's rows come back as they were, and it shows again. */
export function unhideBlockField(ctx: Ctx, receipt: HiddenBlockField): void {
  const { db } = ctx
  const insert = (table: string, row: Record<string, unknown>) => {
    const cols = Object.keys(row)
    db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(
      ...cols.map(c => row[c] as never),
    )
  }
  db.transaction(() => {
    if (receipt.hidden) {
      db.prepare('DELETE FROM block_hidden_fields WHERE block_id = ? AND property_id = ?').run(
        receipt.blockId,
        receipt.propertyId,
      )
    }
    if (receipt.row !== null) {
      insert('block_properties', receipt.row)
      const exists = db.prepare('SELECT 1 FROM blocks WHERE id = ?')
      for (const v of receipt.values) {
        // A value's node gone since leaves its text.
        const ref = v['ref_block_id'] as string | null
        insert('block_property_values', { ...v, ref_block_id: ref !== null && exists.get(ref) !== undefined ? ref : null })
      }
      reconcileLibraryFilingOf(ctx, valueTargets(db, [receipt.blockId]))
    }
  })()
  ctx.requestOrgSync()
}

export function removePropertyValue(ctx: Ctx, valueId: string): void {
  const { db } = ctx
  const now = nowMs()
  const propertyId =
    scalar<string>(db, 'SELECT property_id FROM block_property_values WHERE id = ?', [
      valueId,
    ]) ?? null
  const named = scalar<string | null>(db, 'SELECT ref_block_id FROM block_property_values WHERE id = ?', [valueId]) ?? null
  db.prepare('DELETE FROM block_property_values WHERE id = ?').run(valueId)
  // The node it named has one place fewer (docs/plans/exact-clones.md).
  if (named !== null) reconcileLibraryFiling(ctx, named)
  if (propertyId !== null) {
    const firstValue =
      scalar<string>(
        db,
        'SELECT value FROM block_property_values WHERE property_id = ? ORDER BY position ASC LIMIT 1',
        [propertyId],
      ) ?? ''
    db.prepare('UPDATE block_properties SET value = ?, updated_at = ? WHERE id = ?').run(
      firstValue,
      now,
      propertyId,
    )
    // A mapped field left empty unticks its box (T9).
    syncBoxFromFieldRow(db, propertyId, now)
  }
  ctx.requestOrgSync()
}

export function reorderPropertyValues(
  ctx: Ctx,
  propertyId: string,
  valueIds: string[],
): void {
  const { db } = ctx
  const now = nowMs()
  const update = db.prepare(
    'UPDATE block_property_values SET position = ?, updated_at = ? WHERE id = ? AND property_id = ?',
  )
  // (property_id, position) is UNIQUE, and SQLite checks it row by row, so
  // writing the final positions straight away collides on any swap: moving
  // the second of three values down sets the third to 1 while the second
  // still holds it. Park every row on a negative position first — no live
  // row has one — then write the real order.
  db.transaction(() => {
    valueIds.forEach((vid, i) => { update.run(-1 - i, now, vid, propertyId) })
    valueIds.forEach((vid, i) => { update.run(i, now, vid, propertyId) })
  })()
  ctx.requestOrgSync()
}

// A value is offered while a holder outside the Trash holds it. A value has
// no place of its own, so a page's values stay out of the trash when the
// page goes there, and they were offered (your Morphine Band page,
// 2026-11-18). A value reading what the cell reads is left out. Values
// reading alike are one row, a node with a place before a value's own text:
// the list shows text alone, so a rating's "4" on every page was a column
// of identical rows.
const PROPERTY_VALUE_SUGGESTIONS_SQL = `WITH found AS (
       SELECT DISTINCT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind,
              EXISTS (SELECT 1 FROM placements pb WHERE pb.block_id = b.id) AS placed
         FROM blocks b
         JOIN block_property_values bpv ON bpv.ref_block_id = b.id
         JOIN block_properties bp ON bp.id = bpv.property_id
         WHERE bp.property_id = ?
           AND bp.block_id NOT IN (SELECT block_id FROM trash)
           AND (? IS NULL OR b.id != ?)
           AND b.id NOT IN (SELECT block_id FROM trash)
           AND TRIM(b.content) != ''
           AND TRIM(b.content) != TRIM(?)
           AND NOT (instr(b.content, '[[id:') > 0
                    AND NOT EXISTS (SELECT 1 FROM placements pb WHERE pb.block_id = b.id))
           AND (? IS NULL OR b.rowid IN (SELECT rowid FROM search_words WHERE search_words MATCH ?))
     ), alike AS (
       SELECT *,
              ROW_NUMBER() OVER (PARTITION BY TRIM(content) ORDER BY placed DESC, updated_at DESC) AS nth,
              MAX(updated_at) OVER (PARTITION BY TRIM(content)) AS latest
         FROM found
     )
     SELECT id, content, type, created_at, updated_at, kind
       FROM alike
       WHERE nth = 1
       ORDER BY latest DESC
       LIMIT 8`

export function propertyValueSuggestions(
  ctx: Ctx,
  propertyDefId: string,
  query: string,
  excludeBlockId: string | null,
): Block[] {
  // What was typed, by the search rule (S5): a value's words, each typed
  // word a beginning or one of its forms. `query` is what the cell reads.
  // better-sqlite3 binds positionally, so each repeat is supplied again.
  const match = matchQuery(typedWords(query), PICKER_SCOPE)
  const rows = rawRows(ctx.db, PROPERTY_VALUE_SUGGESTIONS_SQL, [
    propertyDefId,
    excludeBlockId,
    excludeBlockId,
    query,
    match,
    match ?? '',
  ])
  return rows.map((row) => ({
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as ContentKind | null,
    kind: row[5] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }))
}

/**
 * Suggestions for a property value field — returns blocks already used as
 * values for the same property definition anywhere in the workspace,
 * optionally filtered by a substring of the block's content. Drives the
 * "pick from prior values" picker; selecting a result rebinds this value's
 * ref_block_id to the chosen block via `rebindPropertyValueRef`.
 *
 * Another cell's own mixed content ("Directed by @Chen Ka-wing", an unplaced
 * block holding a pill) is left out: it is that cell's text, and picking it
 * would share one block between two cells.
 */
export function getPropertyValueSuggestions(
  ctx: Ctx,
  propertyDefId: string,
  query: string,
  excludeBlockId: string | null,
): Block[] {
  return propertyValueSuggestions(ctx, propertyDefId, query, excludeBlockId)
}

// ---------------------------------------------------------------------------
// Property definitions CRUD
// ---------------------------------------------------------------------------

export function findOrCreatePropertyDefinition(
  db: Database,
  name: string,
  now: number,
  propType: string | null,
): string {
  // Try to find existing. A trashed definition is not a match: binding one
  // puts a field on the tag that renders nowhere and is not written.
  const existing = scalar<string>(
    db,
    'SELECT pd.id FROM property_definitions pd ' +
      'CROSS JOIN blocks b ON b.id = pd.id ' +
      'WHERE b.content = ? AND pd.id NOT IN (SELECT block_id FROM trash)',
    [name],
  )
  if (existing !== undefined && existing !== null) {
    return existing
  }
  // Create new
  const defId = newBlockId(now)
  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  ).run(defId, name, now, now)
  // Get next position under Properties
  const placementId = randomUUID()
  const pos = positionAfterLast(db, PROPERTIES_BLOCK_ID)
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(placementId, defId, PROPERTIES_BLOCK_ID, pos, now)
  const resolvedType = propType ?? 'free'
  db.prepare(
    'INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?, ?, 1, ?, ?)',
  ).run(defId, resolvedType, now, now)
  return defId
}

/**
 * Read a definition's declaration columns.
 *
 * Kept in one place so the three read paths below cannot drift on the
 * defaults, which are what every pre-declaration property relies on.
 */
function readDeclaration(
  row: unknown[],
  at: number,
): Pick<PropertyDefinition, 'valuesMode' | 'suggestSaved'> {
  return {
    valuesMode: readValuesMode(row[at] as string),
    suggestSaved: (row[at + 1] as number) !== 0,
  }
}

/**
 * A value row's copy of its definition's source (Values · nodes only) and
 * of the system variable it shows live.
 */
function valueRowSource(
  ctx: Ctx,
  defId: string | null,
  type: PrimitiveType,
  mode: ValuesMode,
): Pick<BlockProperty, 'propertySourceTag' | 'propertyHasSource' | 'propertySetBy'> {
  if (defId === null) return { propertySourceTag: null, propertyHasSource: false, propertySetBy: null }
  const { hasSource, sourceTag } = sourceOf(ctx, defId, type, mode)
  const setBy = statement(ctx.db, 'SELECT set_by FROM property_definitions WHERE id = ?', { pluck: true }).get(defId)
  return { propertySourceTag: sourceTag, propertyHasSource: hasSource, propertySetBy: liveVariable(setBy, type) }
}

/**
 * Refuses a name another live field has, as a tag's rename refuses a tag's
 * (your answer of 2026-11-07): a row holds one field of a name, and a picker
 * can't tell two apart.
 */
function assertFieldNameFree(db: Database, name: string, except: string | null): void {
  const taken = db
    .prepare('SELECT 1 FROM property_definitions d JOIN blocks b ON b.id = d.id WHERE b.content = ? AND d.id IS NOT ? AND d.id NOT IN (SELECT block_id FROM trash)')
    .get(name, except)
  if (taken !== undefined) throw AppError.invalidInput(`A field named “${name}” exists.`)
}

export function createPropertyDefinition(
  ctx: Ctx,
  name: string,
  propType: string,
  multi: boolean,
): PropertyDefinition {
  const { db } = ctx
  assertFieldNameFree(db, name, null)
  const now = nowMs()
  const defId = newBlockId(now)
  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  ).run(defId, name, now, now)
  const placementId = randomUUID()
  const pos = positionAfterLast(db, PROPERTIES_BLOCK_ID)
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(placementId, defId, PROPERTIES_BLOCK_ID, pos, now)
  db.prepare(
    'INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run(defId, propType, multi ? 1 : 0, now, now)
  ctx.requestOrgSync()
  return {
    id: defId,
    name,
    type: propType as PrimitiveType,
    multi,
    // A new property accepts anything and offers what has been used before.
    // Constraining is a choice the user makes afterwards.
    valuesMode: 'freeform',
    suggestSaved: true,
    defaultValue: null,
    setBy: null,
    inverseName: null,
    partOf: false,
    fromParent: false,
    onTags: [],
    tagSettings: [],
    sourceTag: null,
    hasSource: false,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * The system variable a definition shows live, when it is one a field of
 * its type can show (docs/plans/system-variables.md); null otherwise.
 */
function liveVariable(raw: unknown, type: PrimitiveType): SystemVariableId | null {
  return liveVariablesFor(type).find(v => v.id === raw)?.id ?? null
}

/**
 * Change some of a definition's fields.
 *
 * A patch, not a full replacement: a caller that only wants to set the type
 * would otherwise have to resend `valuesMode` and `suggestSaved`, and any
 * caller that forgot would silently reset a property's declaration. The
 * chips each touch one field.
 */
export function updatePropertyDefinition(
  ctx: Ctx,
  id: string,
  patch: PropertyDefinitionPatch,
): PropertyDefinition {
  const { db } = ctx
  const now = nowMs()
  const before = getPropertyDefinition(ctx, id)
  const name = patch.name ?? before.name
  if (name !== before.name) assertFieldNameFree(db, name, id)
  const propType = patch.type ?? before.type
  const valuesMode = patch.valuesMode ?? before.valuesMode
  const suggestSaved = patch.suggestSaved ?? before.suggestSaved
  const defaultValue = patch.defaultValue !== undefined ? patch.defaultValue : before.defaultValue
  const inverseName = patch.inverseName !== undefined ? (patch.inverseName?.trim() || null) : before.inverseName
  const partOf = patch.partOf ?? before.partOf
  const fromParent = patch.fromParent ?? before.fromParent
  // A variable that can't fill the type goes with the type: a Text field
  // isn't set by Block created.
  const setBy = liveVariable(patch.setBy !== undefined ? patch.setBy : before.setBy, propType as PrimitiveType)
  // A field a variable sets holds one value, and Multi hides while it does:
  // setting Set by turns it off, so the file says what the field does, and
  // the field turned back to You starts single (filed 2026-10-19).
  const multi = setBy !== null ? false : (patch.multi ?? (before.setBy !== null ? false : before.multi))

  // Capture the old key before overwriting it — saved searches name
  // properties by key, so a rename has to carry them along.
  const oldName = before.name
  db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(name, now, id)
  db.prepare(
    'UPDATE property_definitions SET type = ?, multi = ?, values_mode = ?, suggest_saved = ?, ' +
      'default_value = ?, set_by = ?, inverse_name = ?, part_of = ?, from_parent = ?, updated_at = ? WHERE id = ?',
  ).run(propType, multi ? 1 : 0, valuesMode, suggestSaved ? 1 : 0, defaultValue === '' ? null : defaultValue, setBy, inverseName, partOf ? 1 : 0, fromParent ? 1 : 0, now, id)
  // Declaring a property fixed is what brings its Options container into
  // being — but only on a type where a user-authored value list means
  // anything. `boolean` already defines its two values, and a `date` is
  // picked from the calendar.
  //
  // Going back to freeform, or retyping to one of those, leaves the container
  // alone: it holds real user blocks, so it stays and simply stops being
  // enforced. Coming back finds the list intact.
  if (valuesMode === 'fixed' && optionsApply(propType as PrimitiveType)) {
    ensureOptionsContainer(ctx, id, now)
  }
  // Update block_properties.key for all properties referencing this definition
  db.prepare(
    'UPDATE block_properties SET key = ?, updated_at = ? WHERE property_id = ?',
  ).run(name, now, id)
  // Saved searches store the property *key* rather than its UUID
  // (decision [130]), which buys a readable `:QUERY:` line at the cost of
  // an identity that moves when the user renames. Carry them along, the
  // same way the tag rename path does — otherwise every saved search
  // naming this property silently stops matching.
  if (oldName !== name) {
    rewriteSavedQueries(db, 'property', 'key', oldName, name, now)
  }
  ctx.requestOrgSync()
  return {
    id,
    name,
    type: propType as PrimitiveType,
    multi,
    valuesMode,
    suggestSaved,
    defaultValue: defaultValue === '' ? null : defaultValue,
    setBy,
    inverseName,
    partOf,
    fromParent,
    onTags: before.onTags,
    tagSettings: before.tagSettings,
    ...sourceOf(ctx, id, propType as PrimitiveType, valuesMode),
    createdAt: before.createdAt,
    updatedAt: now,
  }
}

/**
 * The `:KIND: options` child that holds a property's options, created once.
 *
 * Options live here and nowhere else. A definition's other children are
 * ordinary content, which is what stops the old inference — a definition
 * that gains a child is not thereby constrained.
 */
function ensureOptionsContainer(ctx: Ctx, defId: string, now: number): string {
  const { db } = ctx
  const existing = scalar<string>(
    db,
    'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? AND b.kind = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position ASC',
    [defId, OPTIONS_KIND],
  )
  if (existing !== undefined && existing !== null) return existing

  const containerId = newBlockId(now)
  db.prepare(
    'INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)',
  ).run(containerId, 'Options', OPTIONS_KIND, now, now)
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(randomUUID(), containerId, defId, positionAfterLast(db, defId), now)
  return containerId
}

/**
 * Rewrite a tag's bindings from what its `Fields` container now holds.
 *
 * This is what makes an outline operation a schema operation. The container's
 * child placements ARE the bindings — that is the shape the org file carries
 * — so dragging a definition in, dragging it out, reordering it or deleting
 * the row has to move `tag_properties` with it. Otherwise the index disagrees
 * with the file until the next launch silently corrects it.
 *
 * Idempotent, and safe to call for any parent: a parent that is not a Fields
 * container returns immediately. `required` is per-(tag, property) and lives
 * on the container's drawer, so it is carried across the rewrite by id.
 */
export function reconcileTagFields(ctx: Ctx, fieldsBlockId: string): void {
  const { db } = ctx
  const kind = scalar<string>(db, 'SELECT kind FROM blocks WHERE id = ?', [fieldsBlockId])
  if (kind !== FIELDS_KIND) return
  const tag = scalar<string>(
    db,
    'SELECT t.content FROM placements p JOIN blocks t ON t.id = p.parent_id WHERE p.block_id = ?',
    [fieldsBlockId],
  )
  if (tag === undefined || tag === null || tag === '') return
  // A tag in the trash, or its Fields, binds nothing, as a load reads it
  // (EA4): its bindings went with it, and a live tag of the same name keeps
  // its own.
  const trashed = scalar<number>(
    db,
    'SELECT EXISTS (SELECT 1 FROM trash WHERE block_id = ? OR block_id IN (SELECT parent_id FROM placements WHERE block_id = ?))',
    [fieldsBlockId, fieldsBlockId],
  )
  if (trashed === 1) return

  const bound = rawRows(
    db,
    'SELECT p.block_id FROM placements p ' +
      'WHERE p.parent_id = ? ' +
      '  AND p.block_id IN (SELECT id FROM property_definitions) ' +
      '  AND p.block_id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY p.position ASC',
    [fieldsBlockId],
  ).map(r => r[0] as string)

  const now = nowMs()
  const wasRequired = new Set(
    rawRows(db, 'SELECT property_id FROM tag_properties WHERE tag = ? AND required = 1', [
      tag,
    ]).map(r => r[0] as string),
  )
  db.prepare('DELETE FROM tag_properties WHERE tag = ?').run(tag)
  const insert = db.prepare(
    'INSERT OR IGNORE INTO tag_properties (tag, property_id, position, required, created_at) ' +
      'VALUES (?, ?, ?, ?, ?)',
  )
  // The blocks carrying the tag, or a tag that extends it, read the new
  // schema (./tag-fields.ts).
  bound.forEach((propertyId, i) => {
    insert.run(tag, propertyId, i, wasRequired.has(propertyId) ? 1 : 0, now)
  })
}

/**
 * A row typed inside a tag's `Fields` container becomes a field.
 *
 * This is how a tag gains a property now that the bespoke tag page is gone:
 * you type a name in the outline, exactly as you would add any other block,
 * and the row resolves to a property definition bound to the tag. No draft
 * row, no autocomplete panel, no "+ Add property" button — the outline
 * operation IS the schema operation.
 *
 * The typed block is a placeholder: it is replaced by a `ref:` clone of the
 * definition (found by name, created if new) and then trashed, so the
 * container ends up holding the same thing it would have held if the
 * definition had been dragged in. Returns the definition's id, or null when
 * there was nothing to do.
 */
export function bindTypedFieldRow(
  ctx: Ctx,
  blockId: string,
  /**
   * The definition to bind, when the user picked one from the Fields picker.
   * Skips the by-name lookup; the row's own text does not matter then, and
   * may be empty (the picker opens on an empty row).
   */
  pickedDefId?: string | null,
): BoundFieldRow | null {
  const { db } = ctx
  const name = (scalar<string>(db, 'SELECT content FROM blocks WHERE id = ?', [blockId]) ?? '').trim()
  const picked = pickedDefId ?? null
  if (name === '' && picked === null) return null
  // Already a definition (dragged in, or renamed in place) — nothing to
  // resolve, but the tag's column order may have changed.
  const isDef = scalar<number>(
    db,
    'SELECT EXISTS(SELECT 1 FROM property_definitions WHERE id = ?)',
    [blockId],
  )
  const fieldsParents = fieldsParentsOfBlock(ctx, blockId)
  if (fieldsParents.length === 0) return null
  if (isDef) {
    for (const fields of fieldsParents) reconcileTagFields(ctx, fields)
    return { defId: blockId, placeholderId: blockId, defWasCreated: false, replacements: [] }
  }

  const now = nowMs()
  // A row whose whole content is a link (an @-mention, a pasted [[link]])
  // names a block by id. When that block is a definition, bind it; minting
  // a new property named after the link markup is what used to happen.
  // When it is anything else there is no field to bind, and the row is left
  // to the ordinary sole-link → clone conversion.
  const linked = picked ?? soleLinkTarget(name)
  let defId: string
  let defExisted: boolean
  if (linked !== null) {
    const linkedIsLiveDef =
      scalar<number>(
        db,
        'SELECT EXISTS(SELECT 1 FROM property_definitions WHERE id = ? ' +
          'AND id NOT IN (SELECT block_id FROM trash))',
        [linked],
      ) === 1
    if (!linkedIsLiveDef) return null
    defId = linked
    defExisted = true
  } else {
    // Whether the definition already existed decides whether undo should
    // trash it. Asked before the call, because afterwards it exists either
    // way. Same trash rule as the lookup it predicts.
    defExisted =
      scalar<number>(
        db,
        'SELECT EXISTS(SELECT 1 FROM property_definitions pd CROSS JOIN blocks b ON b.id = pd.id ' +
          'WHERE b.content = ? AND pd.id NOT IN (SELECT block_id FROM trash))',
        [name],
      ) === 1
    defId = findOrCreatePropertyDefinition(db, name, now, null)
  }
  const replacements: BoundFieldRow['replacements'] = []
  for (const fields of fieldsParents) {
    const position =
      scalar<string>(db, 'SELECT position FROM placements WHERE block_id = ? AND parent_id = ?', [
        blockId,
        fields,
      ]) ?? indexToKey(0)
    // Replace the placeholder placement rather than repointing it. The
    // serializer picks the EARLIEST-inserted placement as the one that
    // renders full content, and the placeholder's row predates the
    // definition's placement under the Properties anchor — so an UPDATE
    // would leave the definition rendering in full under the tag and as a
    // link under Properties, which is backwards, and duplicated once the
    // Properties anchor synthesises it too.
    const placeholderPlacementId =
      scalar<string>(db, 'SELECT id FROM placements WHERE block_id = ? AND parent_id = ?', [
        blockId,
        fields,
      ]) ?? null
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(blockId, fields)
    const createdPlacementId = randomUUID()
    db.prepare(
      'INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at, is_reference) ' +
        'VALUES (?, ?, ?, ?, ?, 1)',
    ).run(createdPlacementId, defId, fields, position, now)
    replacements.push({ fieldsId: fields, position, placeholderPlacementId, createdPlacementId })
  }
  // The placeholder has served its purpose. Trash it only when nothing else
  // holds it — the user may have typed into a block that lives elsewhere too.
  const remaining =
    scalar<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', [blockId]) ?? 0
  const placeholderTrashed = remaining === 0
  if (placeholderTrashed) {
    db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(blockId, now)
  }
  for (const fields of fieldsParents) reconcileTagFields(ctx, fields)
  ctx.requestOrgSync()
  return { defId, placeholderId: blockId, defWasCreated: !defExisted, replacements, placeholderTrashed }
}

/**
 * What the Fields picker lists for `tag` while the user types `query`.
 *
 * Ranked for the question the user is asking — "which property is this?":
 *   1. definitions holding a value on blocks carrying the tag, most blocks
 *      first — the strongest hint a property belongs to the tag;
 *   2. the rest, names starting with the query before names containing it,
 *      then alphabetical;
 *   3. definitions the tag already binds, last, flagged so the picker shows
 *      them greyed.
 * Trashed and nameless definitions never appear. The list is capped at
 * `FIELD_CANDIDATE_LIMIT`; `exactMatch` is decided over every definition,
 * so the cap can never make an existing name look free.
 */
const FIELD_CANDIDATE_LIMIT = 8
/** Ad-hoc keys are listed beside, and never crowd out, the definitions. */
const ADHOC_CANDIDATE_LIMIT = 3

/**
 * `bt` is one of a tag's blocks: it carries the tag, or a tag that extends it
 * (T7). Binds the tag's name twice.
 */
const TAG_AT_OR_BELOW_SQL = '(bt.tag = ? OR bt.tag IN (SELECT tag FROM tag_lineage WHERE ancestor = ?))'

export function searchFieldCandidates(ctx: Ctx, tag: string, query: string): FieldCandidates {
  const { db } = ctx
  const q = query.trim().toLowerCase()
  const defs = getPropertyDefinitions(ctx).filter(d => d.name.trim() !== '')
  const usage = new Map(
    rawRows(
      db,
      'SELECT bp.property_id, COUNT(DISTINCT bp.block_id) FROM block_properties bp ' +
        'JOIN block_tags bt ON bt.block_id = bp.block_id ' +
        `WHERE ${TAG_AT_OR_BELOW_SQL} AND bp.property_id IS NOT NULL ` +
        'AND bp.block_id NOT IN (SELECT block_id FROM trash) ' +
        `AND bp.id IN (${FILLED_PROPERTY_ROW_IDS_SQL}) ` +
        'GROUP BY bp.property_id',
      [tag, tag],
    ).map(r => [r[0] as string, r[1] as number] as const),
  )
  const bound = new Set(
    rawRows(db, 'SELECT property_id FROM tag_properties WHERE tag = ?', [tag]).map(r => r[0] as string),
  )
  const exactMatch = q !== '' && defs.some(d => d.name.trim().toLowerCase() === q)

  // A name by the search rule (S5): every typed word a beginning of one of
  // its words, accents and case aside; a name named from what was typed
  // first among equals. By the match alone: the picker makes what was typed.
  const typed = typedWords(query)
  const matchOf = (name: string) => (typed.words.length === 0 ? WordMatch.Exactly : wordMatchOf(searchWords(name), typed))
  const rank = (d: PropertyDefinition, match: WordMatch): [number, number, number, string] => {
    const name = d.name.toLowerCase()
    return [
      bound.has(d.id) ? 2 : (usage.get(d.id) ?? 0) > 0 ? 0 : 1,
      -(usage.get(d.id) ?? 0),
      match <= WordMatch.NamedFrom ? 0 : 1,
      name,
    ]
  }
  const candidates = defs
    .map(d => ({ d, match: matchOf(d.name) }))
    .filter((m): m is { d: PropertyDefinition; match: WordMatch } => m.match !== null)
    .map(({ d, match }) => ({ d, key: rank(d, match) }))
    .sort((a, b) => {
      for (let i = 0; i < 4; i++) {
        const x = a.key[i]!
        const y = b.key[i]!
        if (x < y) return -1
        if (x > y) return 1
      }
      return 0
    })
    .slice(0, FIELD_CANDIDATE_LIMIT)
    .map(({ d }) => ({ definition: d, usageCount: usage.get(d.id) ?? 0, bound: bound.has(d.id) }))

  // Keys the tag's blocks hold values under with no definition behind them.
  // A key named exactly like a definition is left out: that definition is
  // in the list already, and it is what promoting the key would link to.
  const defNames = new Set(defs.map(d => d.name.trim().toLowerCase()))
  const adhocKeys = rawRows(
    db,
    'SELECT bp.key, COUNT(DISTINCT bp.block_id) AS n FROM block_properties bp ' +
      'JOIN block_tags bt ON bt.block_id = bp.block_id ' +
      `WHERE ${TAG_AT_OR_BELOW_SQL} AND bp.property_id IS NULL ` +
      'AND bp.block_id NOT IN (SELECT block_id FROM trash) ' +
      `AND bp.id IN (${FILLED_PROPERTY_ROW_IDS_SQL}) ` +
      'GROUP BY bp.key ORDER BY n DESC, bp.key ASC',
    [tag, tag],
  )
    .map(r => ({ key: r[0] as string, usageCount: r[1] as number }))
    .filter(k => !defNames.has(k.key.trim().toLowerCase()))
    .filter(k => matchOf(k.key) !== null)
    .slice(0, ADHOC_CANDIDATE_LIMIT)
  return { candidates, adhocKeys, exactMatch: exactMatch || adhocKeys.some(k => k.key.trim().toLowerCase() === q) }
}

/**
 * Undo a `bindTypedFieldRow`: put the typed row back as it was.
 *
 * Its own function rather than a batch of `removePlacement` /
 * `createPlacement` commands, because those are not id-stable — the store's
 * `removePlacement` undo calls `createPlacement`, which mints a FRESH
 * placement id, so a following redo removes by an id that no longer exists.
 * The receipt names the original ids, and this restores them, so the cycle
 * survives any number of undo/redo passes.
 */
export function unbindTypedFieldRow(ctx: Ctx, bound: BoundFieldRow): void {
  const { db } = ctx
  const now = nowMs()

  if (bound.placeholderTrashed) {
    db.prepare('DELETE FROM trash WHERE block_id = ?').run(bound.placeholderId)
  }
  for (const r of bound.replacements) {
    db.prepare('DELETE FROM placements WHERE id = ?').run(r.createdPlacementId)
    if (r.placeholderPlacementId !== null) {
      db.prepare(
        'INSERT OR REPLACE INTO placements (id, block_id, parent_id, position, created_at) ' +
          'VALUES (?, ?, ?, ?, ?)',
      ).run(r.placeholderPlacementId, bound.placeholderId, r.fieldsId, r.position, now)
    }
  }
  // A definition this bind minted has no reason to outlive it. One that
  // already existed is someone else's, and stays.
  if (bound.defWasCreated) {
    db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(
      bound.defId,
      now,
    )
  }
  for (const r of bound.replacements) reconcileTagFields(ctx, r.fieldsId)
  ctx.requestOrgSync()
}

/** The `Fields` container a placement sits in, if it sits in one. */
export function fieldsParentOfPlacement(ctx: Ctx, placementId: string): string | null {
  return (
    scalar<string>(
      ctx.db,
      'SELECT p.parent_id FROM placements p JOIN blocks b ON b.id = p.parent_id ' +
        'WHERE p.id = ? AND b.kind = ?',
      [placementId, FIELDS_KIND],
    ) ?? null
  )
}

/** Every `Fields` container currently holding `blockId`. */
export function fieldsParentsOfBlock(ctx: Ctx, blockId: string): string[] {
  return rawRows(
    ctx.db,
    'SELECT p.parent_id FROM placements p JOIN blocks b ON b.id = p.parent_id ' +
      'WHERE p.block_id = ? AND b.kind = ?',
    [blockId, FIELDS_KIND],
  ).map(r => r[0] as string)
}

/** The definition's `Options` container, or null while it is freeform. */
export function getOptionsContainer(ctx: Ctx, defId: string): string | null {
  return (
    scalar<string>(
      ctx.db,
      'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.kind = ? ' +
        'AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position ASC',
      [defId, OPTIONS_KIND],
    ) ?? null
  )
}

export function deletePropertyDefinition(ctx: Ctx, id: string): void {
  const now = nowMs()
  // Trash the block (cascades to property_definitions and tag_properties via FK)
  ctx.db
    .prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
    .run(id, now)
  ctx.requestOrgSync()
}

export function getPropertyDefinitions(ctx: Ctx): PropertyDefinition[] {
  const byField = tagSettingsByField(ctx.db)
  const rows = rawRows(
    ctx.db,
    'SELECT pd.id, b.content, pd.type, pd.multi, pd.values_mode, pd.suggest_saved, ' +
      'pd.created_at, pd.updated_at, pd.default_value, pd.set_by, pd.inverse_name, pd.part_of, pd.from_parent, ' +
      `(SELECT json_group_array(tag) FROM (SELECT tag FROM tag_properties WHERE property_id = pd.id ORDER BY tag)) ` +
      'FROM property_definitions pd ' +
      'CROSS JOIN blocks b ON b.id = pd.id ' +
      'WHERE b.id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY pd.created_at ASC',
    [],
  )
  return rows.map((row) => {
    const declaration = readDeclaration(row, 4)
    return {
      id: row[0] as string,
      name: row[1] as string,
      type: row[2] as PrimitiveType,
      multi: (row[3] as number) !== 0,
      ...declaration,
      ...sourceOf(ctx, row[0] as string, row[2] as PrimitiveType, declaration.valuesMode),
      defaultValue: (row[8] as string | null) ?? null,
      setBy: liveVariable(row[9], row[2] as PrimitiveType),
      inverseName: (row[10] as string | null) ?? null,
      partOf: (row[11] as number) !== 0,
      fromParent: (row[12] as number) !== 0,
      onTags: JSON.parse(row[13] as string) as string[],
      tagSettings: byField.get(row[0] as string) ?? [],
      createdAt: row[6] as number,
      updatedAt: row[7] as number,
    }
  })
}

export function getPropertyDefinition(ctx: Ctx, id: string): PropertyDefinition {
  const row = rawRows(
    ctx.db,
    'SELECT pd.id, b.content, pd.type, pd.multi, pd.values_mode, pd.suggest_saved, ' +
      'pd.created_at, pd.updated_at, pd.default_value, pd.set_by, pd.inverse_name, pd.part_of, pd.from_parent, ' +
      `(SELECT json_group_array(tag) FROM (SELECT tag FROM tag_properties WHERE property_id = pd.id ORDER BY tag)) ` +
      'FROM property_definitions pd ' +
      'CROSS JOIN blocks b ON b.id = pd.id ' +
      'WHERE pd.id = ?',
    [id],
  )[0]
  if (row === undefined) {
    throw AppError.notFound(id)
  }
  const declaration = readDeclaration(row, 4)
  return {
    id: row[0] as string,
    name: row[1] as string,
    type: row[2] as PrimitiveType,
    multi: (row[3] as number) !== 0,
    ...declaration,
    ...sourceOf(ctx, id, row[2] as PrimitiveType, declaration.valuesMode),
    defaultValue: (row[8] as string | null) ?? null,
    setBy: liveVariable(row[9], row[2] as PrimitiveType),
    inverseName: (row[10] as string | null) ?? null,
    partOf: (row[11] as number) !== 0,
    fromParent: (row[12] as number) !== 0,
    onTags: JSON.parse(row[13] as string) as string[],
    tagSettings: tagSettingsByField(ctx.db, id).get(id) ?? [],
    createdAt: row[6] as number,
    updatedAt: row[7] as number,
  }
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


/**
 * Where a block came from, after a text edit (docs/plans/mcp-and-api.md, F6):
 * your first edit of a block from elsewhere adds `, edited` to its origin
 * and takes away an app's mark; an app's edit of a block it didn't make
 * marks it as changed by it, until your next edit.
 */
function markTextEdit(ctx: Ctx, id: string): void {
  const row = ctx.db.prepare('SELECT origin, changed_by FROM blocks WHERE id = ?').get(id) as { origin: string | null; changed_by: string | null } | undefined
  if (row === undefined) return
  if (ctx.actor !== undefined) {
    const own = row.origin !== null && row.origin.replace(/, edited$/, '') === `mcp ${ctx.actor}`
    if (!own && row.changed_by !== ctx.actor) ctx.db.prepare('UPDATE blocks SET changed_by = ? WHERE id = ?').run(ctx.actor, id)
    return
  }
  const origin = row.origin !== null && !row.origin.endsWith(', edited') ? `${row.origin}, edited` : row.origin
  if (origin !== row.origin || row.changed_by !== null) ctx.db.prepare('UPDATE blocks SET origin = ?, changed_by = NULL WHERE id = ?').run(origin, id)
}
