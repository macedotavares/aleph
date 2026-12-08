import { useCallback, useEffect, type MutableRefObject } from 'react'
import { formatOrgFileLink, generateKeyBetween, type BlockWithPlacement, type SavedAsset } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import type { HeldList } from '../lib/held-list.js'
import { typeHeldKeysInto } from '../lib/held-keys.js'
import { localDataService } from '../services/local-data-service.js'
import { listEnd } from './useChildren.js'

interface PageAddArgs {
  hoistedBlockId: string
  /** A long list held in part (EA10). */
  partial: boolean
  pageItems: BlockWithPlacement[]
  heldRef: MutableRefObject<HeldList>
  showAddRow: boolean
  isTagPage: boolean
}

/**
 * A row added at a page's end (docs/plans/split-outliner.md, seam 9): the +
 * row's click, its files, a key typed on it, and a key typed with nothing
 * focused (`aleph:start-row`).
 */
export function usePageAdd({ hoistedBlockId, partial, pageItems, heldRef, showAddRow, isTagPage }: PageAddArgs) {
  const ctx = useOutlinerContext()
  const { bump } = useDataVersion()

  // The list's last row's position: a long list's read from its end when no
  // window holds it (EA10).
  const lastPosition = useCallback(async (): Promise<string | null> => {
    if (!partial) return pageItems[pageItems.length - 1]?.placement.position ?? null
    return listEnd(hoistedBlockId, heldRef.current)
  }, [partial, pageItems, hoistedBlockId, heldRef])

  const handleAppendChild = useCallback(async () => {
    const lastPos = await lastPosition()
    const newItem = await localDataService.createBlock('', null, hoistedBlockId, generateKeyBetween(lastPos, null))
    bump()
    ctx.requestFocus(newItem.block.id)
  }, [hoistedBlockId, lastPosition, bump, ctx])

  // Files attached on the outline's + row — right-click's "Attach file…",
  // or a drop — land as one row per file at the end, the shape a drop on
  // empty space makes (A2, docs/plans/attachments.md).
  const handleAttachFiles = useCallback(
    async (saved: SavedAsset[]) => {
      let last = await lastPosition()
      for (const f of saved) {
        const key = generateKeyBetween(last, null)
        await localDataService.createBlock(formatOrgFileLink(f.relPath, f.fileName), null, hoistedBlockId, key)
        last = key
      }
      bump()
    },
    [hoistedBlockId, lastPosition, bump],
  )

  // A key typed on the + of an empty outline starts its first row with it.
  // The keys are held until that row's editor has focus.
  const typeFirstChild = useCallback(
    (char: string) => {
      void typeHeldKeysInto((editor) => editor.dataset.blockId !== undefined && editor.dataset.titleRow === undefined, handleAppendChild, char)
    },
    [handleAppendChild],
  )

  // Readier for input (your answer of 2026-10-08): a printable key typed
  // with nothing focused starts a row at the page's end, where the + row
  // would. The focus keeper (`useFocusKeeper`) asks the page for the start
  // through this event on the shell's container; a page that offers no +
  // row (a tag's, a search node's, the Library's, a year's or a month's,
  // a past version) offers nothing, and the key stays the page's.
  const offersStart = showAddRow && !isTagPage && !ctx.readOnly
  useEffect(() => {
    const container = ctx.containerRef.current
    if (!container || !offersStart) return
    const offer = (e: Event) => {
      const detail = (e as CustomEvent<{ start?: () => Promise<void> }>).detail
      if (detail.start === undefined) detail.start = handleAppendChild
    }
    container.addEventListener('aleph:start-row', offer)
    return () => {
      container.removeEventListener('aleph:start-row', offer)
    }
  }, [ctx.containerRef, offersStart, handleAppendChild])

  return { handleAppendChild, handleAttachFiles, typeFirstChild }
}
