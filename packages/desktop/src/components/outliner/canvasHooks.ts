import React, { useEffect, useRef, useState } from 'react'
import { chipPageId } from '../../lib/file-nodes.js'
import {
  LIBRARY_BLOCK_ID,
  ROWS_CLIPBOARD_MIME,
  generateKeyBetween,
  type ClipboardSourceRow,
  type CopiedRows,
  type PasteTarget,
  type TaskState,
} from '@aleph/shared'
import { useSelectionContext } from '../../contexts/SelectionContext.js'
import { useCollapseContext } from '../../contexts/CollapseContext.js'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { useDataVersion } from '../../contexts/DataVersion.js'
import { localDataService, rawLocalDataService } from '../../services/local-data-service.js'
import { chromeInset } from '../../lib/chrome.js'
import { fieldAddressOf } from '../../lib/property-keys.js'
import { edgeScrollDelta, outlineScroller } from '../../lib/edge-scroll.js'
import { focusedRowKey, parentRow, rangeKeys, topMostSelected, visibleRows } from '../../lib/selection-rows.js'
import {
  historyStore,
  recordRemovePropertyValue,
  recordDeleteRendering,
  recordDissolveLibraryNode,
  recordSetTaskState,
  recordReorderPropertyValues,
  recordMovePlacement,
  recordReifyPlacementToWrapper,
} from '../../services/history/index.js'
import { maybeCollapseWrapper } from '../../lib/wrapper-collapse.js'
import { IS_MAC, isMacContextClick, isModKey } from '../../lib/keys.js'
import { registerSelectAll, takePasteAsClones } from '../../lib/edit-menu.js'
import { ringRowBell } from '../../lib/row-bell.js'
import { useRowsClipboard } from '../../hooks/useRowsClipboard.js'
import { useLibraryDissolve } from '../../hooks/useLibraryDissolve.js'

// Marquee (rectangle) selection. Mousedown on outliner whitespace starts a
// drag; rows whose bounding box intersects the rectangle become selected.
// Mousedown on a contentEditable / button / link / pill is left alone so
// native text-selection and clicks still work — and clears any prior marquee
// selection so the visual state matches the user's intent.
interface MarqueeRect { x: number; y: number; w: number; h: number }

interface MarqueeState {
  rect: MarqueeRect | null
  active: boolean
}

