// A tag holds its `Fields` and `Template` containers, and nothing else.
//
// Until 2026-09-24 nothing in the app could create either container: the
// load pass made one only for a tag that already had bindings, and the
// service that could was reachable from no UI. A new tag opened onto an
// empty page, and a block the user typed and named "Fields" was an ordinary
// block — swept into Template on the next load and copied onto every block
// carrying the tag. docs/plans/tag-property-creation.md, stage S3, decisions
// C1 (labelled add rows), C2 (a plain row under a tag goes into Template)
// and C3 (typing "Template" makes the container; typing "Fields" did too
// until 2026-10-13, when a tag came to have its Fields from the start).
//
// C3 is the one place the app acts on a typed NAME. It does so once, when
// the user leaves the row; the loader still identifies containers by
// `:KIND:` alone, so a heading typed "Template" in Emacs is never promoted.

import type {
  AddedTagSlotRow,
  BlockWithPlacement,
  BoundFieldRow,
  SettledTagChild,
  TagContainerKind,
} from '@aleph/shared'
import { FIELDS_KIND, TAGS_BLOCK_ID, TEMPLATE_KIND } from '@aleph/org'
import {
  bindTypedFieldRow,
  createBlock,
  ensureTagContainer,
  getTagContainer,
  syncTagTemplate,
  unbindTypedFieldRow,
} from './blocks.js'
import { AppError, nowMs, type Ctx } from './context.js'
import { positionAfterLast } from './positions.js'
import { isPropertyDefinition } from './properties-anchor.js'
import { cascadeTrashTemplateCopies } from './trash.js'

interface PlacementRow {
  id: string
  parent_id: string
  position: string
}

function tagName(ctx: Ctx, tagBlockId: string): string | null {
  const row = ctx.db
    .prepare(
      'SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id ' +
        'WHERE b.id = ? AND p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash)',
    )
    .pluck()
    .get(tagBlockId, TAGS_BLOCK_ID) as string | undefined
  return row === undefined || row === '' ? null : row
}

/** Is `blockId` a live tag block — a named direct child of the Tags anchor? */
export function isTagBlock(ctx: Ctx, blockId: string): boolean {
  return tagName(ctx, blockId) !== null
}

function placementOf(ctx: Ctx, blockId: string, parentId: string): PlacementRow {
  const row = ctx.db
    .prepare('SELECT id, parent_id, position FROM placements WHERE block_id = ? AND parent_id = ?')
    .get(blockId, parentId) as PlacementRow | undefined
  if (row === undefined) throw AppError.notFound(`${blockId} under ${parentId}`)
  return row
}

function kindOf(ctx: Ctx, blockId: string): string | null {
  return ctx.db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(blockId) as string | null
}

/**
 * `+ Add field` / `+ Add template content` on a tag page: an empty row at the
 * end of the container, creating the container when the tag has none.
 */
export function addTagSlotRow(ctx: Ctx, tagBlockId: string, kind: TagContainerKind): AddedTagSlotRow {
  if (!isTagBlock(ctx, tagBlockId)) throw AppError.invalidInput('Not a tag.')
  const existing = getTagContainer(ctx, tagBlockId, kind)
  const containerId = existing ?? ensureTagContainer(ctx, tagBlockId, kind, nowMs())
  const containerPlacementId = placementOf(ctx, containerId, tagBlockId).id
  const row: BlockWithPlacement = createBlock(ctx, '', null, containerId, positionAfterLast(ctx.db, containerId))
  return { containerId, containerPlacementId, containerCreated: existing === null, row }
}

/**
 * Which containers `blockId` could become: a plain row directly under a tag,
 * or directly inside that tag's Template, for a kind the tag lacks. Template
 * is offered only to a row on the tag itself — a row inside Template
 * becoming Template is no change at all.
 */
export function tagChildPromotions(ctx: Ctx, blockId: string): TagContainerKind[] {
  const home = promotableHome(ctx, blockId)
  if (home === null) return []
  const kinds: TagContainerKind[] = []
  if (getTagContainer(ctx, home.tagBlockId, FIELDS_KIND) === null) kinds.push(FIELDS_KIND)
  if (!home.inTemplate && getTagContainer(ctx, home.tagBlockId, TEMPLATE_KIND) === null) {
    kinds.push(TEMPLATE_KIND)
  }
  return kinds
}

