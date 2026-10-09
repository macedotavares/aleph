import type { RowsModel } from './visible-rows.js'

/**
 * The block ids a "tag these N rows" gesture should apply to.
 *
 * Every row that can be selected — outline placements and property values
 * alike — is in the shell's visible-rows model with its block id and its
 * selection key. Tagging targets the BLOCK, so reading the rows dedupes
 * across both kinds: a clone selected at three placements counts once.
 *
 * Returns null when this is a single-row gesture, which is what the caller
 * passes to mean "no multi-select".
 */
export function selectedTagTargets(
  rows: RowsModel,
  rowKey: string,
  selectedIds: ReadonlySet<string>,
): string[] | null {
  if (selectedIds.size <= 1 || !selectedIds.has(rowKey)) return null
  const ids = new Set<string>()
  for (const row of rows.visible()) {
    if (selectedIds.has(row.key) && row.blockId !== null) ids.add(row.blockId)
  }
  return ids.size > 1 ? Array.from(ids) : null
}

/**
 * The selected rows among `blockIds`' renderings that stand for a placement,
 * read the same way: the rows a tag applied to the selection opens when it
 * leaves a required field empty (Stage 6). A value row has no placement and
 * stays as it is.
 */
export function selectedPlacementRows(
  rows: RowsModel,
  blockIds: readonly string[],
  selectedIds: ReadonlySet<string>,
): Array<{ blockId: string; placementId: string }> {
  const wanted = new Set(blockIds)
  const out: Array<{ blockId: string; placementId: string }> = []
  for (const row of rows.visible()) {
    if (!selectedIds.has(row.key) || row.blockId === null || !wanted.has(row.blockId) || row.placementId === null) continue
    out.push({ blockId: row.blockId, placementId: row.placementId })
  }
  return out
}