export function useMarqueeSelection(containerRef: React.RefObject<HTMLDivElement>): MarqueeState {
  const [rect, setRect] = useState<MarqueeRect | null>(null)
  const [active, setActive] = useState(false)
  const { selectedIds, setSelectedIds, clear, anchorRef } = useSelectionContext()
  // Read by the Cmd and Shift gestures, which start from what is selected.
  const selectedRef = useRef(selectedIds)
  selectedRef.current = selectedIds

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // Where the drag started, in the scroller's CONTENT coordinates, so the
    // rectangle stays pinned to the rows it began on while the view
    // auto-scrolls under it.
    let dragStart: { x: number; contentY: number } | null = null
    let pointer = { x: 0, y: 0 }
    let dragging = false
    // When mousedown lands inside a contenteditable, we let native text
    // selection run as long as the cursor stays within that editor — this
    // preserves "drag to select text within a block". The moment the cursor
    // leaves that editor, we promote the gesture to a marquee so the user
    // can extend selection across multiple blocks.
    let originEditor: HTMLElement | null = null
    let inMarqueeMode = false
    // A Cmd gesture adds to what was selected: a Cmd+drag unions its hits
    // with `additiveBase`, a Cmd+click toggles `pendingToggle` in it.
    let additiveBase: Set<string> | null = null
    let pendingToggle: string | null = null
    let scrollRaf: number | null = null
    const THRESHOLD = 4
    const scroller = outlineScroller(container)

    function isClickableTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false
      // [draggable="true"] is here so native HTML5 DnD on any handle
      // takes priority over starting a marquee — without it, the
      // marquee's preventDefault on mousedown cancels the drag init.
      // `.block-editor-input[contenteditable="false"]` covers pill-mode
      // content cells: they're not text editors, so marquee shouldn't
      // start there, but they DO need their own mousedown / dblclick
      // sequence (the pill's double-click-to-edit gesture). Without
      // this, marquee's preventDefault would suppress the dblclick.
      // `.outline-item-row.is-pill-mode` covers the row's whitespace
      // around the pill content — clicks there reify the placement
      // into a wrapper block, and we need the click event to fire
      // (WebKit suppresses click after a preventDefault'd mousedown).
      // `.attachment-image` and `.file-chip`: an image figure's click opens
      // the lightbox and its thumb drags a resize; a chip's press toggles
      // or opens (A2, docs/plans/attachments.md). A marquee starting there
      // would eat the click pair under its shield.
      return !!target.closest(
        'button, a, input, textarea, select, label, [role="button"], [draggable="true"], .inline-link, .block-tag, .outline-item-bullet, .block-editor-input[contenteditable="false"], .outline-item-row.is-pill-mode, .attachment-image, .file-chip'
      )
    }

    // Elements whose own Cmd / Shift click means something: Cmd+click on a
    // URL opens it, on a link it navigates, on a bullet it folds the row. A
    // modified click anywhere else on a row selects.
    function keepsModifiedClick(target: HTMLElement): boolean {
      return !!target.closest(
        'button, a, input, textarea, select, label, [role="button"], .inline-link, .auto-link, .block-tag, .outline-item-bullet',
      )
    }

    function rowAt(target: HTMLElement): HTMLElement | null {
      const row = target.closest<HTMLElement>('.outline-item-row[data-row-key]')
      if (!row || !container!.contains(row) || row.closest('.search-setup-panel')) return null
      return row
    }

    function blurActive() {
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
        document.activeElement.blur()
      }
    }

    function promoteToMarquee() {
      inMarqueeMode = true
      setActive(true)
      // Wipe whatever text the native selection grabbed before we took over.
      document.getSelection()?.removeAllRanges()
    }

    function beginTracking(e: MouseEvent) {
      dragStart = { x: e.clientX, contentY: e.clientY + scroller.scrollTop }
      pointer = { x: e.clientX, y: e.clientY }
      dragging = false
      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
    }

    function handleMouseDown(e: MouseEvent) {
      if (e.button !== 0 || isMacContextClick(e)) return
      if (!(e.target instanceof HTMLElement)) return
      // Sidebar and titlebar clicks are owned by the chrome — never start a
      // marquee from there. The titlebar matters now that content scrolls
      // beneath it: a press on the bar is a press on chrome, not on the row
      // that happens to be behind it.
      if (e.target.closest('.sidebar')) return
      if (e.target.closest('.main-titlebar')) return
      // Popovers are portaled to <body> and own their clicks.
      if (e.target.closest('.overlay-surface')) return

      const row = rowAt(e.target)
      const modified = isModKey(e)

      // Cmd: a click toggles the row, a drag adds a marquee's rows. With
      // nothing selected yet, the row being edited joins first, so the
      // gesture reads "this one too".
      if (modified && !keepsModifiedClick(e.target)) {
        const base = new Set(selectedRef.current)
        const editing = focusedRowKey()
        if (base.size === 0 && editing) base.add(editing)
        additiveBase = base
        pendingToggle = row?.dataset.rowKey ?? null
        originEditor = null
        blurActive()
        promoteToMarquee()
        e.preventDefault()
        beginTracking(e)
        return
      }

      // Shift+click on another row selects the range from the anchor. In
      // the row being edited it stays the editor's: extend the text.
      if (e.shiftKey && row && !keepsModifiedClick(e.target)) {
        const key = row.dataset.rowKey!
        const editing = focusedRowKey()
        if (editing === key) return
        const rows = visibleRows(container!)
        const firstSelected = rows.find((r) => selectedRef.current.has(r.dataset.rowKey ?? ''))
        const anchor = anchorRef.current ?? firstSelected?.dataset.rowKey ?? editing
        e.preventDefault()
        blurActive()
        if (!anchor) {
          anchorRef.current = key
          setSelectedIds(new Set([key]))
          return
        }
        anchorRef.current = anchor
        setSelectedIds(new Set(rangeKeys(rows, anchor, key)))
        return
      }

      if (isClickableTarget(e.target)) {
        // Buttons / links / pills handle themselves. Drop any prior marquee
        // selection so the click feels clean.
        clear()
        return
      }
      additiveBase = null
      pendingToggle = null
      inMarqueeMode = false
      originEditor = e.target.closest('[contenteditable="true"]') as HTMLElement | null

      if (originEditor) {
        // Started on text. Let the browser run text selection inside this
        // editor. We'll promote to marquee in handleMouseMove if the cursor
        // exits the editor.
        clear()
      } else {
        // Started on whitespace. Start the marquee right away.
        // `e.preventDefault()` below blocks the browser's default focus
        // shift, which has the side-effect of pinning focus on whatever
        // was focused before — including a pill row that's in edit
        // mode. That kept blur from firing, so the row never exited
        // edit mode. Force-blur first so handleBlur runs and edit-mode
        // state (isEditingPill, the `is-pill-editing` class, the
        // unwrapped clone-pill rendering) cleans up before marquee
        // takes over.
        blurActive()
        promoteToMarquee()
        e.preventDefault()
      }
      beginTracking(e)
    }

    // Rectangle from the drag start (pinned to content) to the pointer, and
    // the rows it crosses.
    function updateMarquee() {
      if (!dragStart) return
      const startY = dragStart.contentY - scroller.scrollTop
      // Rows scrolled under the titlebar are still laid out — they are just
      // behind frosted glass. Clamping the POINTER to the first visible line
      // keeps a marquee dragged up into the bar from picking up rows the
      // user cannot see. The start is not clamped: it is pinned to the row
      // the drag began on, which auto-scroll may have carried out of view,
      // and the rows between still belong to the sweep.
      const pointerY = Math.max(pointer.y, chromeInset())
      const x = Math.min(pointer.x, dragStart.x)
      const y = Math.min(pointerY, startY)
      const w = Math.abs(pointer.x - dragStart.x)
      const h = Math.abs(pointerY - startY)
      setRect({ x, y, w, h })

      const right = x + w
      const bottom = y + h
      const top = y
      const hits = new Set<string>(additiveBase ?? [])
      for (const row of visibleRows(container!)) {
        const r = row.getBoundingClientRect()
        if (r.right >= x && r.left <= right && r.bottom >= top && r.top <= bottom) {
          const key = row.dataset.rowKey
          if (key) hits.add(key)
        }
      }
      setSelectedIds(hits)
    }

    // Near the top or bottom edge the view scrolls, and the marquee keeps
    // selecting as rows pass under the pointer.
    function autoScrollTick() {
      const dy = edgeScrollDelta(pointer.y, scroller)
      if (!dragging || dy === 0) {
        scrollRaf = null
        return
      }
      scroller.scrollBy(0, dy)
      updateMarquee()
      scrollRaf = requestAnimationFrame(autoScrollTick)
    }

    function stopAutoScroll() {
      if (scrollRaf !== null) cancelAnimationFrame(scrollRaf)
      scrollRaf = null
    }

    function handleMouseMove(e: MouseEvent) {
      if (!dragStart) return
      pointer = { x: e.clientX, y: e.clientY }

      // If we started inside a text editor, decide whether the gesture has
      // become a multi-block drag yet. Once the cursor leaves the origin
      // editor, switch to marquee — the shield mounts on the next render
      // and everything from here on out is the same as a whitespace drag.
      if (!inMarqueeMode) {
        if (originEditor) {
          const under = document.elementFromPoint(e.clientX, e.clientY)
          if (under && originEditor.contains(under)) {
            // Still inside the origin editor — native text selection owns
            // this gesture.
            return
          }
          promoteToMarquee()
        }
      }

      if (!dragging) {
        const startY = dragStart.contentY - scroller.scrollTop
        if (Math.hypot(e.clientX - dragStart.x, e.clientY - startY) < THRESHOLD) return
        dragging = true
        document.getSelection()?.removeAllRanges()
      }
      e.preventDefault()
      updateMarquee()
      if (scrollRaf === null && edgeScrollDelta(pointer.y, scroller) !== 0) {
        scrollRaf = requestAnimationFrame(autoScrollTick)
      }
    }

    function handleMouseUp() {
      const wasDragging = dragging
      const wasMarquee = inMarqueeMode
      const base = additiveBase
      const toggle = pendingToggle
      dragStart = null
      dragging = false
      inMarqueeMode = false
      originEditor = null
      additiveBase = null
      pendingToggle = null
      stopAutoScroll()
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      if (!wasMarquee) {
        // Gesture stayed inside an editor (or was a plain click on text).
        // Native text selection / focus already happened — leave it alone.
        return
      }
      setRect(null)
      setActive(false)
      if (base !== null) {
        if (!wasDragging) {
          // Cmd+click: toggle the row in what was there.
          const next = new Set(base)
          if (toggle !== null) {
            if (next.has(toggle)) next.delete(toggle)
            else {
              next.add(toggle)
              anchorRef.current = toggle
            }
          }
          setSelectedIds(next)
        }
        return
      }
      if (!wasDragging) {
        // Marquee was armed but the user never crossed the threshold — treat
        // as a plain click on whitespace and clear any prior selection.
        clear()
        return
      }
      // A fresh marquee's first row is where Shift+click measures from.
      const first = visibleRows(container!).find((r) => selectedRef.current.has(r.dataset.rowKey ?? ''))
      anchorRef.current = first?.dataset.rowKey ?? null
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') clear()
    }

    // The caret going back into a row (↑, ↓ or Enter after a keyboard
    // selection) ends the selection, as in Tana and Logseq. Left on, the row
    // read as selected under the caret, and the selection's keys still acted
    // on every selected row: Backspace deleted them all. Every gesture that
    // selects rows blurs the editor first, so none of them lands here.
    function handleFocusIn(e: FocusEvent) {
      const t = e.target as HTMLElement | null
      if (t?.matches?.('[contenteditable="true"][data-block-id], [data-pill-widget][data-block-id]')) clear()
    }

    // Listen at the document level — drags often start in the empty area to
    // the right of the .outliner column (inside .app-main), and a listener
    // scoped to .outliner would never see those mousedowns.
    document.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('keydown', handleKeyDown)
    container.addEventListener('focusin', handleFocusIn)
    return () => {
      stopAutoScroll()
      container.removeEventListener('focusin', handleFocusIn)
      document.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [containerRef, setSelectedIds, clear, anchorRef])

  return { rect, active }
}

