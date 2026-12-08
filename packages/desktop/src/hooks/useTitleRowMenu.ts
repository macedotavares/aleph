import { useCallback, useRef, useState, type MutableRefObject, type RefObject } from 'react'
import { ANCHOR_BLOCK_IDS, TAGS_BLOCK_ID, type BlockWithPlacement } from '@aleph/shared'
import { setCursorAtEnd } from '../lib/editor-dom.js'
import { localDataService } from '../services/local-data-service.js'
import type { useBlock } from './useBlock.js'
import { useDeleteRendering } from './useDeleteRendering.js'
import { useListTasks } from './useListTasks.js'
import { useRowsClipboard } from './useRowsClipboard.js'
import { useRowUnder } from './useRowUnder.js'
import { useTagWave } from './useTagWave.js'
import { useTaskActions } from './useTaskActions.js'

interface TitleRowMenuArgs {
  ref: RefObject<HTMLDivElement>
  blockId: string
  block: ReturnType<typeof useBlock>['block']
  ancestorIds: string[]
  forwardedRef: React.ForwardedRef<HTMLDivElement>
  /** The block's decoration offers a checkbox (`Decoration.task`). */
  takesTask: boolean
  onDeleted: () => void
  /** Cmd+Enter on the title, set once the row under the parent is known. */
  taskCmdEnterRef: MutableRefObject<() => void>
  /** A task's prefix typed first makes the title a task (`typedTaskPrefix`); null while it can't. */
  taskPrefixRef: MutableRefObject<(() => void) | null>
}

interface TitleTaskArgs extends Pick<TitleRowMenuArgs, 'blockId' | 'block' | 'takesTask' | 'taskCmdEnterRef' | 'taskPrefixRef'> {
  /** The row the title stands for (`useRowUnder`). */
  row: BlockWithPlacement | null
  parentId: string | null
}

// The checkbox (O8), on the same terms as the row the title stands for:
// content with a place of its own. A tag block and a container take none.
function useTitleTask({ blockId, block, takesTask, row, parentId, taskCmdEnterRef, taskPrefixRef }: TitleTaskArgs) {
  const taskable = takesTask && row !== null && (block?.kind ?? null) === null && parentId !== TAGS_BLOCK_ID
  const taskState = taskable ? (block?.task ?? null) : null
  const taskActions = useTaskActions(blockId, taskState, taskable)
  taskCmdEnterRef.current = taskActions.cmdEnter
  taskPrefixRef.current = taskable && taskState === null ? taskActions.typedPrefix : null
  // The count of finished tasks under it, as its row shows it: counted by
  // the main process, so a long list held in part counts every row (EA10).
  const taskCount = useListTasks(blockId)
  return { taskable, taskState, taskActions, taskCount }
}

/**
 * What the hoisted title's menu acts on (docs/plans/split-outliner.md, seam
 * 5): the row the title stands for, the menu and its anchor, the tag input,
 * Duplicate, Delete and the checkbox.
 */
export function useTitleRowMenu({ ref, blockId, block, ancestorIds, forwardedRef, takesTask, onDeleted, taskCmdEnterRef, taskPrefixRef }: TitleRowMenuArgs) {
  // The right-click menu: the row's menu, through the same component. The
  // title stands for the block's row in the parent view — the placement
  // under the breadcrumb parent, which is the canonical one for a clone — so
  // Move to… and Delete act on that row. An anchor is a main section and has
  // no menu, the same as its section title.
  const parentId = ancestorIds[ancestorIds.length - 1] ?? null
  const grandparentId = ancestorIds[ancestorIds.length - 2] ?? null
  const row = useRowUnder(blockId, parentId)
  // The title's Duplicate, as the row's (docs/plans/rows-on-the-clipboard.md).
  const rowsClipboard = useRowsClipboard()
  const hasMenu = !ANCHOR_BLOCK_IDS.has(blockId)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  useTagWave(blockId, () => wrapperRef.current?.querySelector<HTMLElement>('.hoist-title') ?? null)
  const setWrapper = useCallback(
    (el: HTMLDivElement | null) => {
      wrapperRef.current = el
      if (typeof forwardedRef === 'function') forwardedRef(el)
      else if (forwardedRef) forwardedRef.current = el
    },
    [forwardedRef],
  )
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  const [menuPill, setMenuPill] = useState<HTMLElement | null>(null)
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const closeMenu = useCallback(() => {
    setMenuPos(null)
  }, [])
  const closeTagInput = useCallback(() => {
    setTagInputOpen(false)
  }, [])
  // Closed by a key or a pick, the tag input gives the caret back to the
  // title, at its end, as a row's gives it back to the row (2026-10-11).
  const giveCaretBackFromTagInput = useCallback(() => {
    requestAnimationFrame(() => {
      const el = ref.current
      if (!el) return
      el.focus()
      setCursorAtEnd(el)
    })
  }, [ref])
  const { deleteRendering, confirmDialog: tagDeleteDialog } = useDeleteRendering(onDeleted)

  const task = useTitleTask({ blockId, block, takesTask, row, parentId, taskCmdEnterRef, taskPrefixRef })

  const handleContextMenu = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!hasMenu) return
      // The settings rows of a hoisted definition are their own controls.
      if (e.target instanceof Element && e.target.closest('.settings-rows')) return
      e.preventDefault()
      const pill = e.target instanceof Element ? e.target.closest<HTMLElement>('.inline-link[data-link-id]') : null
      setMenuPill(pill && ref.current?.contains(pill) ? pill : null)
      setMenuPos({ x: e.clientX, y: e.clientY })
    },
    [hasMenu, ref],
  )

  const handleDelete = useCallback(async () => {
    if (!row || !parentId) return
    // What collapses a sole-link wrapper parent the delete leaves empty: its
    // own placement, one level further up.
    const parentRow = grandparentId ? (await localDataService.getChildren(grandparentId)).find((c) => c.block.id === parentId) : undefined
    await deleteRendering({
      blockId,
      content: row.block.content,
      placement: row.placement,
      parentBlockId: parentId,
      parentPlacementId: parentRow?.placement.id ?? null,
      grandparentBlockId: grandparentId,
    })
  }, [row, parentId, grandparentId, blockId, deleteRendering])

  return {
    parentId,
    row,
    rowsClipboard,
    hasMenu,
    wrapperRef,
    setWrapper,
    menuPos,
    menuPill,
    tagInputOpen,
    setTagInputOpen,
    closeMenu,
    closeTagInput,
    giveCaretBackFromTagInput,
    tagDeleteDialog,
    ...task,
    handleContextMenu,
    handleDelete,
  }
}