/** Where a promotable row sits, or null when it is not one. */
function promotableHome(
  ctx: Ctx,
  blockId: string,
): { tagBlockId: string; placement: PlacementRow; inTemplate: boolean } | null {
  if (kindOf(ctx, blockId) !== null || isPropertyDefinition(ctx.db, blockId)) return null
  const placements = ctx.db
    .prepare(
      'SELECT id, parent_id, position FROM placements WHERE block_id = ? AND parent_id IS NOT NULL ' +
        'AND block_id NOT IN (SELECT block_id FROM trash)',
    )
    .all(blockId) as PlacementRow[]
  for (const p of placements) {
    if (isTagBlock(ctx, p.parent_id)) return { tagBlockId: p.parent_id, placement: p, inTemplate: false }
    if (kindOf(ctx, p.parent_id) === TEMPLATE_KIND) {
      const tagPlacement = ctx.db
        .prepare('SELECT parent_id FROM placements WHERE block_id = ?')
        .pluck()
        .get(p.parent_id) as string | undefined
      if (tagPlacement !== undefined && isTagBlock(ctx, tagPlacement)) {
        return { tagBlockId: tagPlacement, placement: p, inTemplate: true }
      }
    }
  }
  return null
}

/** "Turn into Fields" / "Turn into Template", and C3's typed name. */
export function promoteTagChild(ctx: Ctx, blockId: string, kind: TagContainerKind): SettledTagChild {
  if (!tagChildPromotions(ctx, blockId).includes(kind)) {
    throw AppError.invalidInput(`This block cannot become ${kind === FIELDS_KIND ? 'Fields' : 'Template'}.`)
  }
  const home = promotableHome(ctx, blockId)!
  const { db } = ctx
  const now = nowMs()
  const tag = tagName(ctx, home.tagBlockId)!

  if (home.inTemplate) {
    // Leaving the template: its copies on tagged blocks go (unless the user
    // has made them their own), and the row moves up beside Template.
    cascadeTrashTemplateCopies(ctx, blockId, now)
    db.prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(
      home.tagBlockId,
      positionAfterLast(db, home.tagBlockId),
      home.placement.id,
    )
  }
  db.prepare('UPDATE blocks SET kind = ?, updated_at = ? WHERE id = ?').run(kind, now, blockId)
  // A row that spells the container's name in another case ("fields": a row
  // typed at tag level is a tag, and a tag's name is stored lowercase) reads
  // as the container the app makes. Any other name is the user's and stays.
  const label = kind === FIELDS_KIND ? 'Fields' : 'Template'
  db.prepare('UPDATE blocks SET content = ? WHERE id = ? AND lower(trim(content)) = lower(?)').run(label, blockId, label)

  const bound: BoundFieldRow[] = []
  if (kind === FIELDS_KIND) {
    // Every row under it is a field now: bind each, as typing it there would.
    const children = db
      .prepare(
        'SELECT block_id FROM placements WHERE parent_id = ? ' +
          'AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY position',
      )
      .pluck()
      .all(blockId) as string[]
    const hasChildren = db.prepare('SELECT EXISTS(SELECT 1 FROM placements WHERE parent_id = ?)').pluck()
    for (const child of children) {
      // A row with its own subtree is not a field name, and binding it would
      // trash the row and everything under it. It stays, unbound.
      if (hasChildren.get(child) === 1) continue
      const receipt = bindTypedFieldRow(ctx, child)
      if (receipt !== null) bound.push(receipt)
    }
  } else {
    syncTagTemplate(ctx, tag, now)
  }
  ctx.requestOrgSync()
  return {
    kind: 'promoted',
    blockId,
    placementId: home.placement.id,
    fromParentId: home.placement.parent_id,
    fromPosition: home.placement.position,
    containerKind: kind,
    bound,
  }
}

/**
 * Settle a row the user typed directly under a tag and has just left.
 *
 * Named "Template" (any case) where the tag lacks one: it becomes the
 * container. Anything else goes into Template, which is where the next load
 * would put it, "Fields" included: a tag has its Fields from the start, and
 * a row typed "Fields" is template content like any other (Miguel's answer
 * of 2026-10-13; "Turn into Fields" on the row's menu is the way to make
 * one). Returns null for a row that is not a plain, named, direct child of
 * a tag.
 */
