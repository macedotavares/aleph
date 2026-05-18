import type { MouseEvent, ReactNode, Ref } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useSelectionContext } from '../contexts/SelectionContext.js'
import { MOTION } from '../lib/motion.js'

interface BlockRowShellProps {
  // 28px ellipsis/actions column. Pass `null` to render an empty column for
  // alignment with sibling rows that DO have actions. Omit to suppress the
  // column entirely (property-value rows, placeholders).
  actions?: ReactNode | null

  // The bullet column. Typically <BlockBullet/> or an ad-hoc toggle.
  bullet: ReactNode

  // Block content. contentEditable div, static HTML, or plain text.
  content: ReactNode

  // Tags, tag input, autocomplete popups — rendered inside .outline-item-row
  // after the content, so they flow into the row and wrap naturally.
  rowExtras?: ReactNode

  // Rendered inside .outline-item-children when !collapsed. If undefined or
  // null, no children container is rendered (no guide line).
  below?: ReactNode

  collapsed?: boolean

  // Ref on the .outline-item wrapper — used as an anchor by mention/tag
  // autocomplete popups positioned via the OutlinerContext.
  itemRef?: Ref<HTMLDivElement>

  // When provided, the row participates in marquee selection — it is stamped
  // with `data-row-block-id` (so the marquee hit-test can find it) and gains
  // the `is-selected` class when this block is in the selection set.
  blockId?: string

  // Stamped on the row so multi-selection actions (move up/down) can locate
  // the placement and its parent without a service round-trip per row.
  placementId?: string
  parentBlockId?: string

  // Number of placements the underlying block currently has. Stamped on the
  // row so marquee Delete can choose between detaching the placement
  // (clones, count > 1) and trashing the block (count == 1).
  placementCount?: number

  // Property-value rows pass these so marquee Delete can remove the value
  // (via removePropertyValue) instead of trashing the underlying block —
  // value blocks are orphan and trashing them doesn't clear the field.
  propertyValueId?: string
  propertyId?: string

  // Escape hatches for caller-specific styling hooks.
  itemClassName?: string
  rowClassName?: string

  // Right-click handler bound to the row element so callers can open a
  // contextual menu from anywhere on the row (bullet, content, tags).
  // Callers must call e.preventDefault() to suppress the system menu.
  onRowContextMenu?: (e: MouseEvent<HTMLDivElement>) => void

  // Click handler bound to the row element. Lets callers react when the
  // user clicks anywhere on the row that isn't a more specific interactive
  // child (bullet, content cell, chip in rowExtras). Used by pill rows to
  // reify the placement into a wrapper block on a side-click — see
  // OutlineItem's `handleRowClick`.
  onRowClick?: (e: MouseEvent<HTMLDivElement>) => void

  // Stable id for motion's shared layout transitions. When the row
  // unmounts in one place and another row with the same id mounts
  // elsewhere (Tab indent / Shift+Tab dedent), motion captures the old
  // bounding box and animates the new mount from there. Pass
  // `placement.id` for outliner rows. Omit on rows that don't move and
  // don't need same-mount layout animation.
  layoutId?: string | undefined

  // Skip the children-container's entrance height animation. Set when
  // `below` content resizes asynchronously (e.g. the PortalView's
  // loading → loaded swap), where the entrance animation otherwise
  // locks in at the loading-state height and the rest of the panel
  // pops in afterwards.
  asyncBelow?: boolean

  // Suppresses DnD initiation on the row's bullet (useOutlinerDnD's
  // mousedown handler bails when this is set). Informational rows
  // mirror a block whose canonical placement is elsewhere; dragging
  // would yank the canonical placement under the drop target, which
  // is never what the user intends. Also blocks Tab/indent nesting
  // via the same gate.
  dndDisabled?: boolean | undefined

  // When true, the row renders in "pill mode": the content cell is
  // visually compact (accent background, rounded) and starts out
  // non-editable. The row owner is expected to toggle the content's
  // `contentEditable` and place a double-click gesture to enter edit
  // mode. Bullet, children container, and rowExtras render unchanged.
  //
  // Rule §10: this is a decoration on the existing row primitive, not a
  // parallel "pill component". Pill mode is the visual treatment for
  // any block whose `renderingCount > 1` (clones).
  pillMode?: boolean | undefined
}

