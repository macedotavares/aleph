// Rows on the clipboard, landed (docs/plans/rows-on-the-clipboard.md): a
// paste or a Duplicate as one undo step, its rows open or closed as they
// were where they were copied, and the lists it touched in one commit.
// The row's editor and the selection both go through here; where the caret
// or the selection goes after is theirs.

import { useCallback, useRef } from 'react'
import type {
  ClipboardSourceRow,
  PasteRowsRequest,
  PastedRows,
  RowsClipboardPayload,
} from '@aleph/shared'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/history-store.js'

function readPayload(json: string | null): RowsClipboardPayload | null {
  if (json === null) return null
  try {
    return JSON.parse(json) as RowsClipboardPayload
  } catch {
    return null
  }
}

export function useRowsClipboard() {
  const { bump } = useDataVersion()
  const outlinerCtx = useOutlinerContext()
  const collapse = useCollapseContext()
  const collapseRef = useRef(collapse)
  collapseRef.current = collapse
  const outlinerCtxRef = useRef(outlinerCtx)
  outlinerCtxRef.current = outlinerCtx

  /** Each copied heading's open or closed state here, for the payload. */
  const collapsedOf = useCallback(
    (placements: Array<string | null>): boolean[] =>
      placements.map((p) => p !== null && collapseRef.current.isCollapsed(p)),
    [],
  )

  /**
   * One step, blur held off so no row the paste passes through cleans
   * itself up halfway; then the rows' open state, then one bump.
   * Null when the main process refused it (the caller rings the bell).
   */
  const land = useCallback(
    async (
      label: string,
      call: () => Promise<PastedRows>,
      openState: (result: PastedRows) => boolean[],
    ): Promise<PastedRows | null> => {
      let result: PastedRows | null = null
      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        try {
          result = await historyStore.batch(label, call, null)
        } catch (err) {
          console.warn('[clipboard] refused:', err)
          result = null
        }
        if (result === null) return
        const closed = openState(result)
        const updates = result.headingPlacements.flatMap((key, i) =>
          key === null ? [] : [{ key, collapsed: closed[i] ?? false }],
        )
        if (updates.length > 0) collapseRef.current.setManyCollapsed(updates)
        bump()
      })
      return result
    },
    [bump],
  )

  const paste = useCallback(
    (request: PasteRowsRequest) => {
      // Rows come in as they were where they were copied; text from outside, open.
      const collapsed = readPayload(request.payload)?.collapsed ?? []
      return land('paste-rows', () => localDataService.pasteRows(request), () => collapsed)
    },
    [land],
  )

  const duplicate = useCallback(
    (rows: ClipboardSourceRow[]) =>
      land(
        'duplicate-rows',
        () => localDataService.duplicateRows({ rows }),
        // Made on this page: each copy takes its source's state here.
        (result) => collapsedOf(result.sourcePlacements),
      ),
    [land, collapsedOf],
  )

  return { paste, duplicate, collapsedOf }
}
