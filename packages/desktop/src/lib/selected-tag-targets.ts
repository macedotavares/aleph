import type { RowsModel } from './visible-rows.js'

/**
 * The selected rows among `blockIds`' renderings that stand for a placement,
 * read from the visible rows: the rows a tag applied to the selection opens when it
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
