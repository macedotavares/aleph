import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useSelectionContext } from '../contexts/SelectionContext.js'
import { rememberAction } from '../lib/last-action.js'
import { selectedPlacementRows } from '../lib/selected-tag-targets.js'
import { historyStore } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { useRequiredFieldPrompt } from './useRequiredFieldPrompt.js'

/**
 * A tag on several blocks, or off them, as one undo step and one call
 * (backlog #112, docs/plans/rows-toolbar.md, part 2): Add tag and Remove tag
 * on the rows' toolbar, and a tag picked on a selected row's own tag input.
 * Adding skips the blocks that carry the tag already, and opens the selected
 * rows onto the fields it brings; taking it off reaches the blocks given,
 * which the caller reads as the ones that carry it. Each is remembered for
 * Repeat (#144). Resolves to how many blocks changed.
 */
export function useTagBlocks(): {
  tagBlocks: (blockIds: readonly string[], tag: string) => Promise<number>
  untagBlocks: (blockIds: readonly string[], tag: string) => Promise<number>
} {
  const { bump } = useDataVersion()
  const { rows } = useOutlinerContext()
  const { selectedIds } = useSelectionContext()
  const { openAfterTag } = useRequiredFieldPrompt()

  const tagBlocks = useCallback(
    async (blockIds: readonly string[], tag: string) => {
      const tagged = await historyStore.batch('multi-add-tag', () => localDataService.addTagToBlocks(tag, [...blockIds]), blockIds[0] ?? null)
      rememberAction({ kind: 'tag', tag })
      bump()
      // A selection opens the rows a required field is missing on, and leaves the caret.
      if (blockIds.length > 1) void openAfterTag(selectedPlacementRows(rows, blockIds, selectedIds), tag)
      return tagged.length
    },
    [bump, openAfterTag, rows, selectedIds],
  )

  const untagBlocks = useCallback(
    async (blockIds: readonly string[], tag: string) => {
      if (blockIds.length === 0) return 0
      await historyStore.batch('multi-remove-tag', () => localDataService.removeTagFromBlocks(tag, [...blockIds]), blockIds[0] ?? null)
      rememberAction({ kind: 'untag', tag })
      bump()
      return blockIds.length
    },
    [bump],
  )

  return { tagBlocks, untagBlocks }
}