// Keyboard actions on the active marquee selection. Backspace/Delete trash
// every selected block; Cmd/Ctrl+ArrowUp/Down shift the selected placements
// up/down within their parent (each one gets the existing single-block move
// applied, processed in DOM order so a contiguous group migrates as a unit).
// Returns the dialog a delete of Library rows may open, for the canvas to
// render.
export function useSelectionActions(
  containerRef: React.RefObject<HTMLDivElement>,
  // The page the outline shows: a paste or Select All with nothing focused
  // lands there. Null for a shell that isn't a page (the graph's preview).
  pageId: string | null = null,
): React.ReactNode {
  const { selectedIds, setSelectedIds, clear, anchorRef, actionsRef } = useSelectionContext()
  const rowsClipboard = useRowsClipboard()
  const rowsClipboardRef = useRef(rowsClipboard)
  rowsClipboardRef.current = rowsClipboard
  const pageIdRef = useRef(pageId)
  pageIdRef.current = pageId
  const { requestDissolve, confirmDialog } = useLibraryDissolve()
  const requestDissolveRef = useRef(requestDissolve)
  requestDissolveRef.current = requestDissolve
  const { ensureExpanded } = useCollapseContext()
  const ensureExpandedRef = useRef(ensureExpanded)
  ensureExpandedRef.current = ensureExpanded
  const { bump } = useDataVersion()
  const outlinerCtx = useOutlinerContext()
  // Avoid reattaching the keydown listener on every selection change.
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds
  const outlinerCtxRef = useRef(outlinerCtx)
  outlinerCtxRef.current = outlinerCtx

  useEffect(() => {
    async function deleteSelected() {
      const keys = selectedIdsRef.current
      if (keys.size === 0) return
      const container = containerRef.current
      if (!container) return
      // Resolve each selected row-key to the action it implies:
      // - value rows  → removePropertyValue (trashing the underlying orphan
      //   leaves the value visible on next reload)
      // - Library entries (a top-level Library row, or a search result
      //   showing one) → dissolve the node (O7): what used it keeps plain
      //   text, after a warning when anything does
      // - every other row → deleteRendering, where the main process decides
      //   between detaching this placement and trashing the node
      const valueIds: string[] = []
      const renderings: HTMLElement[] = []
      const libraryRows: HTMLElement[] = []
      // A selected row inside a selected row goes with it: deleting both
      // would remove the child twice (O3).
      topMostSelected(container, keys).forEach((row) => {
        const valueId = row.dataset.propertyValueId
        if (valueId) {
          valueIds.push(valueId)
          return
        }
        if (!row.dataset.placementId || !row.dataset.rowBlockId) return
        if (row.dataset.libraryEntry === 'true') libraryRows.push(row)
        else renderings.push(row)
      })
      const run = async () => {
        // Wrap in blur-suppression so handleBlur on momentarily-blurred editors
        // doesn't auto-trash empty blocks or convert sole-link blocks to clones
        // (which would multiply placements per action). One history batch so
        // the whole multi-row delete reverses in a single Cmd+Z.
        await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
          await historyStore.batch('selection-delete', async () => {
            // Capture pre-state for value rows before we delete them — the
            // recorded service can't read it on its own.
            for (const valueId of valueIds) {
              const meta = readValuePreState(container, valueId)
              if (meta) {
                await recordRemovePropertyValue(valueId, fieldAddressOf(meta.propertyId), meta.value, meta.refBlockId)
              } else {
                await rawLocalDataService.removePropertyValue(valueId)
              }
            }
            for (const row of renderings) {
              const placementId = row.dataset.placementId!
              const parentId = row.dataset.parentBlockId ?? null
              const position = parentId === null
                ? ''
                : (await localDataService.getChildren(parentId)).find((c) => c.placement.id === placementId)
                    ?.placement.position ?? ''
              await recordDeleteRendering(placementId, row.dataset.rowBlockId!, parentId, position)
            }
            for (const row of libraryRows) await recordDissolveLibraryNode(row.dataset.rowBlockId!)
          }, null)
          bump()
          clear()
        })
      }
      if (libraryRows.length === 0) {
        await run()
        return
      }
      await requestDissolveRef.current(
        libraryRows.map((r) => r.dataset.rowBlockId!),
        libraryRows.map((r) => r.querySelector<HTMLElement>('.block-editor-input')?.textContent ?? ''),
        run,
      )
    }

    async function moveSelected(direction: 'up' | 'down') {
      const container = containerRef.current
      if (!container) return
      const ids = selectedIdsRef.current
      if (ids.size === 0) return

      // DOM order matches visual order; for "up" we process top-to-bottom so
      // a group of contiguous selected siblings migrates upward as a unit.
      // For "down" we reverse so the group migrates downward as a unit.
      const rows = Array.from(
        container.querySelectorAll<HTMLElement>('.outline-item-row[data-row-key]'),
      )
      let selectedRows = rows.filter((r) => {
        const key = r.dataset.rowKey
        return !!key && ids.has(key)
      })
      if (direction === 'down') selectedRows = selectedRows.reverse()

      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        await historyStore.batch('selection-move', async () => {
          // Property-value rows reorder via reorderPropertyValues, not
          // movePlacement — they're not in the placements table. Group
          // selected value rows by property, compute the new order in one
          // shot per property, dispatch a single reorder call. The shift
          // rule mirrors the placement loop: each contiguous run of
          // selected siblings migrates by one slot in the chosen direction.
          const valueSelectionByProperty = new Map<string, Set<string>>()
          for (const row of selectedRows) {
            const valueId = row.dataset.propertyValueId
            const propertyId = row.dataset.propertyId
            if (!valueId || !propertyId) continue
            let set = valueSelectionByProperty.get(propertyId)
            if (!set) {
              set = new Set<string>()
              valueSelectionByProperty.set(propertyId, set)
            }
            set.add(valueId)
          }
          for (const [propertyId, selectedSet] of valueSelectionByProperty) {
            const propertyRows = Array.from(
              container.querySelectorAll<HTMLElement>(
                `.outline-item-row[data-property-id="${CSS.escape(propertyId)}"]`,
              ),
            )
            const ordered = propertyRows
              .map((r) => r.dataset.propertyValueId)
              .filter((v): v is string => !!v)
            if (ordered.length < 2) continue
            const before = [...ordered]
            // Single-pass swap: every selected row whose neighbor in the
            // direction is unselected swaps with that neighbor.
            if (direction === 'up') {
              for (let i = 1; i < ordered.length; i++) {
                if (selectedSet.has(ordered[i]!) && !selectedSet.has(ordered[i - 1]!)) {
                  ;[ordered[i - 1], ordered[i]] = [ordered[i]!, ordered[i - 1]!]
                }
              }
            } else {
              for (let i = ordered.length - 2; i >= 0; i--) {
                if (selectedSet.has(ordered[i]!) && !selectedSet.has(ordered[i + 1]!)) {
                  ;[ordered[i], ordered[i + 1]] = [ordered[i + 1]!, ordered[i]!]
                }
              }
            }
            await recordReorderPropertyValues(propertyId, before, ordered)
          }

          for (const row of selectedRows) {
            const placementId = row.dataset.placementId
            const parentBlockId = row.dataset.parentBlockId
            if (!placementId || !parentBlockId) continue

            const siblings = await localDataService.getChildren(parentBlockId)
            const idx = siblings.findIndex((s) => s.placement.id === placementId)
            if (idx === -1) continue

            let newPos: string
            const oldPos = siblings[idx]!.placement.position
            if (direction === 'up') {
              if (idx === 0) continue
              const prev = siblings[idx - 1]!
              const beforePrev = siblings[idx - 2]
              newPos = generateKeyBetween(beforePrev?.placement.position ?? null, prev.placement.position)
            } else {
              if (idx === siblings.length - 1) continue
              const next = siblings[idx + 1]!
              const afterNext = siblings[idx + 2]
              newPos = generateKeyBetween(next.placement.position, afterNext?.placement.position ?? null)
            }

            await recordMovePlacement(placementId, parentBlockId, oldPos, parentBlockId, newPos)
          }
        })
        bump()
      })
    }

    // Tree rows of the selection a structural batch acts on: top-most, with
    // a placement (a value row has none), in visible order.
    function structuralRows(): HTMLElement[] {
      const container = containerRef.current
      if (!container) return []
      return topMostSelected(container, selectedIdsRef.current).filter(
        (r) => !!r.dataset.placementId && !!r.dataset.parentBlockId && !r.dataset.propertyValueId,
      )
    }

    // Tab on a selection (O3): each run of selected siblings goes to the end
    // of the nearest unselected sibling above it, as single-row Tab does.
    async function indentSelected() {
      const rows = structuralRows()
      if (rows.length === 0) return
      const keys = selectedIdsRef.current
      const touched = new Set<string>()
      const nodes = new Set<string>()
      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        await historyStore.batch('selection-indent', async () => {
          for (const row of rows) {
            const placementId = row.dataset.placementId!
            const parentId = row.dataset.parentBlockId!
            // The Library files itself (O7): its rows stay at its top level.
            if (parentId === LIBRARY_BLOCK_ID) continue
            const siblings = await localDataService.getChildren(parentId)
            const idx = siblings.findIndex((c) => c.placement.id === placementId)
            if (idx <= 0) continue
            let targetIdx = idx - 1
            while (targetIdx >= 0 && keys.has(siblings[targetIdx]!.placement.id)) targetIdx--
            if (targetIdx < 0) continue
            let target = siblings[targetIdx]!
            // A clone as the new parent becomes a local wrapper first, so the
            // moved rows don't appear under every place of the node
            // (single-row Tab's rule, docs/plans/library-home-clones.md, D4).
            if (await localDataService.isClonePlacement(target.placement.id)) {
              // A wrapper with a child is no place of the node: its other
              // rows ask the clone rule again.
              nodes.add(target.block.id)
              target = await recordReifyPlacementToWrapper(
                target.placement.id,
                target.block.id,
              )
            }
            const kids = await localDataService.getChildren(target.block.id)
            const position = generateKeyBetween(kids[kids.length - 1]?.placement.position ?? null, null)
            await recordMovePlacement(placementId, parentId, siblings[idx]!.placement.position, target.block.id, position)
            ensureExpandedRef.current(target.placement.id)
            touched.add(parentId).add(target.block.id)
          }
        })
        bump([...[...touched].map((id) => `children:${id}`), ...[...nodes].map((id) => `block:${id}`)])
      })
    }

    // Shift+Tab on a selection (O3): each run moves to just after its
    // parent, in order. Rows at the top of the view and rows inside a
    // calendar day stay, as with single-row Shift+Tab.
    async function outdentSelected() {
      const rows = structuralRows()
      if (rows.length === 0) return
      const touched = new Set<string>()
      // Where the last row taken out of each parent landed, so the next one
      // goes after it and the run keeps its order.
      const lastLanded = new Map<string, string>()
      const emptied: Array<{ parentId: string; parentPlacementId: string; grandparentId: string }> = []
      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        await historyStore.batch('selection-outdent', async () => {
          for (const row of rows) {
            const up = parentRow(row)
            if (!up || up.querySelector('.calendar-label')) continue
            const parentId = row.dataset.parentBlockId!
            const grandparentId = up.dataset.parentBlockId
            const parentPlacementId = up.dataset.placementId
            if (!grandparentId || !parentPlacementId) continue
            // Nothing is written into the Library's top level (O7).
            if (grandparentId === LIBRARY_BLOCK_ID) continue
            const outer = await localDataService.getChildren(grandparentId)
            const afterPos =
              lastLanded.get(parentId) ?? outer.find((c) => c.placement.id === parentPlacementId)?.placement.position
            if (afterPos === undefined) continue
            const next = outer.find((c) => c.placement.position > afterPos)
            const position = generateKeyBetween(afterPos, next?.placement.position ?? null)
            const own = (await localDataService.getChildren(parentId)).find(
              (c) => c.placement.id === row.dataset.placementId,
            )
            if (!own) continue
            await recordMovePlacement(own.placement.id, parentId, own.placement.position, grandparentId, position)
            lastLanded.set(parentId, position)
            touched.add(parentId).add(grandparentId)
            emptied.push({ parentId, parentPlacementId, grandparentId })
          }
          // A sole-link wrapper left with no children goes back to being a
          // clone, as after a single Shift+Tab.
          const seen = new Set<string>()
          for (const e of emptied) {
            if (seen.has(e.parentId)) continue
            seen.add(e.parentId)
            await maybeCollapseWrapper(e.parentId, e.parentPlacementId, e.grandparentId, bump)
          }
        })
        bump([...touched].map((id) => `children:${id}`))
      })
    }

    // Move to… on a selection (O3): every top-most row to the end of the
    // destination, in order.
    async function moveSelectedTo(destinationId: string) {
      const rows = structuralRows()
      if (rows.length === 0) return
      const touched = new Set<string>([destinationId])
      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        await historyStore.batch('selection-move-to', async () => {
          for (const row of rows) {
            const parentId = row.dataset.parentBlockId!
            const own = (await localDataService.getChildren(parentId)).find(
              (c) => c.placement.id === row.dataset.placementId,
            )
            if (!own) continue
            const kids = await localDataService.getChildren(destinationId)
            const position = generateKeyBetween(kids[kids.length - 1]?.placement.position ?? null, null)
            await recordMovePlacement(own.placement.id, parentId, own.placement.position, destinationId, position)
            touched.add(parentId)
          }
        })
        bump([...touched].map((id) => `children:${id}`))
        clear()
      })
    }

    // Cmd+Enter on a selection (O8), the row's cycle for many rows. All
    // plain: each gets a box. Otherwise the rows with a box are ticked, or
    // their boxes taken off when every one is already ticked; plain rows in
    // a mixed selection stay as they are. A block shown twice in the
    // selection counts once.
    async function toggleSelectedTasks() {
      const container = containerRef.current
      if (!container) return
      const keys = selectedIdsRef.current
      const states = new Map<string, TaskState | null>()
      for (const row of container.querySelectorAll<HTMLElement>('.outline-item-row[data-row-key]')) {
        const blockId = row.dataset.rowBlockId
        if (!keys.has(row.dataset.rowKey ?? '') || !blockId || !row.dataset.placementId || row.dataset.propertyValueId) continue
        const box = row.querySelector<HTMLElement>(':scope > .task-checkbox')
        states.set(blockId, box === null ? null : box.classList.contains('is-done') ? 'done' : 'todo')
      }
      if (states.size === 0) return
      const all = [...states.values()]
      const allPlain = all.every((s) => s === null)
      const allDone = all.every((s) => s === null || s === 'done')
      await historyStore.batch('selection-task', async () => {
        for (const [blockId, state] of states) {
          const next: TaskState | null = allPlain ? 'todo' : state === null ? null : allDone ? null : 'done'
          if (next === state) continue
          // A block that can't be a task (an anchor, a calendar day) is
          // refused by the main process and stays as it was.
          await recordSetTaskState(blockId, state, next).catch(() => {})
        }
      }, null)
    }

    // Cmd+D on a selection (docs/plans/rows-on-the-clipboard.md): copies of
    // its tree rows, each run's after it, and the copies become the selection.
    async function duplicateSelected() {
      const rows = structuralRows().filter((r) => r.dataset.libraryEntry !== 'true' && r.dataset.notTreePosition !== 'true')
      const last = rows[rows.length - 1]
      if (last === undefined) {
        ringRowBell(topMostSelected(containerRef.current!, selectedIdsRef.current)[0])
        return
      }
      const result = await rowsClipboardRef.current.duplicate(
        rows.map((r) => ({ placementId: r.dataset.placementId!, blockId: r.dataset.rowBlockId! })),
      )
      if (result === null || result.rows.length === 0) {
        ringRowBell(last)
        return
      }
      anchorRef.current = result.rows[0]!.placementId
      setSelectedIds(new Set(result.rows.map((r) => r.placementId)))
    }

    actionsRef.current = {
      deleteSelected,
      moveSelectedTo,
      duplicateSelected,
      selectedBlockIds: () => structuralRows().map((r) => r.dataset.rowBlockId!).filter(Boolean),
    }

    // Shift+↑/↓ grow or shrink the selection a row at a time. The anchor,
    // the row it started from, stays; the far end moves. Shift+↑/↓ from
    // the edge of a row's text starts it (`useKeyboardRowSelection`).
    function extendSelection(dir: -1 | 1) {
      const container = containerRef.current
      if (!container) return
      const rows = visibleRows(container)
      const keys = rows.map((r) => r.dataset.rowKey ?? '')
      const selected = keys.flatMap((k, i) => (selectedIdsRef.current.has(k) ? [i] : []))
      const first = selected[0]
      const last = selected[selected.length - 1]
      if (first === undefined || last === undefined) return
      let anchor = keys.indexOf(anchorRef.current ?? '')
      if (anchor < 0) anchor = first
      const head = last - anchor >= anchor - first ? last : first
      const next = head + dir
      if (next < 0 || next >= keys.length) return
      anchorRef.current = keys[anchor]!
      setSelectedIds(new Set(keys.slice(Math.min(anchor, next), Math.max(anchor, next) + 1)))
      rows[next]!.scrollIntoView({ block: 'nearest' })
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (selectedIdsRef.current.size === 0) return
      // Real form fields keep their keys (tag input, property values). A
      // contentEditable left over from the marquee origin does NOT bail —
      // when there's an active selection the marquee owns the keyboard.
      const active = document.activeElement as HTMLElement | null
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
        return
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        e.stopPropagation()
        void deleteSelected()
      } else if (isModKey(e) && e.key === 'ArrowUp') {
        e.preventDefault()
        e.stopPropagation()
        void moveSelected('up')
      } else if (isModKey(e) && e.key === 'ArrowDown') {
        e.preventDefault()
        e.stopPropagation()
        void moveSelected('down')
      } else if (e.shiftKey && !e.metaKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        e.stopPropagation()
        extendSelection(e.key === 'ArrowUp' ? -1 : 1)
      } else if (e.key === 'Tab') {
        e.preventDefault()
        e.stopPropagation()
        void (e.shiftKey ? outdentSelected() : indentSelected())
      } else if (isModKey(e) && e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        void toggleSelectedTasks()
      } else if (isModKey(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        e.stopPropagation()
        void duplicateSelected()
      }
    }

    // Capture phase: run before React's synthetic-event dispatch so we can
    // stopPropagation and prevent OutlineItem's per-block onKeyDown from
    // also moving/deleting (which is what was leaking through and only
    // affecting the most recently focused row).
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      actionsRef.current = null
    }
  }, [containerRef, clear, bump, actionsRef, setSelectedIds, anchorRef])

  // Rows on the clipboard (docs/plans/rows-on-the-clipboard.md): a copy, a
  // cut and a paste with rows selected, a paste with nothing focused, and
  // the Edit menu's Select All. A row's own editor handles a paste with the
  // caret in it (`useBlockEditor`).
  useEffect(() => {
    /** What the selection copies as: its top-most rows. Null when a cut holds a row only a copy can take. */
    function sourceRows(forCut: boolean): ClipboardSourceRow[] | null {
      const container = containerRef.current
      if (!container) return []
      const out: ClipboardSourceRow[] = []
      for (const row of topMostSelected(container, selectedIdsRef.current)) {
        const blockId = row.dataset.rowBlockId
        // A value row is part of a field: nothing a copy takes.
        if (!blockId || row.dataset.propertyValueId) {
          if (forCut) return null
          continue
        }
        // A References entry or a search result stands for its node. A cut
        // moves tree rows only: a Library entry's delete dissolves the node.
        const listed = row.dataset.notTreePosition === 'true' || row.closest('.references-section') !== null
        if (forCut && (listed || row.dataset.libraryEntry === 'true')) return null
        out.push(listed ? { placementId: row.dataset.placementId ?? null, blockId, listed: true } : { placementId: row.dataset.placementId ?? null, blockId })
      }
      return out
    }

    function bellAtSelection(): void {
      const container = containerRef.current
      if (container) ringRowBell(topMostSelected(container, selectedIdsRef.current)[0])
    }

    function onCopyOrCut(e: ClipboardEvent) {
      if (selectedIdsRef.current.size === 0 || e.defaultPrevented) return
      const active = document.activeElement as HTMLElement | null
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return
      const cut = e.type === 'cut'
      e.preventDefault()
      e.stopPropagation()
      const rows = sourceRows(cut)
      if (rows === null || rows.length === 0) {
        bellAtSelection()
        return
      }
      let copied: CopiedRows
      try {
        copied = localDataService.copyRows({ rows, mode: cut ? 'cut' : 'copy' })
      } catch (err) {
        console.warn('[clipboard] copy refused:', err)
        bellAtSelection()
        return
      }
      if (copied.count === 0) {
        bellAtSelection()
        return
      }
      const payload = { ...copied.payload, collapsed: rowsClipboardRef.current.collapsedOf(copied.payload.placements) }
      e.clipboardData?.setData('text/plain', copied.plain)
      if (copied.html !== '') e.clipboardData?.setData('text/html', copied.html)
      e.clipboardData?.setData(ROWS_CLIPBOARD_MIME, JSON.stringify(payload))
      // A cut is the selection's delete: one step, which a paste of it undoes into a move.
      if (cut) void actionsRef.current?.deleteSelected()
    }

    function onPaste(e: ClipboardEvent) {
      if (e.defaultPrevented) return
      const container = containerRef.current
      if (!container) return
      const active = document.activeElement as HTMLElement | null
      const field = active !== null && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')
      let target: PasteTarget | null = null
      let selectAfter = false
      if (selectedIdsRef.current.size > 0 && !field) {
        // With rows selected the selection holds the keyboard: the rows go
        // after its last tree row, and become the selection.
        const rows = topMostSelected(container, selectedIdsRef.current).filter(
          (r) => !!r.dataset.placementId && !!r.dataset.parentBlockId && !r.dataset.propertyValueId
            && r.dataset.notTreePosition !== 'true' && r.dataset.libraryEntry !== 'true',
        )
        const last = rows[rows.length - 1]
        e.preventDefault()
        e.stopPropagation()
        if (last === undefined) {
          bellAtSelection()
          return
        }
        target = { kind: 'after', placementId: last.dataset.placementId! }
        selectAfter = true
      } else if (!field && !active?.isContentEditable && pageIdRef.current !== null && (active === null || active === document.body)) {
        // Nothing focused: at the end of the page.
        target = { kind: 'end', parentId: pageIdRef.current }
      }
      if (target === null) return
      const payload = e.clipboardData?.getData(ROWS_CLIPBOARD_MIME) || null
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if (payload === null && text.trim() === '') return
      e.preventDefault()
      e.stopPropagation()
      const asClones = takePasteAsClones()
      const request = { target, payload, text, asClones }
      void (async () => {
        const result = await rowsClipboardRef.current.paste(request)
        const bellRow = selectAfter
          ? topMostSelected(container, selectedIdsRef.current).at(-1)
          : visibleRows(container).at(-1)
        if (result === null || result.rows.length === 0) {
          ringRowBell(bellRow)
          return
        }
        if (result.refused > 0) ringRowBell(bellRow)
        if (selectAfter) {
          anchorRef.current = result.rows[0]!.placementId
          setSelectedIds(new Set(result.rows.map((r) => r.placementId)))
        } else if (result.lastBlockId !== null) {
          outlinerCtxRef.current.requestFocus(result.lastBlockId)
        }
      })()
    }

    /** Every row of the page, References and the Properties table left out. */
    function selectEveryRow(container: HTMLElement): void {
      const rows = visibleRows(container).filter((r) => !r.closest('.references-section, .block-properties-item'))
      if (rows.length === 0) return
      const active = document.activeElement as HTMLElement | null
      active?.blur()
      window.getSelection()?.removeAllRanges()
      anchorRef.current = rows[0]!.dataset.rowKey ?? null
      setSelectedIds(new Set(rows.map((r) => r.dataset.rowKey ?? '').filter(Boolean)))
    }

    /** Whether an editor's whole text is selected already, or it has none. */
    function wholeTextSelected(el: HTMLElement): boolean {
      const text = (el.textContent ?? '').replace(/[\u200b\ufeff]/gu, '')
      if (text.trim() === '') return true
      const sel = window.getSelection()
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false
      if (sel.toString().replace(/[\u200b\ufeff]/gu, '').trim() === text.trim()) return true
      const all = document.createRange()
      all.selectNodeContents(el)
      const range = sel.getRangeAt(0)
      return range.compareBoundaryPoints(Range.START_TO_START, all) <= 0 && range.compareBoundaryPoints(Range.END_TO_END, all) >= 0
    }

    // Select All: a row's text first (the browser's own), then every row.
    function onSelectAll(): boolean {
      const container = containerRef.current
      if (!container) return false
      const active = document.activeElement as HTMLElement | null
      if (active && active !== container && container.contains(active)) {
        if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') return false
        const pill = active.closest<HTMLElement>('[data-pill-widget]')
        if (pill) {
          if (pill.dataset.slot === 'selected') selectEveryRow(container)
          // The pill selects itself on its own Cmd+A, which the menu takes.
          else active.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', metaKey: IS_MAC, ctrlKey: !IS_MAC, bubbles: true, cancelable: true }))
          return true
        }
        if (active.isContentEditable) {
          if (!wholeTextSelected(active)) return false
          selectEveryRow(container)
          return true
        }
        return false
      }
      if (selectedIdsRef.current.size > 0 || (pageIdRef.current !== null && (active === null || active === document.body))) {
        selectEveryRow(container)
        return true
      }
      return false
    }

    window.addEventListener('copy', onCopyOrCut, true)
    window.addEventListener('cut', onCopyOrCut, true)
    window.addEventListener('paste', onPaste, true)
    const unregister = registerSelectAll(onSelectAll)
    return () => {
      window.removeEventListener('copy', onCopyOrCut, true)
      window.removeEventListener('cut', onCopyOrCut, true)
      window.removeEventListener('paste', onPaste, true)
      unregister()
    }
  }, [containerRef, actionsRef, setSelectedIds, anchorRef])

  return confirmDialog
}

