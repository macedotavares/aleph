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
import type {
  AddedTag,
  AncestorEntry,
  Block,
  BlockProperty,
  BlockTag,
  BlockWithPlacement,
  CalendarMonth,
  CalendarPath,
  CalendarYear,
  MissingRequiredProp,
  Placement,
  PrimitiveType,
  PropertyDefinition,
  PropertyDefinitionPatch,
  PropertySource,
  PropertyValue,
  ValuesMode,
  ReferenceEntry,
  TagSchemaProperty,
  TagUsage,
  DeletedTag,
  BoundFieldRow,
  FieldCandidates,
  TaskState,
  TaskBoxChange,
  TaskStateChange,
} from '@aleph/shared'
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
import { ANCHOR_BLOCK_IDS, MONTH_NAMES, canonicalTagName, formatOrgLink, optionsApply } from '@aleph/shared'
import { AppError, nowMs, type Ctx } from './context.js'
import { FILLED_PROPERTY_ROW_IDS_SQL } from './filled-values.js'
import { canonicalizeContentLinks, resolveCanonicalTarget, soleLinkTarget } from './canonical.js'
import {
  batchCountBlockMentions,
  batchLibraryFiled,
  batchTaggedCounts,
  batchUnlistedPlacements,
  buildAncestorPaths,
  countBlockMentions,
  stripOrgLinks,
} from './placements.js'
import { isSchemaBlock } from './schema-blocks.js'
import { calendarPosition, isCalendarBlock } from './calendar-blocks.js'
import { assertNotIntoLibrary, fileInLibrary, reconcileLibraryFiling } from './library-filing.js'
import { assertDefinitionNameFree, ensureDefinitionRow } from './properties-anchor.js'
import { positionAfterLast, positionBeforeFirst } from './positions.js'
import { routeUnderTag } from './tag-containers.js'
import { ensureTagColors } from './tag-colors.js'
import { blocksAtOrBelow, extendedBy, inheritedTagFields, lineageOf, requiredFieldIds, tagsAtOrBelow } from './tag-lineage.js'
import { reconcileBlockFields } from './tag-fields.js'
import {
  applyBoxToFields,
  makesTaskNow,
  reconcileBoxes,
  syncBoxFromFieldRow,
  syncBoxesFromValueBlock,
  writeBox,
} from './tag-tasks.js'
import { setSourceTag, sourceOf } from './search-result-sources.js'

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
function findTagBlock(ctx: Ctx, tag: string): string | null {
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
  const blockId = randomUUID()
  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  ).run(blockId, tag, now, now)
  const placementId = randomUUID()
  const pos = positionAfterLast(db, TAGS_BLOCK_ID)
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(placementId, blockId, TAGS_BLOCK_ID, pos, now)
  // A tag takes its colour when it comes to exist (docs/plans/tag-colours.md).
  ensureTagColors(db)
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
  const children = rawRows(
    db,
    'SELECT b.id, b.content, p.position ' +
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
    const newBlockId = randomUUID()
    statement(
      db,
      'INSERT INTO blocks (id, content, type, template_tag, template_source_id, created_at, updated_at) ' +
        'VALUES (?, ?, NULL, ?, ?, ?, ?)',
    ).run(newBlockId, content, templateTag, srcChildId, now, now)
    const newPlacementId = randomUUID()
    statement(
      db,
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(newPlacementId, newBlockId, targetBlockId, position, now)
    deepCopySubtree(ctx, srcChildId, newBlockId, now, templateTag)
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
 * Make every block tagged with `tag` carry a copy of the current
 * template subtree under the tag block. Existing copies are preserved
 * (matched by `template_source_id`); only missing pieces are added.
 * This is the broadcast counterpart to `cascadeTrashTemplateCopies`:
 * when the user authors new template content, every existing tagged
 * block picks it up automatically.
 */
export function syncTagTemplate(ctx: Ctx, tag: string, now: number): void {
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
  for (const tagged of blocksAtOrBelow(db, tag)) {
    ensureTemplateSeeded(ctx, sourceParent, tagged, tag, now)
    promoteTemplateChildrenToTop(ctx, tagged)
  }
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
  const id = randomUUID()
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
 * Recursive worker for `syncTagTemplate`. Walks the source subtree rooted at
 * `sourceParent` and ensures the structure is mirrored under `targetParent`.
 * For every source child, either reuses an existing copy (matched by
 * `template_source_id`) or creates a new copy at the matching position.
 * Recurses so nested template additions also seed.
 */
function ensureTemplateSeeded(
  ctx: Ctx,
  sourceParent: string,
  targetParent: string,
  tag: string,
  now: number,
): void {
  const { db } = ctx
  // Skip empty-content sources: they're typically abandoned
  // drafts (user clicked + in the template outliner, didn't
  // follow through with typing). Cloning them onto every tagged
  // block produces blank rows the user can't easily attribute
  // back to the tag config. A genuinely-empty intentional
  // template item is rare — when it appears, the user can use
  // a single space or a placeholder character to re-enable
  // seeding.
  const sourceChildren = rawRows(
    db,
    'SELECT b.id, b.content, p.position ' +
      'FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'AND b.id NOT IN (SELECT id FROM property_definitions) ' +
      // A system container is structure, never content. This is the second
      // lock on the same door as the caller's: whatever parent is passed in,
      // `Fields`, `Template` and `Options` are not things to clone onto a
      // tagged block.
      'AND (b.kind IS NULL OR b.kind NOT IN (?, ?, ?)) ' +
      "AND b.content != '' " +
      'ORDER BY p.position ASC',
    [sourceParent, FIELDS_KIND, TEMPLATE_KIND, OPTIONS_KIND],
  )
  for (const child of sourceChildren) {
    const srcChildId = child[0] as string
    const content = child[1] as string
    const position = child[2] as string
    // Existing copy under targetParent? Match by template_source_id.
    const existingCopy = scalar<string>(
      db,
      'SELECT b.id FROM blocks b ' +
        'JOIN placements p ON p.block_id = b.id ' +
        'WHERE p.parent_id = ? AND b.template_source_id = ? ' +
        'AND b.id NOT IN (SELECT block_id FROM trash) ' +
        'LIMIT 1',
      [targetParent, srcChildId],
    )
    let targetChildId: string
    if (existingCopy !== undefined && existingCopy !== null) {
      // Repair: copies left empty by an earlier seeding pass
      // (when the source was created with empty content and
      // the user typed the name afterwards) get backfilled
      // here. Bounded to "copy is empty AND source is not"
      // so user-authored content is never overwritten.
      if (content !== '') {
        statement(db, 'UPDATE blocks SET content = ?, updated_at = ? ' + "WHERE id = ? AND content = ''").run(
          content,
          now,
          existingCopy,
        )
      }
      targetChildId = existingCopy
    } else {
      const newId = randomUUID()
      statement(
        db,
        'INSERT INTO blocks (id, content, type, template_tag, template_source_id, created_at, updated_at) ' +
          'VALUES (?, ?, NULL, ?, ?, ?, ?)',
      ).run(newId, content, tag, srcChildId, now, now)
      const newPlacementId = randomUUID()
      statement(db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at) ' + 'VALUES (?, ?, ?, ?, ?)').run(
        newPlacementId,
        newId,
        targetParent,
        position,
        now,
      )
      targetChildId = newId
    }
    ensureTemplateSeeded(ctx, srcChildId, targetChildId, tag, now)
  }
}

/**
 * Resequence every direct child of `targetBlockId` so that all blocks
 * carrying a `template_tag` come first (in their existing relative order),
 * followed by everything else (also in existing relative order). Positions
 * are reassigned with `indexToKey(0), indexToKey(1), …` so the resulting
 * keys stay valid for the fractional-indexing library the renderer uses.
 * Called from `addTag` after seeding the template so the freshly-copied
 * children appear at the top regardless of the target's pre-existing
 * children.
 */
function promoteTemplateChildrenToTop(ctx: Ctx, targetBlockId: string): void {
  const { db } = ctx
  const rows = rawRows(
    db,
    'SELECT p.id, p.position, b.template_tag ' +
      'FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY p.position ASC',
    [targetBlockId],
  )
  const templated: string[] = []
  const normal: string[] = []
  for (const row of rows) {
    const placementId = row[0] as string
    const templateTag = row[2] as string | null
    if (templateTag !== null) {
      templated.push(placementId)
    } else {
      normal.push(placementId)
    }
  }
  const ordered = [...templated, ...normal]
  const update = statement(db, 'UPDATE placements SET position = ? WHERE id = ?')
  ordered.forEach((placementId, idx) => {
    update.run(indexToKey(idx), placementId)
  })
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
    deepCopySubtree(ctx, template, blockId, now, source)
    seeded.push(...copiesOf(source))
  }
  if (seeded.length > 0) promoteTemplateChildrenToTop(ctx, blockId)
  return seeded
}

/**
 * Give `tag`, and every tag below it, a `Fields` container when it inherits
 * fields and has none (T7): its page lists the inherited fields there, at the
 * top. A container is made when there is something to put in it, and an
 * inherited field is something. The loader's pass 3b follows the same rule.
 */
export function ensureInheritedFieldsContainers(ctx: Ctx, tag: string, now: number): void {
  const { db } = ctx
  for (const t of tagsAtOrBelow(db, tag)) {
    const tagBlockId = findTagBlock(ctx, t)
    if (tagBlockId === null || getTagContainer(ctx, tagBlockId, FIELDS_KIND) !== null) continue
    if (inheritedTagFields(db, t).length > 0) ensureTagContainer(ctx, tagBlockId, FIELDS_KIND, now)
  }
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

/**
 * Tag a block, seeding the tag's fields and Template onto it. The receipt
 * names what else the call made, so its undo can take that away too.
 */
export function addTag(ctx: Ctx, blockId: string, tag: string): AddedTag {
  const { db } = ctx
  const now = nowMs()
  const wasTask = makesTaskNow(db, [blockId])
  db.prepare(
    'INSERT OR REPLACE INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)',
  ).run(blockId, tag, now)
  // The tag's fields, its own and those it inherits (T7), as empty rows.
  reconcileBlockFields(db, [blockId], now)
  // A tag that makes tasks gives the block its box (T9).
  reconcileBoxes(db, wasTask, now)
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
  const seeded = seedLineageTemplates(ctx, blockId, tag, now)
  // A tag files the block in the Library (./library-filing.ts).
  reconcileLibraryFiling(ctx, blockId)
  ctx.requestOrgSync()
  return { tagBlockCreated: hadTagBlock ? null : tagBlockId, seeded }
}

export function removeTag(ctx: Ctx, blockId: string, tag: string): TaskBoxChange[] {
  const { db } = ctx
  const now = nowMs()
  const wasTask = makesTaskNow(db, [blockId])
  db.prepare('DELETE FROM block_tags WHERE block_id = ? AND tag = ?').run(blockId, tag)
  // Its fields go, empty ones entirely, unless another tag of the block
  // binds them too, directly or through a tag it extends.
  reconcileBlockFields(db, [blockId], now)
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
 * Rename `oldName` to `newName` everywhere a tag string appears: on
 * `block_tags`, on `tag_properties` (preserving the schema binding), and
 * inside any `block_search_queries.query_json` that references the tag in a
 * `kind: "tag"` filter node. Bumps `updated_at` on every block touched so
 * the org-sync watcher rewrites the file with the new tag names. Rejects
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

  // Block-tag membership.
  db.prepare('UPDATE block_tags SET tag = ? WHERE tag = ?').run(newName, oldName)

  // The tag block itself, when it still carries the old name. Renaming the
  // row in the Tags outline has already saved the new one by the time this
  // runs; undo arrives with the block still named `newName`'s inverse.
  const tagBlocks = db
    .prepare(
      'UPDATE blocks SET content = ?, updated_at = ? WHERE content = ? AND id IN ' +
        '(SELECT block_id FROM placements WHERE parent_id = ?)',
    )
    .run(newName, now, oldName, TAGS_BLOCK_ID).changes
  // A blank Tags row named this way is a tag that just came to exist
  // (docs/plans/tag-colours.md); a tag with a colour keeps it.
  if (tagBlocks > 0) ensureTagColors(db)

  // Template copies are marked with the tag's name; left alone, the next
  // template sync would not recognise them and seed a second set.
  db.prepare('UPDATE blocks SET template_tag = ? WHERE template_tag = ?').run(newName, oldName)

  // Schema binding.
  db.prepare('UPDATE tag_properties SET tag = ? WHERE tag = ?').run(newName, oldName)

  // Search-node queries: rewrite tag-kind filter nodes naming the old tag,
  // in the legacy single `tag` and in the `tags` list.
  rewriteSavedQueries(db, 'tag', 'tag', oldName, newName, now)
  rewriteSavedQueries(db, 'tag', 'tags', oldName, newName, now)

  // Bump every block now carrying the renamed tag so the org rewriter
  // emits the new heading-tag string.
  db.prepare(
    'UPDATE blocks SET updated_at = ? ' +
      'WHERE id IN (SELECT block_id FROM block_tags WHERE tag = ?)',
  ).run(now, newName)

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
    if (filterNamesField(parsed, 'tag', 'tag', tag) || filterNamesField(parsed, 'tag', 'tags', tag)) {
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
 * stops claiming to come from a schema — the same `'trashed'` source
 * `removeTagProperty` uses for exactly this state, so there is one
 * vocabulary for "orphaned from schema" rather than two. A property with no
 * value is noise once its schema is gone, and goes.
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
  const { db } = ctx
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
  // Read before the tag goes: its carriers, and the blocks of every tag that
  // extends it (T7), which lose what they inherited from it. The links stay
  // in `tag_extends` while the tag is trashed, so an undo brings them back;
  // the writer leaves a trashed parent out of the file.
  const affected = blocksAtOrBelow(db, tag)
  const wasTask = makesTaskNow(db, affected)

  db.prepare('DELETE FROM tag_properties WHERE tag = ?').run(tag)
  db.prepare('DELETE FROM block_tags WHERE tag = ?').run(tag)
  // Every former carrier is filed on the rule's other terms now.
  reconcileLibraryFiling(ctx, ...carriers)

  // The tag block and everything under it — `Fields`, `Template`, and the
  // binding rows inside them. Trashing only the root would leave their
  // placements pointing at a trashed parent: invisible in the org file,
  // because the serializer walks down from Root and never reaches them, but
  // still sitting in SQLite until the next full load drops them.
  if (tagBlockId !== null) {
    const frontier = [tagBlockId]
    const seen = new Set<string>()
    for (;;) {
      const id = frontier.pop()
      if (id === undefined) break
      if (seen.has(id)) continue
      seen.add(id)
      const children = db
        .prepare('SELECT block_id FROM placements WHERE parent_id = ?')
        .pluck()
        .all(id) as string[]
      frontier.push(...children)
    }
    const insertTrash = db.prepare(
      'INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)',
    )
    for (const id of seen) insertTrash.run(id, now)
  }

  // Per-block rows the schema seeded. Valueless ones go; valued ones stay and
  // stop claiming a schema. A block holding the same definition through
  // ANOTHER tag keeps its row.
  reconcileBlockFields(db, affected, now)
  // The boxes the tag gave go, unless another tag makes the block a task (T9).
  const tasks = { before: null, after: null, ...reconcileBoxes(db, wasTask, now) }

  // Every former carrier is rewritten without its `:tag:` marker.
  if (carriers.length > 0) {
    const holders = carriers.map(() => '?').join(',')
    db.prepare(`UPDATE blocks SET updated_at = ? WHERE id IN (${holders})`).run(now, ...carriers)
  }

  ctx.requestOrgSync()
  return { carriers, bindings, tagBlockId, tasks }
}

/**
 * Recursively walk a saved filter's JSON, rewriting any node of the given
 * `kind` whose `field` equals `old` so that it becomes `next`. Returns true
 * if at least one node was rewritten.
 *
 * Used for both identities a query can name by string:
 *   - `{"kind":"tag","tags":["<name>",…]}` — tag rename; a list field is
 *     rewritten entry by entry, and the legacy `"tag":"<name>"` too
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
                b.kind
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
  return {
    block: {
      id: row[0] as string,
      content: row[1] as string,
      type: row[2] as PrimitiveType | null,
      kind: row[12] as Block['kind'],
      createdAt: row[3] as number,
      updatedAt: row[4] as number,
    },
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

export function searchBlocks(ctx: Ctx, query: string): BlockWithPlacement[] {
  const { db } = ctx

  // Escape FTS5 special characters and add prefix matching
  const ftsQuery = `"${query.replace(/"/g, '""')}"*`
  const tagPattern = `%${query}%`

  const rows = rawRows(
    db,
    `${SEARCH_ROW_SELECT}
         WHERE (
             b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?)
             OR EXISTS (
                 SELECT 1 FROM block_tags bt WHERE bt.block_id = b.id AND bt.tag LIKE ?
             )
         )
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY b.updated_at DESC
         LIMIT 20`,
    // The Rust bound ?1 = fts, ?2 = tag pattern, ?3 = Library; the ordering
    // clause's `?` comes first in the statement text, so the positional
    // arguments are re-ordered to match — the SQL itself is unchanged.
    [LIBRARY_BLOCK_ID, ftsQuery, tagPattern],
  )

  return decorateSearchItems(ctx, canonicalizeSearchHits(ctx, rows.map(toSearchItem)))
}

/**
 * The search rows of `ids`, in that order, drawn as `searchBlocks` draws
 * them: clones folded into their node, trashed blocks left out, tags and
 * path filled in. Cmd+F's two groups list their hits through it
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
  return decorateSearchItems(ctx, canonicalizeSearchHits(ctx, ordered))
}

/**
 * The blocks edited most recently, for a node picker with nothing typed yet:
 * the search node's node clause and `move to…` open on these. Live, placed
 * blocks with a name, drawn like a search hit; anchors, schema blocks and
 * calendar structure are left out.
 */
export function recentBlocks(ctx: Ctx, limit = 12): BlockWithPlacement[] {
  const { db } = ctx
  const rows = rawRows(
    db,
    `${SEARCH_ROW_SELECT}
         WHERE b.id NOT IN (SELECT block_id FROM trash)
         AND TRIM(b.content) <> ''
         AND p.parent_id IS NOT NULL
         ORDER BY b.updated_at DESC
         LIMIT ?`,
    // Over-fetched: the filters below drop some, and a wrapper collapses
    // into the block it links to.
    [LIBRARY_BLOCK_ID, limit * 4],
  )
  const items = canonicalizeSearchHits(ctx, rows.map(toSearchItem))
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
  const parentIds = items.map((i) => i.placement.parentId)
  const ancestorMap = buildAncestorPaths(ctx, parentIds)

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
    const pid = item.placement.parentId
    if (pid !== null && pid !== undefined) {
      const entries = ancestorMap.get(pid)
      if (entries !== undefined) {
        item.ancestors = [...entries]
      }
    }
  }
  return items
}

/**
 * One block as a row: its canonical placement (Library first, else the
 * oldest), decorated like a search hit. Null for a block that is gone or in
 * the trash. The search node's node clause renders its target through this
 * (O2b), as a real outline row.
 */
export function getBlockRow(ctx: Ctx, blockId: string): BlockWithPlacement | null {
  const rows = rawRows(
    ctx.db,
    `${SEARCH_ROW_SELECT}
         WHERE b.id = ? AND b.id NOT IN (SELECT block_id FROM trash)`,
    [LIBRARY_BLOCK_ID, blockId],
  )
  if (rows.length === 0) return null
  return decorateSearchItems(ctx, rows.map(toSearchItem))[0] ?? null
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
 * The places an edit to this block reaches: its renderings, less its Library
 * entry, which is the node's home and not a place the user put it
 * (docs/plans/library-home-clones.md, D3). Drives the "editing in N places"
 * warning, so a node with one place besides the Library doesn't warn.
 */
export function getPlaceCount(ctx: Ctx, id: string): number {
  return getRenderingCount(ctx, id) - batchLibraryFiled(ctx, [id]).size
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

export function getBlock(ctx: Ctx, id: string): Block {
  const row = rawRows(
    ctx.db,
    'SELECT id, content, type, created_at, updated_at, kind, note, task_state FROM blocks WHERE id = ?',
    [id],
  )[0]
  if (row === undefined) {
    throw AppError.notFound(id)
  }
  const block: Block = {
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as PrimitiveType | null,
    kind: row[5] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }
  const note = row[6] as string
  if (note !== '') block.note = note
  const task = row[7] as string | null
  if (task === 'todo' || task === 'done') block.task = task
  return block
}

/**
 * Set a block's note (O6): plain text, stored as the file will hold it
 * (`normalizeNote`), so the index and the org file agree. An empty note is
 * no note. A block with no placement is refused: it has no heading in the
 * file to carry one (an orphan value block's content lives on its drawer
 * line). docs/plans/o6-block-notes.md.
 */
export function setBlockNote(ctx: Ctx, id: string, note: string): string {
  const { db } = ctx
  const normalized = normalizeNote(note)
  const exists = scalar<number>(db, 'SELECT COUNT(*) FROM blocks WHERE id = ?', [id]) ?? 0
  if (exists === 0) throw AppError.notFound(id)
  const placed = scalar<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', [id]) ?? 0
  if (placed === 0 && normalized !== '') {
    throw AppError.invalidInput('a block with no place in the outline cannot hold a note')
  }
  db.prepare('UPDATE blocks SET note = ?, updated_at = ? WHERE id = ?').run(normalized, nowMs(), id)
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
export function setTaskState(ctx: Ctx, id: string, state: TaskState | null): TaskStateChange {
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
  const now = nowMs()
  const before = (db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id) as TaskState | null) ?? null
  writeBox(db, id, state, now)
  // A tick or an untick sets the fields a tag maps the box onto (T9);
  // taking the box off sets none.
  const fields = state !== null && state !== before ? applyBoxToFields(db, id, state, now) : []
  ctx.requestOrgSync()
  return { parents, fields }
}

export function createBlock(
  ctx: Ctx,
  content: string,
  blockType: string | null,
  requestedParentId: string | null,
  requestedPosition: string,
): BlockWithPlacement {
  const { db } = ctx

  // The Library files itself: new rows go to Home (./library-filing.ts).
  assertNotIntoLibrary(null, requestedParentId)

  // Reject direct children under calendar-managed blocks.
  // Only calendar commands (getOrCreateToday) may create year/month/day blocks.
  // Users may only create children under day blocks.
  if (requestedParentId !== null) {
    if (requestedParentId === DAYS_BLOCK_ID) {
      throw AppError.invalidInput(
        'Cannot create blocks directly under Calendar. Use the calendar to navigate to a day.',
      )
    }
    // Check if parent is a year or month block (child or grandchild of Calendar)
    const isYear =
      (scalar<number>(
        db,
        'SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?',
        [requestedParentId, DAYS_BLOCK_ID],
      ) ?? 0) > 0
    if (isYear) {
      throw AppError.invalidInput(
        'Cannot create blocks directly under a calendar year. Navigate to a specific day.',
      )
    }
    // Check if parent is a month block (grandchild of Calendar)
    const isMonth =
      (scalar<number>(
        db,
        'SELECT COUNT(*) FROM placements p1 ' +
          'JOIN placements p2 ON p2.block_id = p1.parent_id ' +
          'WHERE p1.block_id = ? AND p2.parent_id = ?',
        [requestedParentId, DAYS_BLOCK_ID],
      ) ?? 0) > 0
    if (isMonth) {
      throw AppError.invalidInput(
        'Cannot create blocks directly under a calendar month. Navigate to a specific day.',
      )
    }
  }

  // A named row created directly under a tag goes into its Template (C2,
  // ./tag-containers.ts). An empty one stays until the user names it.
  const routedParent = routeUnderTag(ctx, requestedParentId, { id: null, kind: null, content })
  const parentId = routedParent
  const position =
    routedParent === requestedParentId ? requestedPosition : positionAfterLast(db, routedParent as string)

  // A row created under Properties IS a definition (see
  // ./properties-anchor.ts). Checked before anything is written.
  const underProperties = parentId === PROPERTIES_BLOCK_ID
  if (underProperties) assertDefinitionNameFree(db, content, null)

  const now = nowMs()
  const blockId = randomUUID()
  const placementId = randomUUID()

  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run(blockId, content, blockType, now, now)
  if (underProperties) ensureDefinitionRow(db, blockId, now)

  // `parentId = null` means "orphan block, not placed in the tree" —
  // used for property-value blocks whose only existence is the prop@
  // reference in another block's drawer. Skip the placements insert in
  // that case; callers that want a tree node must pass a real parent.
  let placementCount = 0
  if (parentId !== null) {
    db.prepare(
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
      type: blockType as PrimitiveType | null,
      kind: null,
      createdAt: now,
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
): Block {
  const { db } = ctx
  const now = nowMs()

  // Every link in the incoming content has to name an identity, not a
  // rendering of one. The mention picker matches on content, and a wrapper's
  // content carries the canonical's label verbatim, so `@lara` offers the
  // canonical block and every wrapper of it as identical-looking rows. Left
  // alone, picking the wrong one lands here and is written straight to disk —
  // that is how ACME.org ended up with a "lara" whose two halves link to each
  // other and to no canonical at all. See ./canonical.ts.
  const linked = canonicalizeContentLinks(db, rawContent, id)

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
    soleTrimmed !== linked && soleLinkTarget(soleTrimmed) !== null ? soleTrimmed : linked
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
            'JOIN blocks b ON b.id = pd.id ' +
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

  // A blank Tags row just named is a tag that came to exist, and takes its
  // colour here (docs/plans/tag-colours.md).
  if (isTagRow > 0 && (priorContent ?? '').trim() === '' && content.trim() !== '') ensureTagColors(db)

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
      db.prepare(
        'UPDATE blocks SET content = ?, updated_at = ? ' +
          'WHERE template_source_id = ? AND content = ? ' +
          'AND id NOT IN (SELECT block_id FROM trash)',
      ).run(content, now, id, priorContent)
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
    // ensureTemplateSeeded — and when priorContent was already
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
    type: blockRow[2] as PrimitiveType | null,
    kind: blockRow[5] as Block['kind'],
    createdAt: blockRow[3] as number,
    updatedAt: blockRow[4] as number,
  }

  // Keep block_property_values.value in sync when this block is referenced.
  // Strip inline-link pills out of the content first: the value field is
  // the rendered LABEL of `[[id:VALUE_BLOCK][label]]` in the holder's
  // drawer, not a verbatim copy of the block. Storing pill source here
  // would make the serializer wrap it again — `[[id:VALUE_BLOCK][text
  // [[id:Y][m]]]]` — and the parser would chop at the inner `]`,
  // splitting a single value into multiple corrupted entries.
  //
  // Restrict the update to values whose current label still matches the
  // OLD canonical's label — those are default-labeled mentions that
  // should follow the canonical. Custom labels (where value.value
  // doesn't match the prior label) are preserved by the WHERE clause,
  // so a user-customized property-value label survives canonical
  // renames. An empty label is never a custom one: it is the label a
  // value is created with before its first key, so it follows too.
  const valueNewLabel = stripOrgLinks(content)
  const valueOldLabel = stripOrgLinks(priorContent ?? '')
  if (valueOldLabel !== valueNewLabel) {
    db.prepare(
      `UPDATE block_property_values SET value = ?, updated_at = ?
             WHERE ref_block_id = ? AND (value = ? OR value = '')`,
    ).run(valueNewLabel, now, id, valueOldLabel)
  }

  // Label propagation across mentioning blocks. When the canonical's
  // content changes, every block that contains `[[id:<id>][oldLabel]]`
  // — i.e. a *default-labeled* mention — needs its saved content
  // rewritten so the link's label catches up to the new canonical.
  // Custom-labeled mentions (`[[id:<id>][somethingElse]]`) are
  // left alone by the substring match: the old pattern simply doesn't
  // appear in their content.
  //
  // Why this lives in the data layer rather than the runtime:
  //   - `useAutoRenamePills` only updates pills in *mounted* rows. If
  //     the user renames a canonical while a mentioning block is
  //     unmounted (closed reference panel, hoisted elsewhere,
  //     pinned-tree-only), the saved content drifts. When the row
  //     eventually mounts, the runtime classification sees a
  //     mismatch and treats the (now-stale) default label as custom
  //     — auto-rename never catches up.
  //   - Doing this in the data layer keeps the saved content the
  //     source-of-truth invariant: default mentions ALWAYS match the
  //     canonical's current label in storage. The classification
  //     heuristic at mount time then works reliably.
  //   - Custom labels (selection-mention with kept selected text;
  //     future explicit aliases) are preserved by definition — the
  //     substring match misses them.
  if (priorContent !== undefined && priorContent !== null) {
    if (priorContent !== '' && priorContent !== content) {
      const oldLabel = flattenOrgLabel(priorContent)
      const newLabel = flattenOrgLabel(content)
      if (oldLabel !== '' && oldLabel !== newLabel) {
        const oldPattern = formatOrgLink(id, oldLabel)
        const newPattern = formatOrgLink(id, newLabel)
        // A link written before labels were escaped reads the same unless its
        // label ends in `]` or holds `]]`; that form is renamed too, and comes
        // out escaped.
        const legacyPattern = `[[id:${id}][${oldLabel}]]`
        // FTS-prefilter to candidate blocks containing the id literal.
        // Saves a full table scan; the final `includes` check below
        // narrows to actual matches.
        const ftsQuery = `"${id}"`
        const candidates = rawRows(
          db,
          `SELECT b.id, b.content FROM blocks b
                     WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?)
                       AND b.id NOT IN (SELECT block_id FROM trash)
                       AND b.id != ?`,
          [ftsQuery, id],
        )
        for (const candidate of candidates) {
          const otherId = candidate[0] as string
          const otherContent = candidate[1] as string
          if (!otherContent.includes(oldPattern) && !otherContent.includes(legacyPattern)) {
            continue
          }
          const updated = otherContent
            .split(oldPattern)
            .join(newPattern)
            .split(legacyPattern)
            .join(newPattern)
          db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(
            updated,
            now,
            otherId,
          )
        }
      }
    }
  }

  // If this block is a property definition, update block_properties.key
  // for all properties referencing this definition.
  db.prepare(
    'UPDATE block_properties SET key = ?, updated_at = ? WHERE property_id = ?',
  ).run(content, now, id)

  // A row that stood in for a block (its whole content one link) and no
  // longer does, or starts to: that block's places changed.
  const stoodFor = soleLinkTarget(priorContent ?? '')
  const standsFor = soleLinkTarget(content)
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
  const id = randomUUID()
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
 * Convert the first whole-word case-insensitive occurrence of
 * `targetLabel` in `sourceBlockId`'s content into an org link
 * `[[id:<targetBlockId>][<matched text>]]`. Spans already inside an
 * existing `[[id:...]]` link are skipped, so the operation is idempotent
 * against repeat clicks. Returns the updated block.
 */
export function linkUnlinkedMention(
  ctx: Ctx,
  sourceBlockId: string,
  targetBlockId: string,
  targetLabel: string,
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

  const newContent = spliceFirstWholeWord(content, targetLabel, target)
  if (newContent === null) {
    throw AppError.invalidInput('no unlinked mention found in source block')
  }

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
    type: row[2] as PrimitiveType | null,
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
 * `content` that is not already inside an `[[id:...]]` link, and replace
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
  if (label === '') {
    return null
  }
  const labelLower = label.toLowerCase()
  const lower = content.toLowerCase()
  const n = labelLower.length
  const total = lower.length

  let skipUntil: number | null = null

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
    // If we're inside an existing org link span, skip past it.
    if (skipUntil !== null) {
      if (i < skipUntil) {
        advance()
        continue
      }
      skipUntil = null
    }
    if (content.startsWith('[[id:', i)) {
      const close = content.indexOf(']]', i)
      if (close !== -1) {
        skipUntil = close + 2
        advance()
        continue
      }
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
    const matched = content.slice(i, end)
    return `${content.slice(0, i)}${formatOrgLink(targetId, matched)}${content.slice(end)}`
  }
  return null
}

export function getBlocksByTag(ctx: Ctx, tag: string): ReferenceEntry[] {
  const { db } = ctx
  // One row per tagged block, at its canonical placement (Library wins;
  // otherwise oldest), so the Tagged blocks listing isn't multiplied by
  // clones. A pin in Favorites comes last, as in search results
  // (`SEARCH_ROW_SELECT`): a listing shows a node where it lives. The file's
  // own rule, `pickCanonicalPlacement`, stays as it is.
  const rawResults = rawRows(
    db,
    `SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind
         FROM blocks b
         JOIN placements p ON p.id = (
             SELECT id FROM placements
             WHERE block_id = b.id
             ORDER BY (parent_id = ?) DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC
             LIMIT 1
         )
         WHERE EXISTS (
             SELECT 1 FROM block_tags bt WHERE bt.block_id = b.id
             AND (bt.tag = ? OR bt.tag IN (SELECT tag FROM tag_lineage WHERE ancestor = ?))
         )
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY b.updated_at DESC
         LIMIT 200`,
    // The ordering clause's placeholder comes first in the statement text,
    // so Library binds before the tag. A block tagged with a tag that
    // extends this one counts as its (T7), once however many it carries.
    [LIBRARY_BLOCK_ID, tag, tag],
  )

  const rows = rawResults.map((row) => {
    const placementCount = row[10] as number
    const propValueRefs = row[11] as number
    const block: Block = {
      id: row[0] as string,
      content: row[1] as string,
      type: row[2] as PrimitiveType | null,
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
      // getBlocksByTag listing — reify rule isn't reachable here.
      isReference: false,
    }
    return {
      block,
      placement,
      placementCount,
      referenceCount: placementCount + propValueRefs,
    }
  })

  const parentIds = rows.map((r) => r.placement.parentId)
  const ancestorMap = buildAncestorPaths(ctx, parentIds)

  const unlisted = batchUnlistedPlacements(ctx, rows.map((r) => r.block.id))
  return rows.map(({ block, placement, placementCount, referenceCount }) => {
    const total = referenceCount + countBlockMentions(ctx, block.id) - (unlisted.get(block.id) ?? 0)
    const pid = placement.parentId
    const ancestors: AncestorEntry[] =
      pid !== null && pid !== undefined ? [...(ancestorMap.get(pid) ?? [])] : []
    return {
      block,
      placement,
      placementCount,
      referenceCount: total,
      ancestors,
    }
  })
}

// ---------------------------------------------------------------------------
// Tag-property linking (replaces tag_schemas)
// ---------------------------------------------------------------------------

export function getTagSchema(ctx: Ctx, tag: string): TagSchemaProperty[] {
  return getTagSchemaInner(ctx.db, tag)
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
  // Every block carrying the tag or a tag that extends it gets the field.
  db.transaction(() => reconcileBlockFields(db, blocksAtOrBelow(db, tag), now))()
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
  reconcileBlockFields(db, blocksAtOrBelow(db, tag), now)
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
      'JOIN blocks b ON b.id = pd.id ' +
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
      'JOIN blocks b ON b.id = pd.id ' +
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
  // A space typed in a tag's name is an `_` in its stored form (`displayTagName`
  // shows it back as a space), so "nova e" finds nova_etiqueta.
  const pattern = query === '' ? '%' : `%${query.toLowerCase().trim().replace(/\s+/g, '_')}%`
  // Tags are first-class blocks under the Tags anchor (their schema
  // and template content live there). The canonical roster is that
  // set of children, not `block_tags` — which only records *usage*
  // and would erase a tag the moment the user removes it from every
  // block. Union with `block_tags` covers any legacy tags that never
  // got a tag block (pre-Stage 2 data) and won't be re-created until
  // someone re-applies them.
  const rows = rawRows(
    ctx.db,
    'SELECT DISTINCT tag FROM ( ' +
      'SELECT b.content AS tag FROM placements p ' +
      'JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'UNION ' +
      'SELECT tag FROM block_tags ' +
      ') WHERE LOWER(tag) LIKE ? ' +
      'ORDER BY tag',
    [TAGS_BLOCK_ID, pattern],
  )
  return rows.map((row) => row[0] as string)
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

function loadPropertyValues(db: Database, propertyId: string): PropertyValue[] {
  const rows = rawRows(
    db,
    `SELECT id, property_id, value, ref_block_id, position, created_at, updated_at
         FROM block_property_values WHERE property_id = ? ORDER BY position ASC`,
    [propertyId],
  )
  return rows.map((row) => ({
    id: row[0] as string,
    propertyId: row[1] as string,
    value: row[2] as string,
    refBlockId: row[3] as string | null,
    position: row[4] as number,
    createdAt: row[5] as number,
    updatedAt: row[6] as number,
  }))
}

export function getBlockProperties(ctx: Ctx, blockId: string): BlockProperty[] {
  const { db } = ctx

  // Single query: properties + definition type/multi. The Required flag
  // comes after, from the block's tags. Trashed property defs are excluded so the property
  // row disappears from the block's table as soon as the user trashes the
  // def under the Properties anchor (same effect as clicking the row's ×
  // button — the binding goes away, the values stay on disk if the def is
  // restored later).
  const rows = rawRows(
    db,
    `SELECT bp.id, bp.block_id, bp.key, bp.source, bp.property_id,
                bp.created_at, bp.updated_at,
                COALESCE(pd.type, 'text'), COALESCE(pd.multi, 1),
                COALESCE(pd.values_mode, 'freeform'), COALESCE(pd.suggest_saved, 1)
         FROM block_properties bp
         LEFT JOIN property_definitions pd ON pd.id = bp.property_id
         WHERE bp.block_id = ?
           AND (bp.property_id IS NULL
                OR bp.property_id NOT IN (SELECT block_id FROM trash))
         ORDER BY bp.created_at ASC`,
    [blockId],
  )

  if (rows.length === 0) {
    return []
  }
  // Required when some tag of the block marks it so, by the nearest binding
  // up the tag's lineage (T7).
  const required = requiredFieldIds(db, blockId)

  // Bulk-load all values for this block's properties in one query
  const valuesMap = new Map<string, PropertyValue[]>()
  const valueRows = rawRows(
    db,
    `SELECT bpv.property_id, bpv.id, bpv.value, bpv.ref_block_id,
                bpv.position, bpv.created_at, bpv.updated_at
         FROM block_property_values bpv
         WHERE bpv.property_id IN (SELECT id FROM block_properties WHERE block_id = ?)
         ORDER BY bpv.property_id, bpv.position ASC`,
    [blockId],
  )
  for (const row of valueRows) {
    const propId = row[0] as string
    const pv: PropertyValue = {
      id: row[1] as string,
      propertyId: propId,
      value: row[2] as string,
      refBlockId: row[3] as string | null,
      position: row[4] as number,
      createdAt: row[5] as number,
      updatedAt: row[6] as number,
    }
    const list = valuesMap.get(propId)
    if (list === undefined) {
      valuesMap.set(propId, [pv])
    } else {
      list.push(pv)
    }
  }

  return rows.map((row) => {
    const id = row[0] as string
    // An ad-hoc property has no definition, so COALESCE supplies the
    // defaults: accept anything, offer what has been used before.
    const declaration = readDeclaration(row, 9)
    const values = valuesMap.get(id) ?? []
    valuesMap.delete(id)
    return {
      id,
      blockId: row[1] as string,
      // PORT NOTE: `block_properties.property_id` is nullable in the schema
      // and the Rust modelled it as `Option<String>`; the shared type
      // declares it non-null. Ported unchanged — an adhoc property with no
      // definition still surfaces a null here.
      propertyId: row[4] as string,
      key: row[2] as string,
      propertyType: row[7] as PrimitiveType,
      propertyMulti: (row[8] as number) !== 0,
      propertyValuesMode: declaration.valuesMode,
      propertySuggestSaved: declaration.suggestSaved,
      ...valueRowSource(ctx, row[4] as string | null, row[7] as PrimitiveType),
      isRequired: required.has(row[4] as string),
      source: row[3] as PropertySource,
      values,
      createdAt: row[5] as number,
      updatedAt: row[6] as number,
    }
  })
}

export function addPropertyValue(
  ctx: Ctx,
  propertyId: string,
  value: string,
  refBlockId: string | null,
): PropertyValue {
  const { db } = ctx
  const now = nowMs()
  const maxPos =
    scalar<number>(
      db,
      'SELECT COALESCE(MAX(position), -1) FROM block_property_values WHERE property_id = ?',
      [propertyId],
    ) ?? -1
  const position = maxPos + 1
  const valId = randomUUID()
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
  // Property-value blocks are *not* automatically promoted to Library
  // citizens. They live only as `[[id:…][label]]` references in the
  // holder block's drawer, so they render as regular outline rows in
  // the field rather than clones of a Library entry. Users opt in to a
  // Library placement (and thus clone semantics) explicitly via
  // convertToClone or by mentioning an existing Library block.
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
 */
export function rebindPropertyValueRef(
  ctx: Ctx,
  valueId: string,
  newRefBlockId: string,
  label: string,
): void {
  const { db } = ctx
  const now = nowMs()

  const oldRef =
    scalar<string | null>(
      db,
      'SELECT ref_block_id FROM block_property_values WHERE id = ?',
      [valueId],
    ) ?? null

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

  // Binding files nothing: a property value is not a place (O7,
  // ./library-filing.ts). A block private to its value stays unplaced, the
  // way every value block starts; placing it would give it a second rendering
  // and the cell would rest as a pill.

  db.prepare(
    'UPDATE block_property_values SET ref_block_id = ?, value = ?, updated_at = ? WHERE id = ?',
  ).run(refBlockId, label, now, valueId)
  // Picking a mapped field's Done ticks the box; another value unticks it (T9).
  const fieldRow = scalar<string>(db, 'SELECT property_id FROM block_property_values WHERE id = ?', [valueId])
  if (fieldRow !== undefined && fieldRow !== null) syncBoxFromFieldRow(db, fieldRow, now)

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
    }
  }

  ctx.requestOrgSync()
}

/**
 * Re-attach a schema property to a block — the inverse of
 * `removeBlockProperty` for tag-bound properties. Inserts an empty
 * `block_properties` row with source='tag', mirroring what `addTag` does at
 * the schema-binding level. Used by the properties section's "tray" of
 * removed-but-schema-defined properties: when the user clicks
 * `+ <Property>`, this reseeds the row.
 *
 * Idempotent: if the row already exists for this (block, property) the call
 * is a no-op. The caller is responsible for ensuring the property is
 * genuinely schema-defined on this block (i.e. one of the block's tags binds
 * it). This doesn't enforce that — it'll happily attach any property to any
 * block, which is acceptable because adhoc properties are also allowed.
 */
export function addBlockProperty(ctx: Ctx, blockId: string, propertyId: string): void {
  const { db } = ctx
  const now = nowMs()
  const exists =
    scalar<number>(
      db,
      'SELECT EXISTS(SELECT 1 FROM block_properties WHERE block_id = ? AND property_id = ?)',
      [blockId, propertyId],
    ) ?? 0
  if (exists > 0) {
    return
  }
  const keyName = scalar<string>(db, 'SELECT content FROM blocks WHERE id = ?', [propertyId])
  if (keyName === undefined) {
    throw AppError.notFound(propertyId)
  }
  const bpId = randomUUID()
  db.prepare(
    'INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) ' +
      "VALUES (?, ?, ?, '', 'tag', ?, ?, ?)",
  ).run(bpId, blockId, keyName, propertyId, now, now)
  ctx.requestOrgSync()
}

/**
 * Delete a property entirely from a block, regardless of source. Removes
 * every `block_property_values` row for the property on this block, then the
 * `block_properties` row itself. Used by the block's properties section "×"
 * affordance, so a user can clean up orphaned properties left behind by tag
 * changes (or just clear an adhoc property in one click rather than removing
 * values one at a time).
 *
 * Idempotent: if the property doesn't exist on the block the call is a no-op.
 */
export function removeBlockProperty(ctx: Ctx, blockId: string, propertyId: string): void {
  const { db } = ctx
  // Collect bp.id for this (block, property_def) pair so we can
  // cascade delete the value rows by FK.
  const bpId = scalar<string>(
    db,
    'SELECT id FROM block_properties WHERE block_id = ? AND property_id = ?',
    [blockId, propertyId],
  )
  if (bpId !== undefined && bpId !== null) {
    db.prepare('DELETE FROM block_property_values WHERE property_id = ?').run(bpId)
    db.prepare('DELETE FROM block_properties WHERE id = ?').run(bpId)
  }
  ctx.requestOrgSync()
}

export function removePropertyValue(ctx: Ctx, valueId: string): void {
  const { db } = ctx
  const now = nowMs()
  const propertyId =
    scalar<string>(db, 'SELECT property_id FROM block_property_values WHERE id = ?', [
      valueId,
    ]) ?? null
  db.prepare('DELETE FROM block_property_values WHERE id = ?').run(valueId)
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

const PROPERTY_VALUE_SUGGESTIONS_SQL = `SELECT DISTINCT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind
     FROM blocks b
     JOIN block_property_values bpv ON bpv.ref_block_id = b.id
     JOIN block_properties bp ON bp.id = bpv.property_id
     WHERE bp.property_id = ?
       AND (? IS NULL OR b.id != ?)
       AND b.id NOT IN (SELECT block_id FROM trash)
       AND TRIM(b.content) != ''
       AND NOT (instr(b.content, '[[id:') > 0
                AND NOT EXISTS (SELECT 1 FROM placements pb WHERE pb.block_id = b.id))
       AND (? = '' OR b.content LIKE '%' || ? || '%' COLLATE NOCASE)
     ORDER BY b.updated_at DESC
     LIMIT 8`

export function propertyValueSuggestions(
  ctx: Ctx,
  propertyDefId: string,
  query: string,
  excludeBlockId: string | null,
): Block[] {
  // The Rust reused ?2 and ?3 for the exclude id and the query substring;
  // better-sqlite3 binds positionally, so each repeat is supplied again.
  const rows = rawRows(ctx.db, PROPERTY_VALUE_SUGGESTIONS_SQL, [
    propertyDefId,
    excludeBlockId,
    excludeBlockId,
    query,
    query,
  ])
  return rows.map((row) => ({
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as PrimitiveType | null,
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
      'JOIN blocks b ON b.id = pd.id ' +
      'WHERE b.content = ? AND pd.id NOT IN (SELECT block_id FROM trash)',
    [name],
  )
  if (existing !== undefined && existing !== null) {
    return existing
  }
  // Create new
  const defId = randomUUID()
  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  ).run(defId, name, now, now)
  // Get next position under Properties
  const placementId = randomUUID()
  const pos = positionAfterLast(db, PROPERTIES_BLOCK_ID)
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(placementId, defId, PROPERTIES_BLOCK_ID, pos, now)
  const resolvedType = propType ?? 'text'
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
function readDeclaration(row: unknown[], at: number): Pick<PropertyDefinition, 'valuesMode' | 'suggestSaved'> {
  const mode = row[at] as string
  return {
    valuesMode: mode === 'fixed' ? 'fixed' : 'freeform',
    suggestSaved: (row[at + 1] as number) !== 0,
  }
}

/** A value row's copy of its definition's source (`search-result` only). */
function valueRowSource(
  ctx: Ctx,
  defId: string | null,
  type: PrimitiveType,
): Pick<BlockProperty, 'propertySourceTag' | 'propertyHasSource'> {
  const { hasSource, sourceTag } = defId === null ? { hasSource: false, sourceTag: null } : sourceOf(ctx, defId, type)
  return { propertySourceTag: sourceTag, propertyHasSource: hasSource }
}

export function createPropertyDefinition(
  ctx: Ctx,
  name: string,
  propType: string,
  multi: boolean,
): PropertyDefinition {
  const { db } = ctx
  const now = nowMs()
  const defId = randomUUID()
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
    sourceTag: null,
    hasSource: false,
    createdAt: now,
    updatedAt: now,
  }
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
  const propType = patch.type ?? before.type
  const multi = patch.multi ?? before.multi
  const valuesMode = patch.valuesMode ?? before.valuesMode
  const suggestSaved = patch.suggestSaved ?? before.suggestSaved

  // Capture the old key before overwriting it — saved searches name
  // properties by key, so a rename has to carry them along.
  const oldName = before.name
  db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(name, now, id)
  db.prepare(
    'UPDATE property_definitions SET type = ?, multi = ?, values_mode = ?, suggest_saved = ?, ' +
      'updated_at = ? WHERE id = ?',
  ).run(propType, multi ? 1 : 0, valuesMode, suggestSaved ? 1 : 0, now, id)
  // Declaring a property fixed is what brings its Options container into
  // being — but only on a type where a user-authored value list means
  // anything. `boolean` already defines its two values, a `date` is picked
  // from the calendar, and a search result's values are what its search
  // finds.
  //
  // Going back to freeform, or retyping to one of those, leaves the container
  // alone: it holds real user blocks, so it stays and simply stops being
  // enforced. Coming back finds the list intact.
  if (valuesMode === 'fixed' && optionsApply(propType as PrimitiveType)) {
    ensureOptionsContainer(ctx, id, now)
  }
  // A search result's tag is its source search's (`search-result-sources.ts`).
  if (patch.sourceTag !== undefined && propType === 'search-result') {
    setSourceTag(ctx, id, patch.sourceTag, now)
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
    ...sourceOf(ctx, id, propType as PrimitiveType),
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

  const containerId = randomUUID()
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
  const wasBound = new Set(
    rawRows(db, 'SELECT property_id FROM tag_properties WHERE tag = ?', [tag]).map(r => r[0] as string),
  )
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
  bound.forEach((propertyId, i) => {
    insert.run(tag, propertyId, i, wasRequired.has(propertyId) ? 1 : 0, now)
  })
  // The blocks carrying the tag, or a tag that extends it, follow the
  // schema at once. Without this a field added in the outline reached them
  // only through the load pass — on the next launch.
  const isBound = new Set(bound)
  const changed = isBound.size !== wasBound.size || [...isBound].some(p => !wasBound.has(p))
  if (changed) {
    reconcileBlockFields(db, blocksAtOrBelow(db, tag), now)
    ensureInheritedFieldsContainers(ctx, tag, now)
  }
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
        'SELECT EXISTS(SELECT 1 FROM property_definitions pd JOIN blocks b ON b.id = pd.id ' +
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

  const rank = (d: PropertyDefinition): [number, number, number, string] => {
    const name = d.name.toLowerCase()
    return [
      bound.has(d.id) ? 2 : (usage.get(d.id) ?? 0) > 0 ? 0 : 1,
      -(usage.get(d.id) ?? 0),
      q !== '' && name.startsWith(q) ? 0 : 1,
      name,
    ]
  }
  const candidates = defs
    .filter(d => q === '' || d.name.toLowerCase().includes(q))
    .map(d => ({ d, key: rank(d) }))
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
    .filter(k => q === '' || k.key.toLowerCase().includes(q))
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
  const rows = rawRows(
    ctx.db,
    'SELECT pd.id, b.content, pd.type, pd.multi, pd.values_mode, pd.suggest_saved, ' +
      'pd.created_at, pd.updated_at ' +
      'FROM property_definitions pd ' +
      'JOIN blocks b ON b.id = pd.id ' +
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
      ...sourceOf(ctx, row[0] as string, row[2] as PrimitiveType),
      createdAt: row[6] as number,
      updatedAt: row[7] as number,
    }
  })
}

export function getPropertyDefinition(ctx: Ctx, id: string): PropertyDefinition {
  const row = rawRows(
    ctx.db,
    'SELECT pd.id, b.content, pd.type, pd.multi, pd.values_mode, pd.suggest_saved, ' +
      'pd.created_at, pd.updated_at ' +
      'FROM property_definitions pd ' +
      'JOIN blocks b ON b.id = pd.id ' +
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
    ...sourceOf(ctx, id, row[2] as PrimitiveType),
    createdAt: row[6] as number,
    updatedAt: row[7] as number,
  }
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

/**
 * `MONTH_NAMES` is indexed directly in the Rust, which would panic on an
 * out-of-range month. Same contract — this must never happen — surfaced as a
 * typed error instead of taking down the main process.
 */
function monthName(month: number): string {
  const name = MONTH_NAMES[month - 1]
  if (name === undefined) {
    throw AppError.invalidInput(`month out of range: ${month}`)
  }
  return name
}

export function getOrCreateToday(ctx: Ctx): CalendarPath {
  const now = nowMs()

  // Get current date
  const today = chronoToday()
  const yearStr = String(today[0])
  const monthStr = monthName(today[1])
  const dayStr = String(today[2])

  // Find or create year block
  const yearId = findOrCreateCalendarChild(ctx.db, DAYS_BLOCK_ID, 1, yearStr, now)
  // Find or create month block
  const monthId = findOrCreateCalendarChild(ctx.db, yearId, 2, monthStr, now)
  // Find or create day block
  const dayId = findOrCreateCalendarChild(ctx.db, monthId, 3, dayStr, now)

  ctx.requestOrgSync()

  return { dayId, monthId, yearId }
}

/**
 * Resolve today's day block id WITHOUT creating any calendar blocks.
 * Returns null whenever any of the year/month/day blocks doesn't already
 * exist — callers that just want to check "are we on today?" (e.g. the
 * sidebar's Today button) shouldn't trigger lazy creation as a side effect.
 */
export function peekToday(ctx: Ctx): CalendarPath | null {
  const { db } = ctx
  const today = chronoToday()
  const yearStr = String(today[0])
  const monthStr = monthName(today[1])
  const dayStr = String(today[2])

  const yearId = findCalendarChild(db, DAYS_BLOCK_ID, yearStr)
  if (yearId === null) {
    return null
  }
  const monthId = findCalendarChild(db, yearId, monthStr)
  if (monthId === null) {
    return null
  }
  const dayId = findCalendarChild(db, monthId, dayStr)
  if (dayId === null) {
    return null
  }
  return { dayId, monthId, yearId }
}

function findCalendarChild(db: Database, parentId: string, content: string): string | null {
  const existing = scalar<string>(
    db,
    'SELECT b.id FROM blocks b ' +
      'JOIN placements p ON p.block_id = b.id ' +
      'WHERE p.parent_id = ? AND b.content = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash)',
    [parentId, content],
  )
  return existing ?? null
}

export function getOrCreateDate(
  ctx: Ctx,
  year: number,
  month: number,
  day: number,
): CalendarPath {
  const now = nowMs()

  const yearStr = String(year)
  const monthStr = monthName(month)
  const dayStr = String(day)

  const yearId = findOrCreateCalendarChild(ctx.db, DAYS_BLOCK_ID, 1, yearStr, now)
  const monthId = findOrCreateCalendarChild(ctx.db, yearId, 2, monthStr, now)
  const dayId = findOrCreateCalendarChild(ctx.db, monthId, 3, dayStr, now)

  ctx.requestOrgSync()

  return { dayId, monthId, yearId }
}

/**
 * Today as `[year, month, day]`, derived from the Unix timestamp — i.e. in
 * **UTC**, not local time. Keep it that way: switching to local time would
 * move the day block a user lands on near midnight, and every day block
 * already on disk was created against this basis.
 *
 * The conversion is Howard Hinnant's `civil_from_days`.
 */
function chronoToday(): [number, number, number] {
  // Use system time to get today's date
  const now = Math.trunc(Date.now() / 1000)
  // Simple date calculation from Unix timestamp
  const daysSinceEpoch = Math.trunc(now / 86400)
  const z = daysSinceEpoch + 719468
  const era = Math.trunc((z >= 0 ? z : z - 146096) / 146097)
  const doe = z - era * 146097
  const yoe = Math.trunc(
    (doe - Math.trunc(doe / 1460) + Math.trunc(doe / 36524) - Math.trunc(doe / 146096)) / 365,
  )
  const y = yoe + era * 400
  const doy = doe - (365 * yoe + Math.trunc(yoe / 4) - Math.trunc(yoe / 100))
  const mp = Math.trunc((5 * doy + 2) / 153)
  const d = doy - Math.trunc((153 * mp + 2) / 5) + 1
  const m = mp < 10 ? mp + 3 : mp - 9
  return [m <= 2 ? y + 1 : y, m, d]
}

/** `depth`: 1 for a year, 2 for a month, 3 for a day. */
function findOrCreateCalendarChild(
  db: Database,
  parentId: string,
  depth: number,
  content: string,
  now: number,
): string {
  // Try to find existing child with this content
  const existing = scalar<string>(
    db,
    'SELECT b.id FROM blocks b ' +
      'JOIN placements p ON p.block_id = b.id ' +
      'WHERE p.parent_id = ? AND b.content = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash)',
    [parentId, content],
  )
  if (existing !== undefined && existing !== null) {
    return existing
  }
  // Create new
  const blockId = randomUUID()
  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  ).run(blockId, content, now, now)
  // In date order among its siblings.
  const nextPos = calendarPosition(db, parentId, depth, content)
  const placementId = randomUUID()
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(placementId, blockId, parentId, nextPos, now)
  return blockId
}

export function getCalendarTree(ctx: Ctx): CalendarYear[] {
  const { db } = ctx
  // Get years (children of DAYS_BLOCK_ID)
  const years = rawRows(
    db,
    'SELECT b.id, b.content FROM blocks b ' +
      'JOIN placements p ON p.block_id = b.id ' +
      'WHERE p.parent_id = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY b.content ASC',
    [DAYS_BLOCK_ID],
  )

  const result: CalendarYear[] = []
  for (const yearRow of years) {
    const yearId = yearRow[0] as string
    const yearContent = yearRow[1] as string
    // Strict integer parse — a year block whose content isn't a bare number
    // falls back to 0 rather than to a prefix of it.
    const yearNum = /^-?\d+$/.test(yearContent) ? Number.parseInt(yearContent, 10) : 0
    // Get months
    const monthRows = rawRows(
      db,
      'SELECT b.id, b.content FROM blocks b ' +
        'JOIN placements p ON p.block_id = b.id ' +
        'WHERE p.parent_id = ? ' +
        'AND b.id NOT IN (SELECT block_id FROM trash) ' +
        'ORDER BY p.position ASC',
      [yearId],
    )
    const months: CalendarMonth[] = monthRows.map((row) => {
      const id = row[0] as string
      const name = row[1] as string
      // Unknown month names fall back to 0 rather than being dropped.
      const monthNum = MONTH_NAMES.indexOf(name) + 1
      return { id, month: monthNum, name }
    })

    result.push({ id: yearId, year: yearNum, months })
  }
  return result
}

/**
 * Direct-child counts for the day nodes of a given (year, month). Days that
 * don't yet exist as blocks (lazy-creation) are simply absent from the
 * returned list. The picker uses these counts to render a density indicator
 * under each day cell.
 */
export function getDayChildCounts(
  ctx: Ctx,
  year: number,
  month: number,
): Array<[number, number]> {
  const { db } = ctx

  if (month < 1 || month > 12) {
    return []
  }
  const yearStr = String(year)
  const monthStr = monthName(month)

  // Resolve year and month blocks; missing → no counts.
  const yearId = scalar<string>(
    db,
    'SELECT b.id FROM blocks b ' +
      'JOIN placements p ON p.block_id = b.id ' +
      'WHERE p.parent_id = ? AND b.content = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash)',
    [DAYS_BLOCK_ID, yearStr],
  )
  if (yearId === undefined || yearId === null) {
    return []
  }

  const monthId = scalar<string>(
    db,
    'SELECT b.id FROM blocks b ' +
      'JOIN placements p ON p.block_id = b.id ' +
      'WHERE p.parent_id = ? AND b.content = ? ' +
      'AND b.id NOT IN (SELECT block_id FROM trash)',
    [yearId, monthStr],
  )
  if (monthId === undefined || monthId === null) {
    return []
  }

  // For each day block under this month, count its direct children
  // (placements whose parent_id is the day block, excluding trashed
  // children). Days without children still surface with count=0; the
  // frontend skips zeros when rendering the density dot.
  const rows = rawRows(
    db,
    `SELECT b.content,
                (SELECT COUNT(*) FROM placements cp
                 JOIN blocks cb ON cb.id = cp.block_id
                 WHERE cp.parent_id = b.id
                 AND cb.id NOT IN (SELECT block_id FROM trash)) AS child_count
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE p.parent_id = ?
         AND b.id NOT IN (SELECT block_id FROM trash)`,
    [monthId],
  )

  const out: Array<[number, number]> = []
  for (const row of rows) {
    const content = row[0] as string
    const count = row[1] as number
    // Only a bare integer is a day block; anything else the user parked
    // under the month is skipped rather than mis-parsed.
    if (!/^\d+$/.test(content)) {
      continue
    }
    const day = Number.parseInt(content, 10)
    if (day >= 1 && day <= 31 && count > 0) {
      out.push([day, count])
    }
  }
  return out
}
