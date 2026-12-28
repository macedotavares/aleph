import { useCallback, useEffect, type MutableRefObject } from 'react'
import {
  formatOrgFileLink,
  lastChildEdit,
  newBlockId,
  now,
  PROPERTIES_BLOCK_ID,
  TAGS_BLOCK_ID,
  type Block,
  type BlockWithPlacement,
  type SavedAsset,
} from '@aleph/shared'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { madeUnderKnown, readMadeUnder } from '../lib/child-tags.js'
import { inFile, lastInFile, madeBeside, plainBlock } from '../lib/file-order.js'
import { rowAt, type HeldList } from '../lib/held-list.js'
import { typeHeldKeysInto } from '../lib/held-keys.js'
import { editAtKey } from '../services/outline-edit.js'
import { createRowAt } from '../lib/new-row.js'
import { useIsTagBlock } from './useTagColors.js'

interface PageAddArgs {
  hoistedBlockId: string
  /** The page's block, once read: its kind and view say whether its row is made at the key. */
  hoistedBlock: Block | null | undefined
  /** The blocks above the page, root first. */
  hoistStack: string[]
  /** The tag the page's rows are under: a tag's page, or its Fields or Template. */
  tagContext: string | null
  /** A long list held in part (EA10). */
  partial: boolean
  pageItems: BlockWithPlacement[]
  heldRef: MutableRefObject<HeldList>
  showAddRow: boolean
  isTagPage: boolean
}

type EndArgs = Pick<PageAddArgs, 'hoistedBlockId' | 'hoistedBlock' | 'hoistStack' | 'tagContext' | 'partial' | 'pageItems' | 'heldRef'>

/**
 * A row made at a page's end at the key (P4, backlog #1885): the row after
 * the last row the window shows, with what the page gives its rows, landed
 * in the key's commit (`lastChildEdit`), and the read ahead it needs.
 */
function useEndAtKey({ hoistedBlockId, hoistedBlock, hoistStack, tagContext, partial, pageItems, heldRef }: EndArgs) {
  const ctx = useOutlinerContext()
  const { hiddenIn } = useDataVersion()
  const { isCollapsed } = useCollapseContext()
  const pageIsTag = useIsTagBlock(hoistedBlockId)

  // The row is made at the key where a row of the page makes its gestures
  // there (`atKeyRow`, useRowShape): not on a tag's page or under it, nor in
  // Properties, where the main process places a row by what it is.
  const atKeyPage =
    !ctx.readOnly && tagContext == null && !pageIsTag && ![...hoistStack, hoistedBlockId].some((id) => id === TAGS_BLOCK_ID || id === PROPERTIES_BLOCK_ID)

  // What a row made under the page takes, read ahead where its next row is
  // about to be made: the pointer or the caret coming to the + row. The
  // caret settling in one of the page's rows reads it too (`useReadAhead`).
  const readAhead = useCallback(() => {
    if (atKeyPage) readMadeUnder([hoistedBlockId])
  }, [atKeyPage, hoistedBlockId])

  // False before that read answers, and where the rule leaves the row to
  // the main process.
  const appendAtKey = useCallback((): boolean => {
    if (!atKeyPage || hoistedBlock == null) return false
    const takes = madeUnderKnown(hoistedBlockId)
    if (takes === undefined) return false
    const held = heldRef.current
    // A long list's last row, where a window holds it (EA10).
    const shownLast = partial ? (held.length === 0 ? null : rowAt(held, held.length - 1)) : (pageItems[pageItems.length - 1] ?? null)
    // The page's last row in the file, where a view shows another last, or some rows are left out.
    const last = shownLast === undefined ? undefined : lastInFile(inFile(pageItems, hiddenIn(hoistedBlockId), hoistedBlockId))
    const at = now()
    const madeId = newBlockId(at)
    const placementId = crypto.randomUUID()
    // A row a tag's Template gives rows to shows them where it opens as it's
    // made: the main process's way, which reads them, as for Enter.
    if (takes !== null && takes.facts.children > 0 && !isCollapsed(placementId)) return false
    const made = lastChildEdit(plainBlock(hoistedBlock), last, { blockId: madeId, placementId, at }, hiddenIn, takes)
    if (made === null || !editAtKey({ label: 'createBlock', ...madeBeside(made, hoistedBlockId, { end: 'last' }), primaryBlockId: madeId })) return false
    ctx.requestFocus(madeId)
    return true
  }, [atKeyPage, hoistedBlock, hoistedBlockId, heldRef, partial, pageItems, isCollapsed, hiddenIn, ctx])

  return { readAhead, appendAtKey }
}

/**
 * A row added at a page's end (docs/plans/split-outliner.md, seam 9): the +
 * row's click, its files, a key typed on it, and a key typed with nothing
 * focused (`aleph:start-row`). Each but the files makes its row at the key
 * once the window knows what a row made there takes (`useEndAtKey`).
 */
export function usePageAdd(args: PageAddArgs) {
  const { hoistedBlockId, showAddRow, isTagPage } = args
  const ctx = useOutlinerContext()
  const { bump } = useDataVersion()
  const { readAhead, appendAtKey } = useEndAtKey(args)

  const handleAppendChild = useCallback(async () => {
    if (appendAtKey()) return
    const newItem = await createRowAt(hoistedBlockId, { end: 'last' })
    bump()
    ctx.requestFocus(newItem.block.id)
  }, [appendAtKey, hoistedBlockId, bump, ctx])

  // Files attached on the outline's + row — right-click's "Attach file…",
  // or a drop — land as one row per file at the end, the shape a drop on
  // empty space makes (A2, docs/plans/attachments.md).
  const handleAttachFiles = useCallback(
    async (saved: SavedAsset[]) => {
      for (const f of saved) await createRowAt(hoistedBlockId, { end: 'last' }, formatOrgFileLink(f.relPath, f.fileName))
      bump()
    },
    [hoistedBlockId, bump],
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
      detail.start ??= handleAppendChild
    }
    container.addEventListener('aleph:start-row', offer)
    return () => {
      container.removeEventListener('aleph:start-row', offer)
    }
  }, [ctx.containerRef, offersStart, handleAppendChild])

  return { handleAppendChild, handleAttachFiles, typeFirstChild, readAhead }
}
