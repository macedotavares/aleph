import { useCallback } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { fieldFocusKey, propertiesCollapseKey } from '../lib/property-keys.js'

/** One rendering of a block: an outline row, or a hoisted title. */
export interface PromptRendering {
  /** The row's collapse key; null for a hoisted title, which does not fold. */
  collapseKey: string | null
  /** The placement the row stands for; undefined for a hoisted title. */
  placementId: string | undefined
}

/**
 * The prompt a tag gives for the required fields it leaves empty (Stage 6,
 * `docs/plans/required-fields-prompt.md`).
 *
 * The block's Properties are the prompt. The rendering the tag was applied
 * on opens, and the caret goes to the first missing field's + row, where
 * typing starts the value and Escape hands the caret back to the row. A tag
 * that leaves nothing required empty changes nothing.
 */
export function useRequiredFieldPrompt() {
  const { ensureExpanded } = useCollapseContext()
  const { requestFocus } = useOutlinerContext()

  /** A tag just landed on `blockId` through `rendering`. */
  const promptAfterTag = useCallback(
    async (blockId: string, tag: string, rendering: PromptRendering) => {
      const missing = await localDataService.getMissingRequiredProps(blockId, tag)
      const first = missing[0]
      if (first === undefined) return
      if (rendering.collapseKey !== null) ensureExpanded(rendering.collapseKey)
      ensureExpanded(propertiesCollapseKey(blockId, rendering.placementId))
      requestFocus(fieldFocusKey(blockId, rendering.placementId, first.propertyId))
    },
    [ensureExpanded, requestFocus],
  )

  /**
   * A tag just landed on a selection: each row whose block now misses a
   * required field opens, and the caret stays where it is.
   */
  const openAfterTag = useCallback(
    async (rows: ReadonlyArray<{ blockId: string; placementId: string }>, tag: string) => {
      const blockIds = [...new Set(rows.map(r => r.blockId))]
      const missing = await Promise.all(
        blockIds.map(id => localDataService.getMissingRequiredProps(id, tag)),
      )
      const open = new Set(blockIds.filter((_, i) => (missing[i]?.length ?? 0) > 0))
      for (const row of rows) {
        if (!open.has(row.blockId)) continue
        ensureExpanded(row.placementId)
        ensureExpanded(propertiesCollapseKey(row.blockId, row.placementId))
      }
    },
    [ensureExpanded],
  )

  return { promptAfterTag, openAfterTag }
}
