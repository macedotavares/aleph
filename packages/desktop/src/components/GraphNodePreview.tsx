import { RowList } from '../contexts/RowsModelContext.js'
import { RANK } from '../lib/visible-rows.js'
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useOverlayLeave } from '../hooks/useOverlayLeave.js'
import { usePortalTarget } from '../hooks/usePortalTarget.js'
import { popFrom } from '../lib/overlay-motion.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { OutlineItem } from './OutlineItem.js'

const WIDTH = 380
const MARGIN = 12

interface GraphNodePreviewProps {
  blockId: string
  /** Viewport point the preview opens beside (the pointer on the node). */
  x: number
  y: number
  onPointerEnter: () => void
  onPointerLeave: () => void
  onHoist: (blockId: string) => void
}

/**
 * Alt+hover on a graph node: the node and its first level, as an outline.
 *
 * The node renders through the one row primitive (rule §10), inside its own
 * shell with in-memory collapse state. The node itself is expanded and every
 * child starts collapsed, which is what "limited to the first level" means
 * in an outline: the children are there, their subtrees are one click away.
 */
export function GraphNodePreview({
  blockId,
  x,
  y,
  onPointerEnter,
  onPointerLeave,
  onHoist,
}: GraphNodePreviewProps) {
  const ref = useRef<HTMLDivElement>(null)
  useOverlayLeave(ref)
  const state = usePortalTarget(blockId)
  if (state.status !== 'ready') return null
  const { target } = state
  const left = Math.max(MARGIN, Math.min(x + 16, window.innerWidth - WIDTH - MARGIN))
  const top = Math.max(MARGIN, Math.min(y + 16, window.innerHeight * 0.4))
  const collapseKey = `graphpreview:${blockId}`
  // It grows from the pointer. Its height isn't known before it renders, so
  // the drop runs down unless the pointer sits below its top edge.
  const { transformOrigin, popDy } = popFrom({ x, y }, { left, top, height: 0 })

  return createPortal(
    <div
      ref={ref}
      className="overlay-surface graph-preview"
      style={{ left, top, width: WIDTH, transformOrigin, '--pop-dy': popDy } as CSSProperties}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onContextMenu={(e) => e.preventDefault()}
    >
      <OutlinerShell collapseStorageKey={null} defaultCollapsed className="outliner graph-preview-outline">
        <ExpandOnce collapseKey={collapseKey} />
        <ExpansionDepthBoundary>
          <RowList rank={[RANK.children]} keys={[target.item.placement.id]} />
          <OutlineItem
            item={target.item}
            parentBlockId={target.parentBlockId}
            parentPlacementId={null}
            grandparentBlockId={null}
            siblings={[target.item]}
            selfIndex={0}
            ancestorIds={target.ancestors}
            onHoist={(id) => onHoist(id)}
            calendarMeta={null}
            collapseKey={collapseKey}
            // The node also has a rendering on the canvas's source outline;
            // no shared-layout morph between the two.
            disableMorph
          />
        </ExpansionDepthBoundary>
      </OutlinerShell>
    </div>,
    document.body,
  )
}

/** Opens the previewed node itself; its children keep the collapsed default. */
function ExpandOnce({ collapseKey }: { collapseKey: string }) {
  const { ensureExpanded } = useCollapseContext()
  useLayoutEffect(() => {
    ensureExpanded(collapseKey)
  }, [collapseKey, ensureExpanded])
  return null
}