// Canonical layout primitive for any "block row" in the UI.
// Owns the `.outline-item` / `.outline-item-row` / `.outline-item-children`
// structure so callers don't re-implement it (or drift from it).
export function BlockRowShell({
  actions,
  bullet,
  content,
  rowExtras,
  below,
  collapsed = false,
  itemRef,
  blockId,
  placementId,
  parentBlockId,
  placementCount,
  propertyValueId,
  propertyId,
  itemClassName,
  rowClassName,
  onRowContextMenu,
  onRowClick,
  layoutId,
  asyncBelow = false,
  dndDisabled = false,
  pillMode = false,
}: BlockRowShellProps) {
  const hasActionsColumn = actions !== undefined
  const showBelow = below != null && !collapsed
  const { isSelected } = useSelectionContext()
  // Per-row selection identity. A clone block has the same blockId at
  // multiple visible rows; keying selection by blockId would highlight
  // (and act on) every rendering of it. placementId / propertyValueId
  // are unique per row, so we key on those instead.
  const rowKey = placementId ?? (propertyValueId ? `value:${propertyValueId}` : undefined)
  const selected = rowKey !== undefined && isSelected(rowKey)

  const rowClasses = ['outline-item-row']
  if (rowClassName) rowClasses.push(rowClassName)
  if (selected) rowClasses.push('is-selected')
  if (pillMode) rowClasses.push('is-pill-mode')

  // Animations live on the row wrapper, not on the children container.
  // - `layout="position"` animates only position changes (Y/X), never size.
  //   Size-animating a wrapper that contains text makes motion fall back
  //   to `transform: scale()`, which visibly stretches the text glyphs
  //   during the transition. We don't want that. The wrapper's height
  //   changes (e.g. on collapse) snap instantly; its NEW POSITION is what
  //   smoothly animates, which is what matters for "rows below slide up
  //   when a parent collapses".
  // - `layoutId` (when caller supplies it) lets motion treat an unmounted
  //   row and a freshly-mounted row with the same id as the SAME element,
  //   capturing the unmounted row's last bounding box and animating the
  //   new mount from there. Tab indent / Shift+Tab dedent get a clean
  //   "row slides to its new home" effect this way, without the
  //   duplicate / flicker bugs that AnimatePresence on the children
  //   container caused.
  return (
    <motion.div
      ref={itemRef}
      className={itemClassName ? `outline-item ${itemClassName}` : 'outline-item'}
      {...(layoutId !== undefined ? { layoutId } : {})}
      layout="position"
      transition={{ duration: MOTION.base, ease: MOTION.ease }}
    >
      <div
        className={rowClasses.join(' ')}
        data-row-key={rowKey}
        data-row-block-id={blockId}
        data-placement-id={placementId}
        data-placement-count={placementCount}
        data-parent-block-id={parentBlockId}
        data-property-value-id={propertyValueId}
        data-property-id={propertyId}
        data-dnd-disabled={dndDisabled ? 'true' : undefined}
        onContextMenu={onRowContextMenu}
        onClick={(e) => {
          // TEMP DIAGNOSTIC: confirm the row's onClick fires at all.
          // eslint-disable-next-line no-console
          console.log('[row-onClick]', {
            blockId,
            pillMode,
            hasHandler: !!onRowClick,
            targetTag: (e.target as HTMLElement).tagName,
          })
          onRowClick?.(e)
        }}
        onMouseDown={(e) => {
          // TEMP DIAGNOSTIC: see if mousedown reaches the row at all,
          // and whether the target is the row itself or a descendant.
          const target = e.target as HTMLElement
          // eslint-disable-next-line no-console
          console.log('[row-mousedown]', {
            blockId,
            pillMode,
            targetTag: target.tagName,
            targetClass: target.className,
            currentTargetClass: (e.currentTarget as HTMLElement).className,
            isRowItself: target === e.currentTarget,
          })
        }}
      >
        {hasActionsColumn && (
          <div className="outline-item-actions">{actions}</div>
        )}
        {bullet}
        {content}
        {rowExtras}
      </div>
      {/* Animate the children container's height + opacity so expand mirrors
          the collapse direction. AnimatePresence wraps only the container —
          NOT the row motion.divs inside — to avoid the duplicate / flicker
          bugs that happened when AnimatePresence wrapped the row layouts.
          When `asyncBelow` is set (portal expansion), skip the height
          animation: motion measures the natural height once at animation
          start, but the portal's loading → loaded swap fires after that
          measurement, so the panel would otherwise stop animating at the
          loading-state height and snap up to its full size. */}
      {asyncBelow ? (
        showBelow && <div className="outline-item-children">{below}</div>
      ) : (
        <AnimatePresence initial={false}>
          {showBelow && (
            <motion.div
              key="children"
              className="outline-item-children"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: MOTION.base, ease: MOTION.ease }}
              style={{ overflow: 'hidden' }}
            >
              {below}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </motion.div>
  )
}