// Read pre-state for a value row from the DOM. The selection delete path needs
// to know each value's propertyId / value text / refBlockId so the inverse can
// re-add it; we don't have a getValueById API.
function readValuePreState(
  container: HTMLElement,
  valueId: string,
): { propertyId: string; value: string; refBlockId: string | null } | null {
  const row = container.querySelector<HTMLElement>(
    `.outline-item-row[data-property-value-id="${CSS.escape(valueId)}"]`,
  )
  if (!row) return null
  const propertyId = row.dataset.propertyId ?? null
  if (!propertyId) return null
  const refBlockId = row.dataset.rowBlockId ?? null
  const editor = row.querySelector<HTMLElement>('.block-editor-input')
  const value = editor?.textContent ?? ''
  return { propertyId, value, refBlockId }
}

// Keyboard shortcuts for the outliner. All operate on currently-rendered
// rows in the active outliner container.
//   Cmd/Ctrl+↓             → expand the focused row
//   Cmd/Ctrl+↑             → collapse the focused row
//   Cmd/Ctrl+Opt+→         → progressive expand: open every row at the
//                            deepest currently-rendered level so its
//                            children become visible
//   Cmd/Ctrl+Opt+←         → progressive collapse: close every row whose
//                            direct children are visible at the deepest
//                            such level — the visible "horizon" moves up
//                            one level
//   Plain Cmd+←/→ is left to the editor: the caret goes to the start or end
//   of the line, as in every other Mac text field.
//   Cmd/Ctrl+.             → hoist into the focused row
//   Cmd/Ctrl+Shift+.       → unhoist (one level up the breadcrumb stack)
export function useOutlinerShortcuts(
  containerRef: React.RefObject<HTMLDivElement>,
  onHoistFocused: (blockId: string, within: string[] | null, row: HTMLElement) => void,
  onUnhoist: () => void,
) {
  const { setManyCollapsed } = useCollapseContext()
  const ctxRef = useRef({ setManyCollapsed, onHoistFocused, onUnhoist })
  ctxRef.current = { setManyCollapsed, onHoistFocused, onUnhoist }

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // The outline's own rows. A properties table's key cells are rows with
    // placements too (the definitions, drawn as pills), and so are the
    // References panel's entries and a search node's setup; none of them is
    // a level of this outline. Counted, a node's open properties table was
    // the deepest level, so Cmd+Opt+→ kept "expanding" its key cells and the
    // outline stopped opening.
    function rowsInContainer(): HTMLElement[] {
      return Array.from(
        container!.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id]'),
      ).filter(row => !row.closest('.block-properties-item, .references-section, .search-setup-panel'))
    }

    function depthOfRow(row: HTMLElement): number {
      // Walk up to the outliner root, counting the .outline-item-children
      // wrappers. That count equals the row's nesting depth (0 = top level).
      let d = 0
      let n: Element | null = row.parentElement
      while (n && n !== container) {
        if (n.classList.contains('outline-item-children')) d++
        n = n.parentElement
      }
      return d
    }

    function rowHasVisibleChildren(row: HTMLElement): boolean {
      // The OutlineItem renders <.outline-item-row> followed by an
      // <.outline-item-children> sibling when the row is expanded AND has
      // children. We can't tell a leaf from a collapsed-with-children row
      // from the DOM, but we can tell expanded-with-children unambiguously.
      const item = row.parentElement
      if (!item) return false
      return !!item.querySelector(':scope > .outline-item-children')
    }

    function focusedRow(): HTMLElement | null {
      const active = document.activeElement as Element | null
      if (!active || !container!.contains(active)) return null
      // A value row too (FD5): it has no placement, and folds under a key
      // of its own; with placement rows alone, Cmd+↓ in a value cell went
      // to the page's top row (your second look, 2026-10-09).
      return active.closest<HTMLElement>('.outline-item-row[data-row-block-id]')
    }

    /** The key a row's children fold under: its placement's, or a value's own. */
    function collapseKeyOf(row: HTMLElement): string | undefined {
      const valueId = row.dataset.propertyValueId
      return row.dataset.placementId ?? (valueId !== undefined ? `propvalue:${valueId}` : undefined)
    }

    // When the user invokes a row-targeted shortcut with nothing focused
    // (focus on body or just outside the container), fall back to the
    // topmost row so the shortcut still has a sensible target instead of
    // silently no-op-ing.
    function ensureFocusedRow(): HTMLElement | null {
      const existing = focusedRow()
      if (existing) return existing
      const rows = rowsInContainer()
      const top = rows[0]
      if (!top) return null
      const editor = top.querySelector<HTMLElement>('.block-editor-input')
      if (editor) editor.focus()
      return top
    }

    function setFocusedCollapsed(collapsed: boolean) {
      const row = ensureFocusedRow()
      if (!row) return
      const key = collapseKeyOf(row)
      if (!key) return
      ctxRef.current.setManyCollapsed([{ key, collapsed }])
    }

    function progressive(direction: 'expand' | 'collapse') {
      const rows = rowsInContainer()
      if (rows.length === 0) return
      const depths = rows.map(r => depthOfRow(r))
      // Compute the depth from rows currently in the user's viewport, not
      // every rendered row — an out-of-view collapsed branch deeper in the
      // document would otherwise pull maxDepth past what the user can see,
      // making the action a visual no-op (it expands rows the user can't
      // observe and skips the visible ones). Falls back to the full set
      // when nothing is in view (rare — empty container or rows clipped).
      // Offset by the chrome: the scroll container reaches the top of the
      // window and content passes under the titlebar, so its top edge is
      // above what the user can actually see. Without this, rows hidden
      // behind the bar count as in view and reintroduce the no-op above.
      const viewport = (() => {
        const main = document.querySelector<HTMLElement>('.app-main')
        if (!main) return { top: chromeInset(), bottom: window.innerHeight }
        const r = main.getBoundingClientRect()
        return { top: r.top + chromeInset(), bottom: r.bottom }
      })()
      const visibleDepths = rows
        .filter(row => {
          const r = row.getBoundingClientRect()
          return r.bottom > viewport.top && r.top < viewport.bottom
        })
        .map(r => depthOfRow(r))
      const maxDepth = Math.max(...(visibleDepths.length > 0 ? visibleDepths : depths))
      if (direction === 'expand') {
        // Open every row at the deepest currently-rendered level. Their
        // children — depth+1 — become visible. Setting collapsed=false on
        // a leaf is a no-op for visibility; the set entry sits harmlessly.
        const updates: Array<{ key: string; collapsed: boolean }> = []
        rows.forEach((row, i) => {
          if (depths[i] !== maxDepth) return
          const key = row.dataset.placementId
          if (!key) return
          updates.push({ key, collapsed: false })
        })
        if (updates.length > 0) ctxRef.current.setManyCollapsed(updates)
      } else {
        // Close every row whose direct children are currently visible at
        // the deepest such depth — the horizon moves up one level. Walk
        // from the deepest rendered depth toward 0 looking for the first
        // depth that has any expanded-with-children rows.
        let targetDepth = -1
        for (let d = maxDepth; d >= 0; d--) {
          const someExpanded = rows.some(
            (row, i) => depths[i] === d && rowHasVisibleChildren(row),
          )
          if (someExpanded) { targetDepth = d; break }
        }
        if (targetDepth < 0) return
        const updates: Array<{ key: string; collapsed: boolean }> = []
        rows.forEach((row, i) => {
          if (depths[i] !== targetDepth) return
          if (!rowHasVisibleChildren(row)) return
          const key = row.dataset.placementId
          if (!key) return
          updates.push({ key, collapsed: true })
        })
        if (updates.length === 0) return

        // Capture an ancestor placement-id chain of the currently focused
        // editor BEFORE the collapse. If the focused row gets hidden by
        // the rerender, we'll walk this chain after the next frame and
        // refocus the closest still-rendered ancestor — otherwise the
        // user is left with no focus and no way to keep navigating via
        // keyboard.
        const focusedEditor = (() => {
          const a = document.activeElement
          if (!(a instanceof HTMLElement)) return null
          if (!container!.contains(a)) return null
          return a.closest<HTMLElement>('.block-editor-input') ?? null
        })()
        const ancestorChain: string[] = []
        if (focusedEditor) {
          let n: Element | null = focusedEditor
          while (n && n !== container) {
            if (n instanceof HTMLElement
              && n.classList.contains('outline-item-row')
              && n.dataset.placementId) {
              ancestorChain.push(n.dataset.placementId)
            }
            n = n.parentElement
          }
        }

        ctxRef.current.setManyCollapsed(updates)

        if (focusedEditor && ancestorChain.length > 0) {
          requestAnimationFrame(() => {
            if (focusedEditor.isConnected) return
            // ancestorChain[0] is the focused row itself — already gone.
            // Walk outward to find the deepest still-rendered ancestor.
            for (let i = 1; i < ancestorChain.length; i++) {
              const id = ancestorChain[i]!
              const row = container!.querySelector<HTMLElement>(
                `.outline-item-row[data-placement-id="${CSS.escape(id)}"]`,
              )
              if (!row) continue
              const editor = row.querySelector<HTMLElement>('.block-editor-input')
              if (editor) {
                editor.focus()
                return
              }
            }
          })
        }
      }
    }

    function hoistFocused() {
      // A selected chip opens its file's page, as a jump: no path, as a
      // pill's click (docs/plans/clones-pills-links.md).
      const active = document.activeElement
      const chip = active instanceof HTMLElement ? active.querySelector<HTMLElement>('.file-chip[data-selected="true"]') : null
      const page = chip ? chipPageId(chip, active instanceof HTMLElement ? active.dataset['blockId'] : undefined) : null
      if (chip && page) {
        ctxRef.current.onHoistFocused(page, null, chip)
        return
      }
      const row = ensureFocusedRow()
      if (!row) return
      const blockId = row.dataset.rowBlockId
      if (!blockId) return
      // The rows it sits in, outermost first: the path the hoist came from,
      // so unhoisting comes back here, as it does after a bullet's
      // double-click. A property value hoists by its own path (null), as
      // its bullet does.
      let within: string[] | null = null
      if (row.dataset.propertyValueId === undefined) {
        within = []
        for (
          let item = row.parentElement?.parentElement?.closest<HTMLElement>('.outline-item') ?? null;
          item && container!.contains(item);
          item = item.parentElement?.closest<HTMLElement>('.outline-item') ?? null
        ) {
          const id = item.querySelector<HTMLElement>(':scope > .outline-item-row')?.dataset.rowBlockId
          if (id) within.unshift(id)
        }
      }
      ctxRef.current.onHoistFocused(blockId, within, row)
    }

    function onKeyDown(e: KeyboardEvent) {
      if (!isModKey(e)) return
      // Don't steal the keystroke if focus moved to a dialog, popover,
      // sidebar, etc. We allow body as a fallback so the user doesn't have
      // to be focused on a row for global gestures (toggle-all, hoist-up).
      const active = document.activeElement as Element | null
      if (active && !container!.contains(active) && active !== document.body) return

      if (e.key === '.') {
        e.preventDefault()
        if (e.shiftKey) ctxRef.current.onUnhoist()
        else hoistFocused()
        return
      }

      // Arrow shortcuts skip Shift so they don't collide with Cmd+Shift+↑/↓
      // (move block) or with extending a text selection.
      if (e.shiftKey) return

      if (e.altKey) {
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          progressive('expand')
          return
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          progressive('collapse')
        }
        return
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusedCollapsed(false)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusedCollapsed(true)
        return
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [containerRef])
}

