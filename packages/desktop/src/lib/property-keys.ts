/**
 * Keys for one rendering of a block's Properties.
 *
 * The same block can be on screen more than once (a clone, a hoisted title
 * over its own row elsewhere), so both keys carry the rendering: the
 * placement a row stands for, or nothing for a hoisted title, which is the
 * only rendering of its block without one.
 */

/** The collapse key of a block's Properties heading (`BlockPropertiesSection`). */
export function propertiesCollapseKey(blockId: string, placementId: string | undefined): string {
  return placementId ? `${blockId}:${placementId}:props` : `${blockId}:props`
}

/**
 * The focus key of an empty field's + row, for `OutlinerContext.requestFocus`.
 * The required-field prompt sends the caret here after a tag lands (Stage 6).
 */
export function fieldFocusKey(
  blockId: string,
  placementId: string | undefined,
  propertyId: string,
): string {
  return `field:${blockId}:${placementId ?? ''}:${propertyId}`
}
