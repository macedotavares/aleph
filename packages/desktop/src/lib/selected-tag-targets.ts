/**
 * The block ids a "tag these N rows" gesture should apply to.
 *
 * Every row that can be selected — outline placements and property values
 * alike — stamps its underlying block id as `data-row-block-id` and its
 * selection key as `data-row-key`. Tagging targets the BLOCK, so scanning
 * those attributes dedupes across both kinds: a clone selected at three
 * placements counts once.
 *
 * Reading the DOM is deliberate. Selection lives as a set of row keys, and
 * the mapping from key to block is exactly what the rendered rows already
 * carry; rebuilding it from the data layer would mean resolving every
 * selected key through a different path per row kind.
 *
 * Returns null when this is a single-row gesture, which is what the caller
 * passes to mean "no multi-select".
 */
export function selectedTagTargets(
  rowKey: string,
  selectedIds: ReadonlySet<string>,
): string[] | null {
  if (selectedIds.size <= 1 || !selectedIds.has(rowKey)) return null
  const ids = new Set<string>()
  document.querySelectorAll<HTMLElement>('.outline-item-row[data-row-key]').forEach((row) => {
    const key = row.dataset.rowKey
    if (!key || !selectedIds.has(key)) return
    const blockId = row.dataset.rowBlockId
    if (blockId) ids.add(blockId)
  })
  return ids.size > 1 ? Array.from(ids) : null
}