// ---------------------------------------------------------------------------
// Focus continuity. docs/plans/keyboard-focus-continuity.md.
//
// Row navigation lives in each editor's keydown handler, so with focus on
// <body> no key moves anything: after a delete (the focused row unmounts),
// after Escape, after a section switch. This hook keeps the outline
// reachable: it remembers the last row that had focus, puts focus back when
// it was lost by accident, and lets ArrowUp/ArrowDown/Enter resume when
// nothing holds focus.

// The hoisted title matches too (it carries its block id), so it is a row
// here like any other: the row above the first one, where a keyboard hoist
// lands, and what a view with no children resumes on. So is the + of an
// empty outline (`data-row-stop`), as for the arrow keys (`OutlinerContext`):
// when an undo takes away a day's only row, the + takes its place, not the
// first row of the references below.
const ROW_FOCUSABLE = '[contenteditable="true"][data-block-id], [data-pill-widget][data-block-id], [data-row-stop]'
// Anything that owns the keyboard while it is open.
const KEYBOARD_OWNER = '.overlay-surface, [role="dialog"], .global-search-modal'
// A click or an Escape this recent means the user chose where focus went.
const DELIBERATE_MS = 300

interface RememberedRow {
  el: HTMLElement
  // The row's key (`lib/row-key.ts`): a placement id, or `value:<id>` for a
  // field's value. The key outlives the row's element and its block: a pick
  // in a value cell swaps the value's block for the node picked, the editor
  // goes and a pill comes, and the row is the same row. Remembered by
  // placement alone, a value row was lost at every pick, and focus fell to
  // the row above it (the CRITICAL bug of 2026-10-09).
  rowKey: string | null
  blockId: string | null
  index: number
}