export function settleTagChild(ctx: Ctx, blockId: string): SettledTagChild | null {
  const home = promotableHome(ctx, blockId)
  if (home === null || home.inTemplate) return null
  const content = (ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(blockId) as string).trim()
  if (content === '') return null

  const folded = content.toLowerCase()
  if (folded === 'template' && tagChildPromotions(ctx, blockId).includes(TEMPLATE_KIND)) {
    return promoteTagChild(ctx, blockId, TEMPLATE_KIND)
  }

  const { db } = ctx
  const now = nowMs()
  const existing = getTagContainer(ctx, home.tagBlockId, TEMPLATE_KIND)
  const containerId = existing ?? ensureTagContainer(ctx, home.tagBlockId, TEMPLATE_KIND, now)
  db.prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(
    containerId,
    positionAfterLast(db, containerId),
    home.placement.id,
  )
  syncTagTemplate(ctx, tagName(ctx, home.tagBlockId)!, now)
  ctx.requestOrgSync()
  return {
    kind: 'moved',
    blockId,
    placementId: home.placement.id,
    fromParentId: home.placement.parent_id,
    fromPosition: home.placement.position,
    containerId,
    containerPlacementId: placementOf(ctx, containerId, home.tagBlockId).id,
    containerCreated: existing === null,
  }
}

/** Put back exactly what `settleTagChild` or `promoteTagChild` changed. */
export function unsettleTagChild(ctx: Ctx, receipt: SettledTagChild): void {
  const { db } = ctx
  const now = nowMs()
  if (receipt.kind === 'moved') {
    cascadeTrashTemplateCopies(ctx, receipt.blockId, now)
    db.prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(
      receipt.fromParentId,
      receipt.fromPosition,
      receipt.placementId,
    )
    if (receipt.containerCreated) {
      db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(receipt.containerId, now)
    }
  } else {
    for (const bound of [...receipt.bound].reverse()) unbindTypedFieldRow(ctx, bound)
    if (receipt.containerKind === TEMPLATE_KIND) {
      for (const child of db
        .prepare('SELECT block_id FROM placements WHERE parent_id = ?')
        .pluck()
        .all(receipt.blockId) as string[]) {
        cascadeTrashTemplateCopies(ctx, child, now)
      }
    }
    db.prepare('UPDATE blocks SET kind = NULL, updated_at = ? WHERE id = ?').run(now, receipt.blockId)
    db.prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(
      receipt.fromParentId,
      receipt.fromPosition,
      receipt.placementId,
    )
    // Back inside a Template, it is template content again.
    if (kindOf(ctx, receipt.fromParentId) === TEMPLATE_KIND) {
      const tagBlockId = db
        .prepare('SELECT parent_id FROM placements WHERE block_id = ?')
        .pluck()
        .get(receipt.fromParentId) as string | undefined
      const tag = tagBlockId === undefined ? null : tagName(ctx, tagBlockId)
      if (tag !== null) syncTagTemplate(ctx, tag, now)
    }
  }
  ctx.requestOrgSync()
}

/**
 * Where a block created or placed directly under a tag actually goes (C2).
 *
 * A plain block goes into the tag's Template, created if missing; anything
 * with a kind (the containers themselves, a search node) stays on the tag.
 * Returns `parentId` unchanged for any parent that is not a tag.
 *
 * An EMPTY new row is left where it was asked for: it is a row the user is
 * about to type into, and its name decides what it becomes. It is settled
 * when the user leaves it (`settleTagChild`).
 */
export function routeUnderTag(
  ctx: Ctx,
  parentId: string | null,
  block: { id: string | null; kind: string | null; content: string },
): string | null {
  if (parentId === null || block.kind !== null || !isTagBlock(ctx, parentId)) return parentId
  if (block.id !== null && isPropertyDefinition(ctx.db, block.id)) {
    throw AppError.invalidInput('A field stays in its tag’s Fields.')
  }
  if (block.content.trim() === '') return parentId
  // A row named for a container the tag lacks stays on the tag, as one typed
  // there does, and leaving it makes it that container (`settleTagChild`).
  // Tabbing a "Fields" row under a tag used to drop it into Template, where
  // its rows were copied onto every node carrying the tag.
  const folded = block.content.trim().toLowerCase()
  const named = folded === 'fields' ? FIELDS_KIND : folded === 'template' ? TEMPLATE_KIND : null
  if (named !== null && getTagContainer(ctx, parentId, named) === null) return parentId
  return getTagContainer(ctx, parentId, TEMPLATE_KIND) ?? ensureTagContainer(ctx, parentId, TEMPLATE_KIND, nowMs())
}
