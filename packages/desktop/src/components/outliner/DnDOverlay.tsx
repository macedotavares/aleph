import { createPortal } from 'react-dom'
import type { DnDOverlayState } from './useOutlinerDnD.js'

interface DnDOverlayProps {
  state: DnDOverlayState
}

// Renders the floating ghost (follows cursor) and the drop indicator line.
// Both are portal'd to <body> so they sit above any local stacking context
// and follow viewport coordinates instead of the outliner's scroll offset.
export function DnDOverlay({ state }: DnDOverlayProps) {
  if (!state.active) return null
  const { pointerX, pointerY, ghostLabel, ghostCount, target } = state

  // Drop-on-collapsed: the target carries a row-sized box instead of an
  // indicator line. Render it as a tinted outline that hugs the row so
  // the user reads "this row IS the drop target" — pairs with the hook's
  // post-drop auto-expand + scroll-into-view.
  const dropOnBox = target && target.kind === 'placement' ? target.dropOnBox : undefined

  const indicator = target && !dropOnBox ? (
    <div
      className={[
        'outliner-dnd-indicator',
        target.invalid ? 'is-invalid' : null,
        // Between two cards it stands upright (docs/plans/page-layouts.md).
        target.indicatorHeight !== undefined ? 'is-upright' : null,
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        transform: `translate(${target.indicatorLeft}px, ${target.indicatorY}px)`,
        width: target.indicatorWidth,
        ...(target.indicatorHeight !== undefined ? { height: target.indicatorHeight } : {}),
      }}
    />
  ) : null

  const dropOnHighlight = dropOnBox ? (
    <div
      className={
        target?.invalid
          ? 'outliner-dnd-drop-on is-invalid'
          : 'outliner-dnd-drop-on'
      }
      style={{
        transform: `translate(${dropOnBox.left}px, ${dropOnBox.top}px)`,
        width: dropOnBox.width,
        height: dropOnBox.height,
      }}
    />
  ) : null

  return createPortal(
    <>
      {indicator}
      {dropOnHighlight}
      <div
        className="outliner-dnd-ghost"
        style={{ transform: `translate(${pointerX + 12}px, ${pointerY + 8}px)` }}
      >
        <span className="outliner-dnd-ghost-bullet" />
        <span className="outliner-dnd-ghost-label">{ghostLabel}</span>
        {ghostCount > 1 && (
          <span className="outliner-dnd-ghost-count">+{ghostCount - 1}</span>
        )}
      </div>
    </>,
    document.body,
  )
}