function rowFocusables(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(ROW_FOCUSABLE))
}

function focusRowAtEnd(target: HTMLElement): void {
  if (target.isContentEditable) {
    target.focus()
    const sel = window.getSelection()
    if (sel) {
      const range = document.createRange()
      range.selectNodeContents(target)
      range.collapse(false)
      sel.removeAllRanges()
      sel.addRange(range)
    }
  } else {
    // Pill widgets read the slot to land in on focus (see OutlinerContext).
    target.dataset.enterSlot = 'right'
    target.focus()
  }
}

function focusIsLost(): boolean {
  const a = document.activeElement
  return a === null || a === document.body || a === document.documentElement
}

function keyboardOwnerOpen(): boolean {
  return document.querySelector(KEYBOARD_OWNER) !== null
}

export function useFocusKeeper(
  containerRef: React.RefObject<HTMLDivElement>,
  viewKey: string | null,
): void {
  // Rows selected from the keyboard (Shift+↑/↓ past a row's text) leave
  // focus on purpose: the selection holds the keyboard.
  const { selectedIds } = useSelectionContext()
  const selectingRef = useRef(false)
  selectingRef.current = selectedIds.size > 0
  // The hoisted block of the view the remembered row belonged to. When the
  // view changes under a lost focus, the old row's index means nothing:
  // resume on the block we just left (it is a row in the parent view after
  // an unhoist), else on the first row.
  const viewRef = useRef<{ current: string | null; left: string | null; changed: boolean }>({
    current: viewKey,
    left: null,
    changed: false,
  })
  useEffect(() => {
    const v = viewRef.current
    if (v.current === viewKey) return
    v.left = v.current
    v.current = viewKey
    v.changed = true
  }, [viewKey])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let remembered: RememberedRow | null = null
    let deliberateAt = 0
    // Set when focus left on purpose (a click elsewhere, Escape). Nothing is
    // restored until focus comes back into a row; the navigation keys below
    // still resume.
    let suspended = false
    let timer: number | null = null

    function remember(el: HTMLElement) {
      const row = el.closest<HTMLElement>('.outline-item-row[data-row-key]')
      remembered = {
        el,
        rowKey: row?.dataset.rowKey ?? null,
        blockId: el.dataset.blockId ?? null,
        index: rowFocusables(container!).indexOf(el),
      }
    }

    /** The remembered row if it is still here, else its nearest neighbour. */
    function resumeTarget(): HTMLElement | null {
      const all = rowFocusables(container!)
      if (all.length === 0) return null
      const r = remembered
      if (r === null) return null
      // Still connected AND still a row focusable: React can reuse a node
      // for a different element (the editor div becoming a pill's wrapper),
      // and focusing that does nothing.
      if (r.el.isConnected && container!.contains(r.el) && r.el.matches(ROW_FOCUSABLE)) return r.el
      const view = viewRef.current
      if (view.changed) {
        const left = view.left
        return (left !== null ? all.find(e => e.dataset.blockId === left) : undefined) ?? all[0] ?? null
      }
      if (r.rowKey !== null) {
        const row = container!.querySelector(
          `.outline-item-row[data-row-key="${CSS.escape(r.rowKey)}"]`,
        )
        const el = row?.querySelector<HTMLElement>(ROW_FOCUSABLE)
        if (el) return el
      }
      if (r.blockId !== null) {
        const el = all.find(e => e.dataset.blockId === r.blockId)
        if (el) return el
      }
      // The row is gone: the one above it, or the one that moved up into its
      // place when it was the first.
      return all[Math.max(0, Math.min(r.index - 1, all.length - 1))] ?? null
    }

    function scheduleRestore() {
      if (timer !== null || suspended) return
      // Late enough for a handler's own rAF / setTimeout(0) focus to land
      // first; the keeper only acts when nothing else did.
      timer = window.setTimeout(() => {
        timer = null
        if (!focusIsLost()) return
        if (Date.now() - deliberateAt < DELIBERATE_MS || selectingRef.current) {
          suspended = true
          return
        }
        if (keyboardOwnerOpen()) return
        const target = resumeTarget()
        if (target) focusRowAtEnd(target)
      }, 60)
    }

    function onFocusIn(e: FocusEvent) {
      const t = e.target as HTMLElement | null
      if (t?.matches?.(ROW_FOCUSABLE)) {
        remember(t)
        suspended = false
        viewRef.current.changed = false
      }
    }
    function onFocusOut() {
      scheduleRestore()
    }
    function onPointerDown(e: PointerEvent) {
      // A press inside a menu or dialog is not a choice of focus: the
      // menu's Delete removes the row, and focus should follow the outline.
      const t = e.target as Element | null
      if (t?.closest?.(KEYBOARD_OWNER)) return
      deliberateAt = Date.now()
    }
    function onKeyDownCapture(e: KeyboardEvent) {
      if (!container!.contains(document.activeElement)) return
      // Escape is "stop editing". Any other key means a focus loss that
      // follows is the key's doing (Cmd+Shift+Backspace deleting the row), not the
      // click that came before it.
      deliberateAt = e.key === 'Escape' ? Date.now() : 0
    }

    // Resume on a navigation key when nothing holds focus, or when a button
    // outside the outline (sidebar, titlebar) does. Printable keys are not
    // routed: a letter typed into a row the user did not pick edits it.
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented) return
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'Enter') return
      const a = document.activeElement as HTMLElement | null
      const onBody = focusIsLost()
      const onOutsideButton =
        a !== null &&
        !container!.contains(a) &&
        (a.tagName === 'BUTTON' || a.getAttribute('role') === 'button') &&
        a.closest('.sidebar, .main-titlebar') !== null
      if (!onBody && !onOutsideButton) return
      // Enter on a focused button keeps its meaning.
      if (e.key === 'Enter' && !onBody) return
      if (keyboardOwnerOpen()) return
      const all = rowFocusables(container!)
      const target =
        resumeTarget() ??
        (e.key === 'ArrowUp' ? all[all.length - 1] : all[0])
      if (!target) return
      e.preventDefault()
      focusRowAtEnd(target)
    }

    const observer = new MutationObserver(() => {
      if (remembered !== null && focusIsLost()) scheduleRestore()
    })
    observer.observe(container, { childList: true, subtree: true })
    container.addEventListener('focusin', onFocusIn)
    container.addEventListener('focusout', onFocusOut)
    container.addEventListener('keydown', onKeyDownCapture, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      observer.disconnect()
      if (timer !== null) window.clearTimeout(timer)
      container.removeEventListener('focusin', onFocusIn)
      container.removeEventListener('focusout', onFocusOut)
      container.removeEventListener('keydown', onKeyDownCapture, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [containerRef])
}
