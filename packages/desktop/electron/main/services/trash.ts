// Trash service: soft-delete, restore, and the tag-template cascade. The
// Trash view's listing is `trash-view.ts`.
//
// Trashing is a row in `trash`, never a DELETE — restore has to be able to put
// the block back exactly where it was, and the org writer decides what to emit
// by joining against this table. The trash keeps what you deleted that holds
// something: an empty row goes for good (`take-away.ts`, `takeAwayEmpty`).
// The trashed block is an entry; the rows that hang only under it are held
// with it, each a row naming it (`settleTrashHeld`, EA4), and come back with
// it.

import { FIELDS_KIND, TAGS_BLOCK_ID } from '@aleph/org'
import { dateLabelOfId, type RestoredBlock, type TakenOut } from '@aleph/shared'
import { getTagContainer, syncTagTemplate } from './tag-blocks.js'
import { fieldsParentsOfBlock, reconcileTagFields } from './typed-field-rows.js'
import { AppError, type Ctx, type WriteSteps } from './context.js'
import { fileIfOrphaned, reconcileSubtree } from './library-filing.js'
import { ensureTagColors } from './tag-colors.js'
import { isTagContainerOnTag } from './tag-routing.js'
import { joinRestoredContainer, joinTag } from './tag-join.js'
import { blocksAtOrBelow } from './tag-lineage.js'
import { isCalendarTag, settleCalendarTags } from './calendar-tags.js'
import { assertFrameStays } from './calendar-blocks.js'
import { settleTrashHeld } from './trash-held.js'
import { takeAwayEmpty } from './take-away.js'
import { bringBackEmptied } from './taken-rows.js'
import { statement } from '../db/statements.js'
import { settleSharedAt } from '../org-sync/shared-blocks.js'
import type { Statement } from 'better-sqlite3'
import { fieldCount } from './node-places.js'
import { runSteps } from './write-line.js'
import { rebindKeysTo } from './adhoc-properties.js'
import { isFieldNameTaken } from './property-definitions.js'
import { isNameHeldOnHolders } from './properties-anchor.js'
import { isCopyDeclined, noteCopyBroughtBack, noteCopyTakenOut } from './template-declines.js'
import { now as clockNow } from '@aleph/shared/clock'
import { askShared, assertSharedRowGoes, assertSharedRowReturns, withoutShared } from './shared-guard.js'
import { restoreTakesOut, takeOut, withTakeBack } from './taken-out.js'

