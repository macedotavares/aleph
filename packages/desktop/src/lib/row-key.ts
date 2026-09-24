/**
 * The stable key identifying one ROW instance.
 *
 * A row is a rendering of a block, and the same block can be rendered many
 * times. The key is what collapse state, marquee selection, drag and
 * shared-layout motion are all keyed on, so it has to be unique per
 * rendering rather than per block.
 *
 * Two kinds of rendering exist:
 *   - an outline placement, keyed by the placement id;
 *   - a property value, which has NO placement — value blocks are orphan by
 *     design (`PropertyField` creates them with `parentId: null`, so they
 *     get no Library entry and no clone bullet) — keyed `value:<valueId>`.
 *
 * `BlockRowShell` has always computed this; `OutlineItem` hard-coded the
 * placement id as its notion of identity, which is why a value row could
 * never render through it. One definition, so the two cannot disagree about
 * what a row is.
 */
export function rowKeyFor(id: {
  placementId?: string | undefined
  propertyValueId?: string | undefined
}): string | undefined {
  if (id.placementId !== undefined) return id.placementId
  if (id.propertyValueId !== undefined) return `value:${id.propertyValueId}`
  return undefined
}
