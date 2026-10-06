import { useEffect, useRef, useState } from 'react'
import { LIBRARY_BLOCK_ID, generateKeyBetween } from '@aleph/shared'
import { fieldAddressOf } from '../../lib/property-keys.js'
import { localDataService } from '../../services/local-data-service.js'
import {
  historyStore,
  recordMovePlacement,
  recordReifyPlacementToWrapper,
  recordRemovePropertyValue,
  recordReorderPropertyValues,
} from '../../services/history/index.js'
import { useDataVersion } from '../../contexts/DataVersion.js'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { useSelectionContext } from '../../contexts/SelectionContext.js'
import { useCollapseContext } from '../../contexts/CollapseContext.js'
import { edgeScrollDelta, outlineScroller } from '../../lib/edge-scroll.js'

const THRESHOLD = 4
const INDENT_PX = 20
const AUTO_EXPAND_DELAY = 500
// Drop-on (drop into a collapsed row) fires only after the cursor has
// dwelled in the row's middle band for this long. Below this threshold,
// a fluid up/down drag passes through cleanly without spurious nesting.
const DROP_ON_DWELL_MS = 200
// Middle 20% of the row is the drop-on hot zone. Reading 25% off both
// the top and bottom keeps short single-line rows from becoming all
// drop-on, which they were when the band was 50%.
const DROP_ON_BAND_INSET = 0.4

/**
 * The text to show on the drag ghost for one outline row.
 *
 * A row's text lives in `.block-editor-input` — EXCEPT while the row is a
 * pill, when `PillWidget` renders in the editor's place. Clones and property
 * values are pills at rest, so reading only the editor returned nothing for
 * exactly the rows people drag around most, and the ghost floated under the
 * cursor as an empty bullet with no indication of what was in flight.
 *
 * The fallback is a space rather than an empty string on purpose: it keeps the
 * ghost's box from collapsing when a row genuinely has no text yet.
 */
export function rowLabel(row: HTMLElement | undefined): string {
  const text = row?.querySelector<HTMLElement>('.block-editor-input, .pill-widget')?.textContent
  return (text ?? '').trim().slice(0, 80) || ' '
}

type SourceKind = 'placement' | 'value'

type DropTarget =
  | {
      kind: 'placement'
      newParentId: string
      // Placement id of the new-parent's rendered row, when the new
      // parent is currently visible in the outline. Collapse state is
      // keyed per-placement (so clones expand independently), so we use
      // this — not newParentId — as the key when auto-expanding the
      // host after a nesting drop. Null when the drop targets the
      // hoisted root (which has no placement row).
      newParentPlacementId: string | null
      insertBeforePlacementId: string | null
      indicatorY: number
      indicatorLeft: number
      indicatorWidth: number
      invalid: boolean
      // When set, the drop is "into" the row of `dropOnBlockId` as its
      // last child (collapsed targets only). The overlay draws a
      // rectangular highlight around the row in place of the line, and
      // the row is auto-expanded + scrolled-into-view after the drop.
      dropOnBlockId?: string | null
      dropOnBox?: { left: number; top: number; width: number; height: number }
    }
  | {
      kind: 'value'
      propertyId: string
      insertBeforeValueId: string | null
      indicatorY: number
      indicatorLeft: number
      indicatorWidth: number
      invalid: boolean
    }

interface DragState {
  active: boolean
  sourceKind: SourceKind
  draggedBlockIds: string[]
  // Placement-source fields
  placementIds: string[]
  startParentBlockIds: string[]
  // Value-source fields
  valueIds: string[]
  valuePropertyId: string | null
  valueRefBlockIds: string[]
  // Common
  startX: number
  startY: number
  // Click-offset within the source bullet — distance between
  // mousedown's clientX and the source bullet's left edge. We use it to
  // convert clientX into a depth-aligned coordinate so a strictly
  // vertical drag never picks up a phantom nest depth from the user
  // having clicked the right half of the 28px-wide bullet hit area.
  dragOffsetX: number
  pointerX: number
  pointerY: number
  ghostLabel: string
  multi: number
  target: DropTarget | null
  hoverRowId: string | null
  hoverStart: number
  hoverExpandedFor: string | null
  scrollRaf: number | null
  scrollDy: number
  // Drop-on dwell. The cursor must linger in the middle band of a
  // collapsed row for `DROP_ON_DWELL_MS` before drop-on activates;
  // otherwise a fluid up/down pass through the band would silently
  // trigger nesting.
  dropOnPendingId: string | null
  dropOnReadyId: string | null
  dropOnTimer: number | null
}

export interface DnDOverlayState {
  active: boolean
  pointerX: number
  pointerY: number
  ghostLabel: string
  ghostCount: number
  target: DropTarget | null
}

