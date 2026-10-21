import { FIELDS_KIND, TEMPLATE_KIND, generateKeyBetween, type BlockKind, type BlockWithPlacement, type TagContainerKind } from '@aleph/shared'

// A tag's rows hold its configuration alone (docs/plans/tag-page-config-only.md):
// its Fields and its Template, each a list ending in its + row. Every tag has
// Fields from the load on; Template is drawn while the tag has none, from no
// block, as TQ5 draws a path's rows, and its + row or Enter makes it.

const DRAWN_TEMPLATE = 'unwritten:template:'

/** The id of the Template a tag's rows draw while it has none. */
export function drawnTemplateId(tagId: string): string {
  return `${DRAWN_TEMPLATE}${tagId}`
}

/** A Template drawn from no block. */
export function isDrawnTemplate(blockId: string): boolean {
  return blockId.startsWith(DRAWN_TEMPLATE)
}

/** Fields or Template: the two lists a tag holds. */
export function tagSlotKind(kind: BlockKind | null | undefined): TagContainerKind | null {
  return kind === FIELDS_KIND || kind === TEMPLATE_KIND ? kind : null
}

/** A tag's rows, ending in a drawn Template when it has none. */
export function withTagSlots(tagId: string, rows: BlockWithPlacement[]): BlockWithPlacement[] {
  if (rows.some((r) => r.block.kind === TEMPLATE_KIND)) return rows
  const id = drawnTemplateId(tagId)
  const after = rows[rows.length - 1]?.placement.position ?? null
  return [
    ...rows,
    {
      block: { id, content: 'Template', type: null, kind: TEMPLATE_KIND, createdAt: 0, updatedAt: 0 },
      placement: { id, blockId: id, parentId: tagId, position: generateKeyBetween(after, null), createdAt: 0 },
      placementCount: 1,
      referenceCount: 0,
      tags: [],
      isClone: false,
    },
  ]
}