export function trashBlock(ctx: Ctx, blockId: string): void {
  assertSharedRowGoes(ctx, blockId)
  // A block gone for good has nothing to trash: a redo reaching a tag a
  // restore joined into another (`joinRestoredTag`).
  if (statement(ctx.db, 'SELECT 1 FROM blocks WHERE id = ?').get(blockId) === undefined) return
  // An anchor, a year or a month never goes to the Trash (#1871).
  assertFrameStays(ctx.db, blockId)
  // An empty row never reaches the Trash: gone for good, and its undo makes
  // it again (your rule of 2026-12-01).
  if (takeAwayEmpty(ctx, blockId)) return
  // A tag holds its Fields from the start, and they go with it.
  if (isTagContainerOnTag(ctx, blockId, [FIELDS_KIND])) throw AppError.invalidInput('A tag’s Fields go with the tag.')
  const now = clockNow()
  // Captured before the trash row lands, so the containers are still
  // reachable; reconciled after, so they see the block as gone.
  const fieldsParents = fieldsParentsOfBlock(ctx, blockId)

  statement(ctx.db, 'INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
    .run(blockId, now)

  cascadeTrashTemplateCopies(ctx, blockId, now)
  // Trashing a definition unbinds it from every tag that bound it — the
  // binding is a placement, and the placement's block is gone.
  for (const fields of fieldsParents) reconcileTagFields(ctx, fields)
  // Everything below is gone from the outline with it: a clone with another
  // place may leave the Library, whatever a row below stood in for too.
  reconcileSubtree(ctx, blockId)
  // And the rows that hang only under it go with it.
  settleTrashHeld(ctx.db)
  // A row of a shared node leaves it, with the rows under it (../org-sync/shared-blocks.ts).
  settleSharedAt(ctx.db, blockId, [blockId])
  // A tag in the Trash gives its Calendar level nothing (./calendar-tags.ts).
  if (isCalendarTag(ctx.db, blockId)) settleCalendarTags(ctx.db)

  ctx.requestOrgSync()
}

/**
 * Each block of the subtree under `root` once, the root first, each one's
 * children asked of `childrenOf` (a plucked query by parent id) before it is
 * given. A block placed inside its own subtree (a clone, or a placement line
 * an edit outside Aleph wrote there) makes the subtree a cycle: without the
 * set of blocks seen, the walk went round it for ever and its frontier grew
 * until the process ran out of memory.
 */
function* subtreeOnce(root: string, childrenOf: Statement): Generator<string> {
  const seen = new Set<string>()
  const frontier = [root]
  for (;;) {
    const src = frontier.pop()
    if (src === undefined) return
    if (seen.has(src)) continue
    seen.add(src)
    frontier.push(...(childrenOf.all(src) as string[]))
    yield src
  }
}

/**
 * When a block is removed from a tag's template (the canonical source
 * under the Tags anchor), the copies that were deep-copied onto tagged
 * nodes should disappear too — *unless* the user has evolved a copy
 * after templating. A copy is considered "evolved" if any of:
 *   - It has a child whose `template_source_id` is NULL (user-added).
 *   - It has more than one placement (cloned/referenced from elsewhere).
 *   - It is referenced by a property value (`block_property_values.ref_block_id`).
 *   - A shared node holds it (docs/plans/network.md, rule 35).
 * The recursion ensures that when the user removes a deep template
 * subtree, copies of every node in that subtree get evaluated, not
 * just the directly-deleted root.
 */
export function cascadeTrashTemplateCopies(ctx: Ctx, sourceId: string, now: number): void {
  const { db } = ctx

  // Walk the source subtree (the deleted block plus all its descendants
  // in the template). For each source node, look up copies in the data
  // and cascade-trash the safe ones.
  // Prepared once: the walk asks them of every block in the subtree.
  const childrenOf = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ?', { pluck: true })
  const copiesOf = statement(db, 'SELECT id FROM blocks WHERE template_source_id = ? AND id NOT IN (SELECT block_id FROM trash)', { pluck: true })
  const placementCountOf = statement(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', { pluck: true })
  const userChildrenOf = statement(
    db,
    'SELECT COUNT(*) FROM placements p ' +
      'JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? ' +
      'AND b.template_source_id IS NULL ' +
      'AND b.id NOT IN (SELECT block_id FROM trash)',
    { pluck: true },
  )
  const trash = statement(db, 'INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
  for (const src of subtreeOnce(sourceId, childrenOf)) {
    // Copies of `src` that aren't already trashed, and no shared node holds.
    for (const copy of withoutShared(db, copiesOf.all(src) as string[])) {
      // Multi-placement: the copy is referenced from another spot
      // (clone or @-mention reify target). Don't cascade.
      if (((placementCountOf.get(copy) as number | undefined) ?? 0) > 1) continue
      // Property-value ref: the copy is the value of some property.
      if (fieldCount(db, copy) > 0) continue
      // User-added child: a non-trashed direct child without a
      // `template_source_id` is something the user added after
      // templating — preserve the copy so their work isn't lost.
      if (((userChildrenOf.get(copy) as number | undefined) ?? 0) > 0) continue
      trash.run(copy, now)
    }
  }
}

export function restoreBlock(ctx: Ctx, blockId: string): RestoredBlock {
  // A take-out and the restore are one write, whoever calls.
  if (!ctx.db.inTransaction) return ctx.db.transaction(() => restoreBlock(ctx, blockId))()
  assertSharedRowReturns(ctx, blockId)
  // An empty row a delete took away for good comes back first: it is in no trash.
  if (bringBackEmptied(ctx, blockId, 'deleted')) return { joinedInto: null }
  // With its time, whether a place of it stands under a row in the Trash, in the one read.
  const entry = statement(
    ctx.db,
    `SELECT trashed_at AS at, EXISTS (SELECT 1 FROM placements p JOIN trash u ON u.block_id = p.parent_id WHERE p.block_id = @id) AS orphan
       FROM trash WHERE block_id = @id AND root_id IS NULL`,
  ).get({ id: blockId }) as { at: number; orphan: number } | undefined
  if (entry === undefined) throw AppError.notFound(blockId)
  const trashedAt = entry.at
  // Its place in its shared node gone, the row may become the person's own under ids of its own (./taken-out.ts): read before it comes back.
  const plan = entry.orphan === 1 ? restoreTakesOut(ctx.db, blockId) : null
  statement(ctx.db, 'DELETE FROM trash WHERE block_id = ? AND root_id IS NULL').run(blockId)
  // The rows it held come back with it, before anything below asks what is
  // live: a clone under one of them was filed as if it stood in one place
  // fewer (EA13d).
  settleTrashHeld(ctx.db)
  // Back under a shared row, it is that node's row again, with the rows under it (../org-sync/shared-blocks.ts).
  settleSharedAt(ctx.db, blockId)
  // A tag beside a live tag of its name joins it: a tag's name is one tag.
  const joinedInto = joinRestoredTag(ctx, blockId)
  // A tag back from the Trash gives its Calendar level its rows again; one
  // joined into another tag is gone, and its level stays empty (./calendar-tags.ts).
  if (isCalendarTag(ctx.db, blockId)) settleCalendarTags(ctx.db)
  if (joinedInto !== null) {
    ctx.requestOrgSync()
    return { joinedInto }
  }
  // A field whose name a live field took while it was away takes a free one.
  freeRestoredFieldName(ctx, blockId)
  // The inverse of `trashBlock`'s unbinding: a restored definition is bound
  // again by every `Fields` container that still holds it, and takes back
  // the keys an open read as ad hoc while it was gone.
  for (const fields of fieldsParentsOfBlock(ctx, blockId)) reconcileTagFields(ctx, fields)
  rebindKeysTo(ctx, blockId)
  // And the subtree is back in the outline, with the places it brings; with
  // every place it held in the trash, in the Library.
  fileIfOrphaned(ctx.db, blockId)
  reconcileSubtree(ctx, blockId)
  // A copy of a Template row back under its node: the node takes its row
  // again (docs/plans/template-rows-you-delete.md).
  noteCopyBroughtBack(ctx, blockId)
  // A Template row back: the copies its Delete took with it come back too.
  for (const copy of cascadedCopies(ctx, blockId, trashedAt)) restoreBlock(ctx, copy)
  // A tag's Fields or Template beside a live one of its kind joins it, its
  // copies back first, and leaves no step for an undo (backlog #155).
  const joinedContainer = joinRestoredContainer(ctx, blockId, clockNow())
  if (joinedContainer !== null) {
    ctx.requestOrgSync()
    return { joinedInto: joinedContainer }
  }
  // A restored tag is live again. Its colour row survived the trash; one
  // whose row is gone takes a colour here (docs/plans/tag-colours.md).
  const isTag =
    (statement(ctx.db, 'SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)', { pluck: true })
      .get(blockId, TAGS_BLOCK_ID) as number | undefined) ?? 0
  if (isTag !== 0) {
    ensureTagColors(ctx.db)
    // Its Fields bind again what they hold: the tag's delete took its bindings.
    const fields = getTagContainer(ctx, blockId, FIELDS_KIND)
    if (fields !== null) reconcileTagFields(ctx, fields)
  }
  // Only a row that came back live leaves the node: one that went back to its parent in the Trash is still the node's.
  const takenOut = plan === null || isBlockTrashed(ctx, blockId) ? null : takeOut(ctx, plan, null)

  ctx.requestOrgSync()
  return takenOut === null ? { joinedInto: null } : { joinedInto: null, takenOut }
}

/**
 * A field back from the trash whose name a live field took meanwhile takes
 * the first free `<name> 2`, `<name> 3` (backlog #1375, your answer of
 * 2026-12-09): a row holds one field of a name, and a picker can't tell two
 * apart. A name one of its holders holds as another live field, or as a
 * field of its own, counts as taken too (`isNameHeldOnHolders`): a field of
 * another definition gone for good while this one was away leaves such one.
 * Its holders' keys follow, as a rename moves them; saved searches keep
 * naming the live field, so none is rewritten (`updatePropertyDefinition`
 * would hand them to this one). A free name comes back unchanged.
 */
function freeRestoredFieldName(ctx: Ctx, id: string): void {
  const { db } = ctx
  const name = statement(db, 'SELECT b.content FROM property_definitions d JOIN blocks b ON b.id = d.id WHERE d.id = ?', { pluck: true })
    .get(id) as string | undefined
  if (name === undefined) return
  const taken = (candidate: string) => isFieldNameTaken(db, candidate, id) || isNameHeldOnHolders(db, id, candidate)
  if (!taken(name)) return
  let n = 2
  while (taken(`${name} ${String(n)}`)) n++
  const next = `${name} ${String(n)}`
  const now = clockNow()
  statement(db, 'UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(next, now, id)
  statement(db, 'UPDATE block_properties SET key = ?, updated_at = ? WHERE property_id = ?').run(next, now, id)
}

/**
 * The copies `cascadeTrashTemplateCopies` trashed with `blockId`: the
 * entries of the trash copied from a row of its subtree that is live again,
 * trashed at its time, which the cascade gives them, and none whose node
 * keeps its row out. A copy you deleted by hand has that record on its node
 * (`noteCopyTakenOut`), so it stays in the trash, even when it went in the
 * same minute (the trash file keeps times to the minute). A row of the
 * subtree still in the trash, deleted before it, keeps its copies there: its
 * own Restore brings them back.
 */
function cascadedCopies(ctx: Ctx, blockId: string, trashedAt: number): string[] {
  const { db } = ctx
  const childrenOf = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash)', { pluck: true })
  const copiesOf = statement(
    db,
    'SELECT b.id FROM blocks b JOIN trash t ON t.block_id = b.id ' +
      'WHERE b.template_source_id = ? AND t.root_id IS NULL AND t.trashed_at = ? ORDER BY b.rowid',
    { pluck: true },
  )
  const out: string[] = []
  for (const src of subtreeOnce(blockId, childrenOf)) {
    for (const copy of copiesOf.all(src, trashedAt) as string[]) if (!isCopyDeclined(ctx, copy)) out.push(copy)
  }
  return out
}

/**
 * A restored tag block whose name a live tag block holds, joined into that
 * one (`joinTag`, as two devices' tags of one name join), and the tag's
 * Template reaching what it is on; the live tag's id, or null.
 */
function joinRestoredTag(ctx: Ctx, blockId: string): string | null {
  const { db } = ctx
  const name = statement(db, 'SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id WHERE b.id = ? AND p.parent_id = ?', { pluck: true })
    .get(blockId, TAGS_BLOCK_ID) as string | undefined
  if (name === undefined || name === '') return null
  const live = statement(
    db,
    'SELECT b.id FROM blocks b JOIN placements p ON p.block_id = b.id ' +
      'WHERE p.parent_id = ? AND b.content = ? AND b.id != ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid',
    { pluck: true },
  ).get(TAGS_BLOCK_ID, name, blockId) as string | undefined
  if (live === undefined) return null
  const now = clockNow()
  joinTag(ctx, now, live, blockId, name)
  if (blocksAtOrBelow(db, name).length > 0) syncTagTemplate(ctx, name, now)
  return live
}

/**
 * Whether `blockId` is no live block: in the trash, or gone for good, as a
 * row Aleph took away as it tidied the outline is (`takeAwayForGood`). A row
 * an undo or a redo takes away that way blurs on its way out, and its blur
 * must see it gone. A year, a month or a day the Calendar hasn't made is no
 * block gone: a visit makes it (a shared row can mention one).
 */
export function isBlockTrashed(ctx: Ctx, blockId: string): boolean {
  const [trashed, held] = ctx.db
    .prepare('SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?), EXISTS(SELECT 1 FROM blocks WHERE id = ?)')
    .raw()
    .get(blockId, blockId) as [number, number]
  return trashed === 1 || (held === 0 && dateLabelOfId(blockId) === null)
}

/**
 * Several blocks to the trash in one call and one transaction: a selection's
 * Delete redone. Each runs in a savepoint of its own, so one that can't go
 * leaves the others to go, as the replay of one command at a time skipped it.
 * A row its undo took out of a shared node goes with its take-out `takeBack`
 * names (keyed by its old id, `root[0]`), taken back first, as `trash_block` takes one.
 */
export function trashBlocks(ctx: Ctx, blockIds: readonly string[], takeBack: readonly TakenOut[] = []): void {
  ctx.db.transaction(() => { runSteps(trashBlocksSteps(ctx, blockIds, takeBack).steps) })()
}

/** `trashBlocks` as steps, a block a step (EA15b part 3, `write-line.ts`): in one go, or in slices from `LONG_ROWS` blocks on. */
export function trashBlocksSteps(ctx: Ctx, blockIds: readonly string[], takeBack: readonly TakenOut[] = []): WriteSteps<void> {
  const back = new Map(takeBack.map((t) => [t.root[0], t]))
  // A row taken back is a shared node's row again once its take-back ran, so it isn't asked about ahead, when it isn't one.
  const asked = back.size === 0 ? blockIds : blockIds.filter((id) => !back.has(id))
  const steps = eachAloneSteps(ctx, blockIds, asked, (id) => {
    withTakeBack(ctx, back.get(id), id, (old) => {
      // A selection's Delete redone: its Template copies stay out again
      // (docs/plans/template-rows-you-delete.md).
      noteCopyTakenOut(ctx, old)
      trashBlock(ctx, old)
    })
  })
  return { kind: 'delete', total: blockIds.length, steps }
}

/**
 * Several blocks back from the trash in one call and one transaction: a selection's Delete undone. What it answers is
 * each take-out a restore made, for a row whose place in its shared node went meanwhile (`restoreBlock`).
 */
export function restoreBlocks(ctx: Ctx, blockIds: readonly string[]): TakenOut[] {
  return ctx.db.transaction(() => runSteps(restoreBlocksSteps(ctx, blockIds).steps))()
}

/** `restoreBlocks` as steps, a block a step (EA15b part 3, `write-line.ts`). */
export function restoreBlocksSteps(ctx: Ctx, blockIds: readonly string[]): WriteSteps<TakenOut[]> {
  const taken: TakenOut[] = []
  function* steps(): Generator<number, TakenOut[], void> {
    yield* eachAloneSteps(ctx, blockIds, blockIds, (id) => {
      const t = restoreBlock(ctx, id).takenOut
      if (t !== undefined) taken.push(t)
    })
    return taken
  }
  return { kind: 'restore', total: blockIds.length, steps: steps() }
}

/** A batch's steps: each block's part alone, a block a step, with the shared blocks among `asked` asked for once (`askShared`). */
function* eachAloneSteps(ctx: Ctx, blockIds: readonly string[], asked: readonly string[], part: (id: string) => void): Generator<number, void, void> {
  let done = 0
  askShared(ctx, asked)
  for (const id of blockIds) {
    eachAlone(ctx, () => {
      part(id)
    })
    yield ++done
  }
}

/** One block's part of a batch, undone alone when it throws. */
function eachAlone(ctx: Ctx, run: () => void): void {
  try {
    ctx.db.transaction(run)()
  } catch (err) {
    // A block gone for good, or held elsewhere since, is skipped and the batch goes on; printed, since the row then stays where it was.
    console.error('[trash] a block of the batch was skipped and left as it was:', err)
  }
}