export function useOutlinerDnD({
  containerRef,
  hoistedBlockId,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>
  hoistedBlockId: string
}): DnDOverlayState {
  const outlinerCtx = useOutlinerContext()
  const { bump } = useDataVersion()
  const { selectedIds, clear: clearSelection } = useSelectionContext()
  const { isCollapsed, toggleCollapsed, ensureExpanded } = useCollapseContext()

  const [overlay, setOverlay] = useState<DnDOverlayState>({
    active: false,
    pointerX: 0,
    pointerY: 0,
    ghostLabel: '',
    ghostCount: 1,
    target: null,
  })

  const stateRef = useRef<DragState | null>(null)
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds
  const hoistedBlockIdRef = useRef(hoistedBlockId)
  hoistedBlockIdRef.current = hoistedBlockId
  const collapseRef = useRef({ isCollapsed, toggleCollapsed, ensureExpanded })
  collapseRef.current = { isCollapsed, toggleCollapsed, ensureExpanded }

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    function isInDraggedSubtree(rowEl: HTMLElement, draggedSet: Set<string>): boolean {
      let cur: HTMLElement | null = rowEl
      while (cur) {
        const item = cur.closest('.outline-item') as HTMLElement | null
        if (!item) break
        const row = item.querySelector<HTMLElement>(':scope > .outline-item-row[data-row-block-id]')
        if (row?.dataset.rowBlockId && draggedSet.has(row.dataset.rowBlockId)) return true
        cur = item.parentElement
      }
      return false
    }

    function parentRowOf(rowEl: HTMLElement): HTMLElement | null {
      const item = rowEl.closest('.outline-item') as HTMLElement | null
      if (!item) return null
      const childContainer = item.parentElement
      if (!childContainer || !childContainer.classList.contains('outline-item-children')) return null
      const grandItem = childContainer.parentElement?.closest('.outline-item') as HTMLElement | null
      if (!grandItem) return null
      return grandItem.querySelector<HTMLElement>(':scope > .outline-item-row[data-row-block-id]')
    }

    function ancestorsOf(rowEl: HTMLElement): HTMLElement[] {
      const result: HTMLElement[] = [rowEl]
      let cur: HTMLElement | null = rowEl
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const parent = parentRowOf(cur!)
        if (!parent) break
        result.push(parent)
        cur = parent
      }
      return result
    }

    function bulletLeftOf(rowEl: HTMLElement): number {
      const bullet = rowEl.querySelector<HTMLElement>('.outline-item-bullet')
      return (bullet ?? rowEl).getBoundingClientRect().left
    }

    function rowHasHiddenChildren(rowEl: HTMLElement): boolean {
      // The bullet marks a collapsed row that hides content. Cheap DOM
      // probe; avoids touching React state.
      return !!rowEl.querySelector('.outline-item-bullet[data-collapsed]')
    }

    function isValueRow(row: HTMLElement): boolean {
      return !!row.dataset.propertyValueId
    }

    function visibleRows(): HTMLElement[] {
      return Array.from(
        container!.querySelectorAll<HTMLElement>('.outline-item-row[data-row-block-id]'),
      )
    }

    function valueSiblingsInOrder(propertyId: string): HTMLElement[] {
      return Array.from(
        container!.querySelectorAll<HTMLElement>(
          `.outline-item-row[data-property-id="${CSS.escape(propertyId)}"]`,
        ),
      )
    }

    // Eligible anchor rows for the current source. Filters out the dragged
    // subtree and (for placement sources) value rows that can't host a
    // placement insertion.
    function candidateRows(): HTMLElement[] {
      const state = stateRef.current
      if (!state) return []
      const draggedSet = new Set(state.draggedBlockIds)
      const draggedValueSet = new Set(state.valueIds)
      let rows = visibleRows().filter((r) => !isInDraggedSubtree(r, draggedSet))
      if (state.sourceKind === 'placement') {
        // Placement payload can't be inserted into a property-value list.
        rows = rows.filter((r) => !isValueRow(r))
      } else {
        // Value payload — exclude the source value rows themselves, but keep
        // every other row (placement and other-property values are valid drops).
        rows = rows.filter((r) => {
          const vid = r.dataset.propertyValueId
          if (vid && draggedValueSet.has(vid)) return false
          return true
        })
      }
      return rows
    }

    function placementTargetForAboveAll(rows: HTMLElement[]): DropTarget {
      const first = rows.find((r) => !isValueRow(r))
      if (!first) {
        const cr = container!.getBoundingClientRect()
        return {
          kind: 'placement',
          newParentId: hoistedBlockIdRef.current,
          newParentPlacementId: null,
          insertBeforePlacementId: null,
          indicatorY: cr.top + 4,
          indicatorLeft: cr.left + 24,
          indicatorWidth: Math.max(120, cr.width - 48),
          invalid: false,
        }
      }
      const fr = first.getBoundingClientRect()
      const fLeft = bulletLeftOf(first)
      // Sit the 2px line above the first row in the inter-row gap rather
      // than 1px inside the row's top; symmetrical halo bleed and a clean
      // "between" reading.
      // The new parent here is `first`'s parent — but we don't have a
      // placement row for it (it's the hoisted root or something above
      // the visible tree). Leave newParentPlacementId null.
      // The line starts 12px right of the bullet's left edge so its
      // visual head lands roughly on the bullet column rather than
      // floating in the indent area to the left of it.
      return {
        kind: 'placement',
        newParentId: first.dataset.parentBlockId ?? hoistedBlockIdRef.current,
        newParentPlacementId: null,
        insertBeforePlacementId: first.dataset.placementId ?? null,
        indicatorY: fr.top - 2,
        indicatorLeft: fLeft + 12,
        indicatorWidth: Math.max(80, fr.right - fLeft - 12),
        invalid: false,
      }
    }

    function valueTargetFromAnchor(
      anchor: HTMLElement,
      sourceKind: SourceKind,
      sourcePropertyId: string | null,
    ): DropTarget {
      const propertyId = anchor.dataset.propertyId!
      const siblings = valueSiblingsInOrder(propertyId)
      const idx = siblings.indexOf(anchor)
      const next = idx >= 0 ? siblings[idx + 1] : null
      const insertBeforeValueId = next?.dataset.propertyValueId ?? null
      const ar = anchor.getBoundingClientRect()
      // Drop indicator hugs the field width.
      const fieldEl = anchor.closest('.property-field-values') as HTMLElement | null
      const fr = fieldEl?.getBoundingClientRect() ?? ar
      // Placement → value isn't supported for v1.
      const invalid = sourceKind === 'placement'
      return {
        kind: 'value',
        propertyId,
        insertBeforeValueId,
        indicatorY: ar.bottom,
        indicatorLeft: fr.left,
        indicatorWidth: Math.max(80, fr.width),
        invalid,
        // sourcePropertyId only matters for execution; carried via state.
        ...(sourcePropertyId ? {} : {}),
      }
    }

    function placementTargetFromAnchor(anchor: HTMLElement, clientX: number): DropTarget {
      const ancestors = ancestorsOf(anchor)
      const anchorDepth = ancestors.length - 1
      const anchorRect = anchor.getBoundingClientRect()
      const anchorBulletLeft = bulletLeftOf(anchor)
      const baseLeft = anchorBulletLeft - anchorDepth * INDENT_PX
      // Nesting under a collapsed row with hidden children is intentionally
      // unreachable from the line gesture — the user must use the explicit
      // drop-on (middle-band) gesture for that. This avoids surprises where
      // a slight horizontal cursor offset on a strictly-up drag silently
      // becomes "make this a child of the collapsed row above".
      const allowNest = !rowHasHiddenChildren(anchor)
      const maxDepth = allowNest ? anchorDepth + 1 : anchorDepth
      // Cancel the click-offset within the source bullet so a pure vertical
      // drag stays at depth 0 (sibling) — see `dragOffsetX` in DragState.
      // Equivalent to anchoring the depth ramp at the source bullet's left
      // edge regardless of where inside the bullet the user clicked.
      const offsetX = stateRef.current?.dragOffsetX ?? 0
      const adjustedX = clientX - offsetX
      let desiredDepth = Math.round((adjustedX - baseLeft) / INDENT_PX)
      desiredDepth = Math.max(0, Math.min(maxDepth, desiredDepth))

      let newParentId: string
      let newParentPlacementId: string | null = null
      let insertBeforePlacementId: string | null
      let indicatorY: number
      let indicatorLeft: number
      let indicatorWidth: number

      // Nest selection is "the user moved one indent right of anchor's
      // depth". Keying off `desiredDepth === maxDepth` instead silently
      // turned every sibling-depth drop into a nest when allowNest was
      // false (because maxDepth got capped to anchorDepth in that case).
      // Walk forward through outline-items, skipping any whose row is
      // currently being dragged. Without this, dropping "above the
      // dragged node itself" produced an insertBeforePlacementId that
      // pointed at the dragged row, which performPlacementToPlacement
      // then filtered out of `siblings`, defaulting `idx` to the end of
      // the list and slamming the row to the bottom.
      const draggedPlacementSet = new Set(stateRef.current?.placementIds ?? [])
      const nextNonDraggedRow = (startItem: HTMLElement | null): HTMLElement | null => {
        let item = startItem
        while (item) {
          const r = item.querySelector<HTMLElement>(
            ':scope > .outline-item-row[data-row-block-id]',
          )
          const pid = r?.dataset.placementId
          if (r && pid && !draggedPlacementSet.has(pid)) return r
          item = item.nextElementSibling as HTMLElement | null
        }
        return null
      }

      if (desiredDepth > anchorDepth) {
        newParentId = anchor.dataset.rowBlockId!
        // Nest INTO anchor — the new parent IS anchor.
        newParentPlacementId = anchor.dataset.placementId ?? null
        const anchorItem = anchor.closest('.outline-item') as HTMLElement | null
        const childContainer = anchorItem?.querySelector<HTMLElement>(':scope > .outline-item-children')
        const firstChildItem = childContainer?.querySelector<HTMLElement>(
          ':scope > .outline-item',
        ) ?? null
        const firstChildRow = nextNonDraggedRow(firstChildItem)
        insertBeforePlacementId = firstChildRow?.dataset.placementId ?? null
        const childBulletLeft = anchorBulletLeft + INDENT_PX
        // Sit the line in the inter-row gap below the anchor, not 1px
        // inside its bottom edge. Shift the head 12px right of the
        // child-bullet column so the line visually starts at the
        // bullet rather than out in the indent gutter.
        indicatorY = anchorRect.bottom
        indicatorLeft = childBulletLeft + 12
        indicatorWidth = anchorRect.right - childBulletLeft - 12
      } else {
        const stepsUp = anchorDepth - desiredDepth
        const parentRow = ancestors[stepsUp + 1] ?? null
        const referenceRow = ancestors[stepsUp]!
        newParentId = parentRow?.dataset.rowBlockId ?? hoistedBlockIdRef.current
        // Sibling drop — newParent's row is `parentRow` (null when the
        // chosen depth is the hoisted root).
        newParentPlacementId = parentRow?.dataset.placementId ?? null
        const refItem = referenceRow.closest('.outline-item') as HTMLElement | null
        const nextRow = nextNonDraggedRow(refItem?.nextElementSibling as HTMLElement | null)
        insertBeforePlacementId = nextRow?.dataset.placementId ?? null
        const refBulletLeft = anchorBulletLeft - stepsUp * INDENT_PX
        const refBottom = refItem!.getBoundingClientRect().bottom
        // Same gap-aware fix as above. The 2px line then fills the 2px
        // margin between rows cleanly instead of overlapping the row above.
        // 12px right of the bullet column matches the other branches.
        indicatorY = refBottom
        indicatorLeft = refBulletLeft + 12
        indicatorWidth = anchorRect.right - refBulletLeft - 12
      }

      const draggedSet = new Set(stateRef.current?.draggedBlockIds ?? [])
      const invalid = draggedSet.has(newParentId)
      return {
        kind: 'placement',
        newParentId,
        newParentPlacementId,
        insertBeforePlacementId,
        indicatorY,
        indicatorLeft,
        indicatorWidth: Math.max(80, indicatorWidth),
        invalid,
      }
    }

    // The Library files itself (O7): a drag neither lands a row at its top
    // level nor takes one out of it. Reordering inside it is fine.
    function computeDropTarget(clientX: number, clientY: number): DropTarget | null {
      const target = computeDropTargetAnywhere(clientX, clientY)
      const state = stateRef.current
      if (!target || !state || target.kind !== 'placement' || target.invalid) return target
      const intoTop = target.newParentId === LIBRARY_BLOCK_ID
      const fromTop = state.sourceKind === 'placement' && state.startParentBlockIds.includes(LIBRARY_BLOCK_ID)
      const allFromTop = state.sourceKind === 'placement' && state.startParentBlockIds.every((p) => p === LIBRARY_BLOCK_ID)
      if ((intoTop && !allFromTop) || (fromTop && !intoTop)) return { ...target, invalid: true }
      return target
    }

    function computeDropTargetAnywhere(clientX: number, clientY: number): DropTarget | null {
      const state = stateRef.current
      if (!state) return null
      const rows = candidateRows()

      if (rows.length === 0) {
        const cr = container!.getBoundingClientRect()
        return {
          kind: 'placement',
          newParentId: hoistedBlockIdRef.current,
          newParentPlacementId: null,
          insertBeforePlacementId: null,
          indicatorY: cr.top + 4,
          indicatorLeft: cr.left + 24,
          indicatorWidth: Math.max(120, cr.width - 48),
          invalid: state.sourceKind !== 'placement',
        }
      }

      // Drop-on-collapsed: switch from a horizontal line to "drop INTO
      // this row as last child" when the user dwells in the row's middle
      // band. Two requirements:
      //   - The row is a collapsed placement row with hidden children.
      //   - The cursor has been in its (tightened) middle band for at
      //     least DROP_ON_DWELL_MS — the dwell timer is what makes a
      //     deliberate hover trigger drop-on while a fluid pass-through
      //     does not.
      // Only meaningful for placement-source drops (a property value
      // can't graft into a regular block's children).
      let bandRow: HTMLElement | null = null
      let bandRowId: string | null = null
      if (state.sourceKind === 'placement') {
        for (const row of rows) {
          if (isValueRow(row)) continue
          const r = row.getBoundingClientRect()
          if (clientY < r.top || clientY > r.bottom) continue
          // Only one candidate row contains the cursor at a time, so we
          // can break unconditionally after this iteration.
          if (rowHasHiddenChildren(row)) {
            const blockId = row.dataset.rowBlockId
            const draggedSet = new Set(state.draggedBlockIds)
            if (blockId && !draggedSet.has(blockId)) {
              const middleTop = r.top + r.height * DROP_ON_BAND_INSET
              const middleBottom = r.bottom - r.height * DROP_ON_BAND_INSET
              if (clientY >= middleTop && clientY <= middleBottom) {
                bandRow = row
                bandRowId = blockId
              }
            }
          }
          break
        }
      }

      if (bandRowId === null) {
        // Cursor left every middle band — clear any pending or armed
        // drop-on so the next entry restarts the dwell from zero.
        if (state.dropOnTimer !== null) {
          clearTimeout(state.dropOnTimer)
          state.dropOnTimer = null
        }
        state.dropOnPendingId = null
        state.dropOnReadyId = null
      } else if (state.dropOnReadyId === bandRowId) {
        const r = bandRow!.getBoundingClientRect()
        return {
          kind: 'placement',
          newParentId: bandRowId,
          newParentPlacementId: bandRow!.dataset.placementId ?? null,
          insertBeforePlacementId: null,
          indicatorY: 0,
          indicatorLeft: 0,
          indicatorWidth: 0,
          invalid: false,
          dropOnBlockId: bandRowId,
          dropOnBox: {
            left: r.left,
            top: r.top,
            width: r.width,
            height: r.height,
          },
        }
      } else if (state.dropOnPendingId !== bandRowId) {
        // Just entered this band (or moved between bands). Restart the
        // dwell timer; don't return drop-on yet — the regular
        // sibling/anchor logic below renders the line in the meantime.
        if (state.dropOnTimer !== null) clearTimeout(state.dropOnTimer)
        state.dropOnReadyId = null
        state.dropOnPendingId = bandRowId
        const targetId = bandRowId
        state.dropOnTimer = window.setTimeout(() => {
          const s = stateRef.current
          if (!s) return
          if (s.dropOnPendingId !== targetId) return
          s.dropOnReadyId = targetId
          s.dropOnPendingId = null
          s.dropOnTimer = null
          // Refresh the overlay with the now-armed drop-on target.
          const t = computeDropTarget(s.pointerX, s.pointerY)
          s.target = t
          setOverlay({
            active: true,
            pointerX: s.pointerX,
            pointerY: s.pointerY,
            ghostLabel: s.ghostLabel,
            ghostCount: s.multi,
            target: t,
          })
        }, DROP_ON_DWELL_MS)
      }

      let anchor: HTMLElement | null = null
      for (const row of rows) {
        const r = row.getBoundingClientRect()
        if (clientY >= r.top + r.height / 2) anchor = row
        else break
      }

      if (!anchor) {
        // Above the first eligible row.
        if (state.sourceKind === 'placement') {
          return placementTargetForAboveAll(rows)
        }
        // Value source above all rows: drop before the first value row of the
        // first encountered property field, otherwise no-op.
        const firstValue = rows.find((r) => isValueRow(r))
        if (firstValue) {
          const propertyId = firstValue.dataset.propertyId!
          const fieldEl = firstValue.closest('.property-field-values') as HTMLElement | null
          const fr = (fieldEl ?? firstValue).getBoundingClientRect()
          return {
            kind: 'value',
            propertyId,
            insertBeforeValueId: firstValue.dataset.propertyValueId ?? null,
            indicatorY: firstValue.getBoundingClientRect().top - 2,
            indicatorLeft: fr.left,
            indicatorWidth: Math.max(80, fr.width),
            invalid: false,
          }
        }
        return placementTargetForAboveAll(rows)
      }

      if (isValueRow(anchor)) {
        return valueTargetFromAnchor(anchor, state.sourceKind, state.valuePropertyId)
      }
      return placementTargetFromAnchor(anchor, clientX)
    }

    function startDrag(state: DragState) {
      state.active = true
      const draggedSet = new Set(state.draggedBlockIds)
      const draggedValueSet = new Set(state.valueIds)
      visibleRows().forEach((row) => {
        const blockId = row.dataset.rowBlockId ?? ''
        const valueId = row.dataset.propertyValueId ?? ''
        if (state.sourceKind === 'value') {
          if (draggedValueSet.has(valueId)) row.classList.add('is-drag-source')
        } else if (draggedSet.has(blockId) && !isValueRow(row)) {
          row.classList.add('is-drag-source')
        }
      })
      document.body.classList.add('outliner-dnd-active')
      document.getSelection()?.removeAllRanges()
      setOverlay({
        active: true,
        pointerX: state.pointerX,
        pointerY: state.pointerY,
        ghostLabel: state.ghostLabel,
        ghostCount: state.multi,
        target: null,
      })
    }

    function autoScrollTick() {
      const state = stateRef.current
      if (!state || state.scrollDy === 0) {
        if (state) state.scrollRaf = null
        return
      }
      outlineScroller(container!).scrollBy(0, state.scrollDy)
      state.scrollRaf = requestAnimationFrame(autoScrollTick)
    }

    function updateAutoScroll(clientY: number) {
      const state = stateRef.current
      if (!state) return
      const dy = edgeScrollDelta(clientY, outlineScroller(container!))
      state.scrollDy = dy
      if (dy !== 0 && state.scrollRaf === null) {
        state.scrollRaf = requestAnimationFrame(autoScrollTick)
      }
      if (dy === 0 && state.scrollRaf !== null) {
        cancelAnimationFrame(state.scrollRaf)
        state.scrollRaf = null
      }
    }

    function updateAutoExpand(clientX: number, clientY: number) {
      const state = stateRef.current
      if (!state) return
      // When the cursor sits in the drop-on band of a collapsed row, the
      // user has already chosen "drop into" via that row — auto-expanding
      // would dismiss the highlight and convert the gesture into an
      // ambiguous drop-above/below. Let the explicit drop do the
      // expansion afterwards instead.
      if (state.target && state.target.kind === 'placement' && state.target.dropOnBlockId) {
        state.hoverRowId = state.target.dropOnBlockId
        state.hoverStart = Date.now()
        return
      }
      const el = document.elementFromPoint(clientX, clientY)
      const row = el instanceof Element
        ? (el.closest('.outline-item-row[data-row-block-id]') as HTMLElement | null)
        : null
      const id = row?.dataset.rowBlockId ?? null
      if (state.hoverRowId !== id) {
        state.hoverRowId = id
        state.hoverStart = Date.now()
        return
      }
      if (!id || !row) return
      if (state.hoverExpandedFor === id) return
      if (Date.now() - state.hoverStart < AUTO_EXPAND_DELAY) return
      if (!rowHasHiddenChildren(row)) return
      if (!collapseRef.current.isCollapsed(id)) return
      collapseRef.current.toggleCollapsed(id)
      state.hoverExpandedFor = id
    }

    function endDrag(performMove: boolean) {
      const state = stateRef.current
      if (!state) return
      if (state.scrollRaf !== null) {
        cancelAnimationFrame(state.scrollRaf)
        state.scrollRaf = null
      }
      if (state.dropOnTimer !== null) {
        clearTimeout(state.dropOnTimer)
        state.dropOnTimer = null
      }
      visibleRows().forEach((row) => {
        if (row.classList.contains('is-drag-source')) {
          row.classList.remove('is-drag-source')
        }
      })
      document.body.classList.remove('outliner-dnd-active')
      const target = state.target
      stateRef.current = null
      setOverlay({
        active: false,
        pointerX: 0,
        pointerY: 0,
        ghostLabel: '',
        ghostCount: 1,
        target: null,
      })
      if (performMove && target && !target.invalid) {
        void performDrop(state, target)
      }
    }

    async function performPlacementToPlacement(state: DragState, target: DropTarget & { kind: 'placement' }) {
      // One undo step for the whole drag, as a selection's Tab or Move to… is.
      await historyStore.batch('drop', () => movePlacements(state, target), state.draggedBlockIds[0] ?? null)
    }

    async function movePlacements(state: DragState, target: DropTarget & { kind: 'placement' }) {
      // Dropped under a clone, the rows stay local: the clone becomes a
      // wrapper first, as Tab does (the clone rule, D4 in
      // docs/plans/library-home-clones.md), so they don't appear under every
      // place of the node. They go at the end of the wrapper's own rows.
      let newParentId = target.newParentId
      let newParentPlacementId = target.newParentPlacementId
      let insertBeforePlacementId = target.insertBeforePlacementId
      // The list the clone sat in, where the wrapper now sits.
      let wrapperHostTopic: string | null = null
      let wrappedNodeTopic: string | null = null
      if (newParentPlacementId !== null && await localDataService.isClonePlacement(newParentPlacementId)) {
        const wrapper = await recordReifyPlacementToWrapper(newParentPlacementId, newParentId)
        // A wrapper with rows under it is no place of the node: its other
        // rows ask the clone rule again.
        wrappedNodeTopic = `block:${newParentId}`
        newParentId = wrapper.block.id
        newParentPlacementId = wrapper.placement.id
        insertBeforePlacementId = null
        wrapperHostTopic = `children:${wrapper.placement.parentId ?? 'null'}`
      }

      const oldByPlacement = new Map<string, { parentId: string; pos: string }>()
      const distinctOldParents = Array.from(new Set(state.startParentBlockIds))
      for (const pid of distinctOldParents) {
        const sib = await localDataService.getChildren(pid)
        for (const s of sib) {
          if (state.placementIds.includes(s.placement.id)) {
            oldByPlacement.set(s.placement.id, { parentId: pid, pos: s.placement.position })
          }
        }
      }

      let lastMovedPlacementId: string | null = null
      for (let i = 0; i < state.placementIds.length; i++) {
        const placementId = state.placementIds[i]!
        const old = oldByPlacement.get(placementId)
        const oldParentId = old?.parentId ?? state.startParentBlockIds[i] ?? null
        const oldPos = old?.pos ?? ''

        const siblings = await localDataService.getChildren(newParentId)
        const otherDragged = new Set(
          state.placementIds.filter((p, idx) => p !== placementId && idx > i),
        )
        const filtered = siblings.filter((s) => {
          if (s.placement.id === placementId) return false
          if (otherDragged.has(s.placement.id)) return false
          return true
        })
        let idx: number
        if (lastMovedPlacementId) {
          const prev = filtered.findIndex((s) => s.placement.id === lastMovedPlacementId)
          idx = prev >= 0 ? prev + 1 : filtered.length
        } else if (insertBeforePlacementId) {
          const found = filtered.findIndex(
            (s) => s.placement.id === insertBeforePlacementId,
          )
          idx = found >= 0 ? found : filtered.length
        } else {
          idx = filtered.length
        }
        const before = idx > 0 ? filtered[idx - 1]!.placement.position : null
        const after = idx < filtered.length ? filtered[idx]!.placement.position : null
        const newPos = generateKeyBetween(before, after)

        await recordMovePlacement(placementId, oldParentId, oldPos, newParentId, newPos)
        lastMovedPlacementId = placementId
      }

      // The host opens before the lists refresh, so its rows arrive in the
      // same commit as the source list's (DataVersion's one-commit rule).
      if (newParentPlacementId) collapseRef.current.ensureExpanded(newParentPlacementId)
      const topics = new Set<string>()
      topics.add(`children:${newParentId}`)
      if (wrapperHostTopic !== null) topics.add(wrapperHostTopic)
      if (wrappedNodeTopic !== null) topics.add(wrappedNodeTopic)
      for (const p of state.startParentBlockIds) topics.add(`children:${p}`)
      bump([...topics])
      if (state.draggedBlockIds[0]) {
        outlinerCtx.forcePendingFocus(state.draggedBlockIds[0])
      }
    }

    async function performValueToValue(state: DragState, target: DropTarget & { kind: 'value' }) {
      const sourceProp = state.valuePropertyId
      if (!sourceProp) return
      // Within-property reorder.
      if (sourceProp === target.propertyId) {
        const siblings = valueSiblingsInOrder(target.propertyId)
        const orderedIds = siblings.map((r) => r.dataset.propertyValueId).filter((v): v is string => !!v)
        const before = [...orderedIds]
        const draggedSet = new Set(state.valueIds)
        const remaining = orderedIds.filter((id) => !draggedSet.has(id))
        let insertAt = remaining.length
        if (target.insertBeforeValueId) {
          const idx = remaining.indexOf(target.insertBeforeValueId)
          if (idx >= 0) insertAt = idx
        }
        const newOrder = [
          ...remaining.slice(0, insertAt),
          ...state.valueIds,
          ...remaining.slice(insertAt),
        ]
        await recordReorderPropertyValues(target.propertyId, before, newOrder)
        bump()
        return
      }
      // Cross-property: remove from source, add to target. Wrap as a single
      // batch so undo restores both halves atomically. Preserves the
      // underlying refBlockId so the displayed content stays intact.
      await historyStore.batch('value-to-value-cross', async () => {
        const newValueIds: string[] = []
        for (let i = 0; i < state.valueIds.length; i++) {
          const oldId = state.valueIds[i]!
          const ref = state.valueRefBlockIds[i] ?? null
          await recordRemovePropertyValue(oldId, fieldAddressOf(sourceProp), '', ref)
          const created = await localDataService.addPropertyValue(fieldAddressOf(target.propertyId), '', ref)
          newValueIds.push(created.id)
        }
        // Re-order in target field so the moved values land where the user
        // dropped them.
        const targetSiblingsAfter = await refetchValueOrder(target.propertyId)
        const before = [...targetSiblingsAfter]
        const without = targetSiblingsAfter.filter((id) => !newValueIds.includes(id))
        let insertAt = without.length
        if (target.insertBeforeValueId) {
          const idx = without.indexOf(target.insertBeforeValueId)
          if (idx >= 0) insertAt = idx
        }
        const finalOrder = [
          ...without.slice(0, insertAt),
          ...newValueIds,
          ...without.slice(insertAt),
        ]
        await recordReorderPropertyValues(target.propertyId, before, finalOrder)
      })
      bump()
    }

    async function performValueToPlacement(
      state: DragState,
      target: DropTarget & { kind: 'placement' },
    ) {
      // Drop a property value into the regular outliner: sever the
      // property-value binding and create a placement under newParentId.
      const siblings = await localDataService.getChildren(target.newParentId)
      let idx: number
      if (target.insertBeforePlacementId) {
        const found = siblings.findIndex((s) => s.placement.id === target.insertBeforePlacementId)
        idx = found >= 0 ? found : siblings.length
      } else {
        idx = siblings.length
      }

      const newPositions: string[] = []
      let prevPos: string | null = idx > 0 ? siblings[idx - 1]!.placement.position : null
      const afterPos: string | null = idx < siblings.length ? siblings[idx]!.placement.position : null
      for (let i = 0; i < state.valueIds.length; i++) {
        const newPos = generateKeyBetween(prevPos, afterPos)
        newPositions.push(newPos)
        prevPos = newPos
      }

      await historyStore.batch('value-to-placement', async () => {
        const sourceProp = state.valuePropertyId
        for (let i = 0; i < state.valueIds.length; i++) {
          const valueId = state.valueIds[i]!
          const refBlockId = state.valueRefBlockIds[i]
          if (!refBlockId) continue
          if (sourceProp) {
            await recordRemovePropertyValue(valueId, fieldAddressOf(sourceProp), '', refBlockId)
          } else {
            await localDataService.removePropertyValue(valueId)
          }
          await localDataService.createPlacement(refBlockId, target.newParentId, newPositions[i]!)
        }
      })
      bump([`children:${target.newParentId}`])
    }

    async function refetchValueOrder(propertyId: string): Promise<string[]> {
      // The DOM is the source of order before re-render — read it again to
      // pick up any reorders that just happened.
      return valueSiblingsInOrder(propertyId)
        .map((r) => r.dataset.propertyValueId)
        .filter((v): v is string => !!v)
    }

    // Walk the data graph (not the DOM) to verify the drop wouldn't make a
    // dragged block its own descendant. The DOM filter in candidateRows
    // catches the simple case where the new parent is currently rendered
    // *inside* the dragged block, but a block can have multiple placements
    // — clones — and a clone outside the dragged subtree still represents
    // the same block, so dropping into one of its descendants creates a
    // cycle in the underlying graph.
    async function wouldCreateCycle(
      draggedBlockIds: string[],
      newParentId: string,
    ): Promise<boolean> {
      const dragged = new Set(draggedBlockIds)
      if (dragged.has(newParentId)) return true
      const visited = new Set<string>()
      const queue: string[] = [...draggedBlockIds]
      while (queue.length > 0) {
        const id = queue.shift()!
        if (visited.has(id)) continue
        visited.add(id)
        const children = await localDataService.getChildren(id)
        for (const c of children) {
          if (c.block.id === newParentId) return true
          if (!visited.has(c.block.id)) queue.push(c.block.id)
        }
      }
      return false
    }

    async function performDrop(state: DragState, target: DropTarget) {
      // Cycle gate: only relevant when the target is a placement-tree drop
      // and the source carries blocks that could become their own ancestors.
      if (target.kind === 'placement' && state.draggedBlockIds.length > 0) {
        const cycle = await wouldCreateCycle(state.draggedBlockIds, target.newParentId)
        if (cycle) return
      }
      await outlinerCtx.runWithBlurSuppressed(async () => {
        if (state.sourceKind === 'placement' && target.kind === 'placement') {
          await performPlacementToPlacement(state, target)
        } else if (state.sourceKind === 'value' && target.kind === 'value') {
          await performValueToValue(state, target)
        } else if (state.sourceKind === 'value' && target.kind === 'placement') {
          await performValueToPlacement(state, target)
        }
        // 'placement' → 'value' is gated as invalid in compute; nothing to do.
      })
      // After any placement drop that gives newParentId a fresh child,
      // make sure the host row is expanded — otherwise the just-dropped
      // row would land hidden behind a collapsed parent. Collapse state
      // is keyed per-PLACEMENT (clones each track their own state), so
      // we have to use the placement id of the anchor row, not the
      // block id. ensureExpanded handles the defaultCollapsed-flipped
      // semantics of the main outliner's persisted set.
      if (target.kind === 'placement' && target.newParentPlacementId) {
        collapseRef.current.ensureExpanded(target.newParentPlacementId)
      }
      // Drop-on-collapsed: scroll the host row into view if the new
      // content lands off-screen.
      if (target.kind === 'placement' && target.dropOnBlockId) {
        // Defer to the next frame so the expanded children container is
        // mounted before we measure / scroll.
        requestAnimationFrame(() => {
          const targetRow = container!.querySelector<HTMLElement>(
            `.outline-item-row[data-row-block-id="${CSS.escape(target.dropOnBlockId!)}"]`,
          )
          if (!targetRow) return
          const item = targetRow.closest('.outline-item') as HTMLElement | null
          ;(item ?? targetRow).scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        })
      }
    }

    function handleMouseDown(e: MouseEvent) {
      if (e.button !== 0) return
      const target = e.target
      // Could be SVGElement (the bullet's inner <svg>/<circle>), so check
      // against the broader Element type — closest() works on both.
      if (!(target instanceof Element)) return
      const bullet = target.closest('.outline-item-bullet') as HTMLElement | null
      if (!bullet) return
      const row = bullet.closest('.outline-item-row[data-row-block-id]') as HTMLElement | null
      if (!row) return
      // Informational rows (the property def rendered inside a block's
      // properties table, TagSchemaList rows, references-panel entries)
      // aren't structurally part of the outline at this location — they
      // mirror a block whose canonical placement is elsewhere. Dragging
      // would yank the canonical placement under whatever the user
      // dropped onto, which is never what the user means here. Bail.
      if (row.closest('[data-dnd-disabled="true"]') || row.dataset.dndDisabled === 'true') return
      const blockId = row.dataset.rowBlockId
      if (!blockId) return
      const rowKey = row.dataset.rowKey ?? ''

      const sel = selectedIdsRef.current
      // Distance from the source-bullet's left edge to where the user
      // actually pressed. A 28px-wide hit area means a click on the bullet's
      // visual center already lands ~14px inside the bullet — without this
      // offset, computeDropTarget would treat that 14px as a horizontal
      // intent shift and round to depth+1 (nest) on a strictly vertical
      // drag.
      const sourceBulletLeft = bullet.getBoundingClientRect().left
      const dragOffsetX = e.clientX - sourceBulletLeft

      if (isValueRow(row)) {
        // Value-source drag.
        const propertyId = row.dataset.propertyId
        const valueId = row.dataset.propertyValueId
        if (!propertyId || !valueId) return

        // Multi-drag: include only selected values FROM THE SAME property.
        let valueRows: HTMLElement[]
        if (sel.has(rowKey) && sel.size > 1) {
          valueRows = visibleRows().filter((r) => {
            const rk = r.dataset.rowKey ?? ''
            const rpid = r.dataset.propertyId
            const rvid = r.dataset.propertyValueId
            return !!rvid && rpid === propertyId && sel.has(rk)
          })
          if (!valueRows.find((r) => r.dataset.propertyValueId === valueId)) {
            valueRows = [row]
          }
        } else {
          valueRows = [row]
          if (!sel.has(rowKey)) clearSelection()
        }

        const valueIds = valueRows.map((r) => r.dataset.propertyValueId!).filter(Boolean)
        const valueRefBlockIds = valueRows.map((r) => r.dataset.rowBlockId!).filter(Boolean)
        const draggedBlockIds = valueRefBlockIds
        const ghostLabel = rowLabel(row)

        stateRef.current = {
          active: false,
          sourceKind: 'value',
          draggedBlockIds,
          placementIds: [],
          startParentBlockIds: [],
          valueIds,
          valuePropertyId: propertyId,
          valueRefBlockIds,
          startX: e.clientX,
          startY: e.clientY,
          dragOffsetX,
          pointerX: e.clientX,
          pointerY: e.clientY,
          ghostLabel,
          multi: valueIds.length,
          target: null,
          hoverRowId: null,
          hoverStart: 0,
          hoverExpandedFor: null,
          scrollRaf: null,
          scrollDy: 0,
          dropOnPendingId: null,
          dropOnReadyId: null,
          dropOnTimer: null,
        }
        window.addEventListener('mousemove', handleMouseMove, true)
        window.addEventListener('mouseup', handleMouseUp, true)
        return
      }

      // Placement-source drag.
      const placementId = row.dataset.placementId
      const parentBlockId = row.dataset.parentBlockId
      if (!placementId || !parentBlockId) return

      let draggedBlockIds: string[]
      let placementIds: string[]
      let startParentBlockIds: string[]
      let ghostLabel: string

      if (sel.has(rowKey) && sel.size > 1) {
        const rows = visibleRows().filter((r) => sel.has(r.dataset.rowKey ?? ''))
        const movableRows = rows.filter(
          (r) => !r.dataset.propertyValueId && r.dataset.placementId && r.dataset.parentBlockId,
        )
        draggedBlockIds = movableRows.map((r) => r.dataset.rowBlockId!).filter(Boolean)
        placementIds = movableRows.map((r) => r.dataset.placementId!).filter(Boolean)
        startParentBlockIds = movableRows.map((r) => r.dataset.parentBlockId!).filter(Boolean)
        ghostLabel = rowLabel(movableRows[0])
      } else {
        draggedBlockIds = [blockId]
        placementIds = [placementId]
        startParentBlockIds = [parentBlockId]
        ghostLabel = rowLabel(row)
        if (!sel.has(rowKey)) clearSelection()
      }

      if (placementIds.length === 0) return

      stateRef.current = {
        active: false,
        sourceKind: 'placement',
        draggedBlockIds,
        placementIds,
        startParentBlockIds,
        valueIds: [],
        valuePropertyId: null,
        valueRefBlockIds: [],
        startX: e.clientX,
        startY: e.clientY,
        dragOffsetX,
        pointerX: e.clientX,
        pointerY: e.clientY,
        ghostLabel,
        multi: draggedBlockIds.length,
        target: null,
        hoverRowId: null,
        hoverStart: 0,
        hoverExpandedFor: null,
        scrollRaf: null,
        scrollDy: 0,
        dropOnPendingId: null,
        dropOnReadyId: null,
        dropOnTimer: null,
      }
      window.addEventListener('mousemove', handleMouseMove, true)
      window.addEventListener('mouseup', handleMouseUp, true)
    }

    function handleMouseMove(e: MouseEvent) {
      const state = stateRef.current
      if (!state) return
      state.pointerX = e.clientX
      state.pointerY = e.clientY
      if (!state.active) {
        if (Math.hypot(e.clientX - state.startX, e.clientY - state.startY) < THRESHOLD) return
        startDrag(state)
      }
      const target = computeDropTarget(e.clientX, e.clientY)
      state.target = target
      updateAutoExpand(e.clientX, e.clientY)
      updateAutoScroll(e.clientY)
      setOverlay({
        active: true,
        pointerX: e.clientX,
        pointerY: e.clientY,
        ghostLabel: state.ghostLabel,
        ghostCount: state.multi,
        target,
      })
    }

    function handleMouseUp() {
      const state = stateRef.current
      window.removeEventListener('mousemove', handleMouseMove, true)
      window.removeEventListener('mouseup', handleMouseUp, true)
      if (!state) return
      endDrag(state.active)
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && stateRef.current?.active) {
        e.preventDefault()
        endDrag(false)
      }
    }

    document.addEventListener('mousedown', handleMouseDown, true)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('mousemove', handleMouseMove, true)
      window.removeEventListener('mouseup', handleMouseUp, true)
    }
  }, [containerRef, outlinerCtx, bump, clearSelection])

  return overlay
}
