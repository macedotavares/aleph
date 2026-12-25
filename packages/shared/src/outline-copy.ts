// A row a Duplicate copies whole, and the row it makes (P4,
// docs/plans/every-paste-at-the-key.md): a leaf of `outline-edits.ts`.
import type { BlockWithPlacement } from './types/block.js'
import { isNoView } from './types/view.js'
import { contentKind } from './content-kind.js'
import { laidOut } from './outline-keys.js'
import { present } from './present'

/**
 * Whether a Duplicate at the key copies `row` whole (`copyEdit`), as the
 * main process's copy reads back: a row of no kind and no clipping, whose
 * fields can't fill as it's made, whose rows show in your order, and whose
 * links all reach a live node. A row under the top lives nowhere else,
 * since the copy places such a node again.
 */
export function copiesWhole(row: BlockWithPlacement, top: boolean): boolean {
  const b = row.block
  const f = row.facts
  if (f === undefined) return false
  if ((b.kind ?? null) !== null || b.codeHeader !== undefined || b.clipPlace !== undefined || b.clipDocument !== undefined) return false
  if (!top && (row.placementCount !== 1 || row.isClone === true)) return false
  // A tag's field with no value may take the new parent's or its default as
  // the copy's tags come: every field empty, or one that fills beside a
  // field holding a value (a box it ticks included).
  if (f.fields === 'shown' || f.fills === true) return false
  // A view orders the copy's rows. One that can hide rows (done tasks, a
  // filter) counts only the rows it shows, and the copy takes them all.
  if (!isNoView(b.view) && (f.children > 0 || b.view?.hideDone === true || b.view?.where != null)) return false
  // A link to a node gone becomes its label in the copy.
  return Object.values(f.links).every((tags) => tags !== null)
}

/**
 * A row as the main process reads back its copy: the row's own text, note,
 * box, tags, fields, dates, view and counts of rows, with the ids, place
 * and time of the copy, one place of its own (and its Library entry when
 * tagged), no other names, nothing linking to it, and where it came from
 * but not the app that changed it, the place it was made in or a published
 * node's mark. A done task's time goes to the minute, as the copy's text
 * holds it.
 */
export function copiedRow(row: BlockWithPlacement, content: string, { made, parentId, position, at }: CopySpot): BlockWithPlacement {
  // A copy's new id was never published, so it takes no mark (docs/plans/n4-publish.md, 4.3).
  const { aliases: _aliases, closedAt, published: _published, ...block } = row.block
  const { changedBy: _changedBy, madeAt: _madeAt, published: _marked, ...facts } = present(row.facts)
  const { orphan: _orphan, view: _view, matchedNames: _matched, near: _near, heldIn: _heldIn, ...rest } = row
  return {
    ...rest,
    // The main process reads a row's tags in name order, whatever order the source row was left in.
    ...(rest.tags !== undefined ? { tags: [...rest.tags].sort() } : {}),
    block: laidOut({
      ...block,
      id: made.blockId,
      content,
      type: contentKind(content, null),
      createdAt: at,
      updatedAt: at,
      ...(closedAt !== undefined ? { closedAt: Math.floor(closedAt / 60_000) * 60_000 } : {}),
    }),
    placement: { id: made.placementId, blockId: made.blockId, parentId, position, createdAt: at, isReference: false },
    placementCount: (row.tags?.length ?? 0) > 0 ? 2 : 1,
    propValueRefCount: 0,
    referenceCount: 1,
    ancestors: [],
    isClone: false,
    // Its rows are counted in as each copy is made (`applyCreate`).
    facts: { ...facts, places: 1, children: 0, tasks: { done: 0, total: 0 } },
  }
}

/** Where a copied row goes, and the ids and time it takes. */
export interface CopySpot {
  made: { blockId: string; placementId: string }
  parentId: string
  position: string
  at: number
}
