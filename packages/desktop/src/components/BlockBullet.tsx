import { useCallback, useRef } from 'react'
import type { CSSProperties } from 'react'
import { isLineGlyph, type BulletGlyph } from '../lib/bullet-glyph.js'
import { BulletShape } from './BulletShape.js'

interface BlockBulletProps {
  hasHiddenContent: boolean
  collapsed: boolean
  // What the block is, as a shape: see `bulletGlyphFor`.
  glyph: BulletGlyph
  onToggleCollapse: () => void
  // May return the navigation's promise: the bullet waits for it before it
  // puts back a collapse the double click's first click made.
  onHoist: () => void | Promise<void>
  // When true, the bullet takes on the tag colour so tagged rows are
  // scannable at a glance.
  tinted?: boolean | undefined
  // When true, the bullet renders in the template's tag colour — flags
  // blocks that were seeded by tag-template application.
  templated?: boolean | undefined
  // The tag's colour, a CSS colour expression, set as `--tag-tint` on the
  // wrapper: the tinted rules read it and fall back to the accent when it is
  // unset (docs/plans/tag-colours.md). Several tags arrive as one blend.
  tint?: string | undefined
  // Drop the pointer cursor on hover. Used by the in-place portal panel,
  // where the bullet's single-click toggle is suppressed and there's no
  // useful interaction to advertise.
  passive?: boolean | undefined
}

export function BlockBullet({
  hasHiddenContent,
  collapsed,
  glyph,
  onToggleCollapse,
  onHoist,
  tinted = false,
  templated = false,
  tint,
  passive = false,
}: BlockBulletProps) {
  // Open for 250ms after a click: a second press inside it is a double click.
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Whether that click collapsed or expanded the row.
  const toggledRef = useRef(false)

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()

      // Double-click → hoist. The first click already toggled the row, and
      // the hoist puts it back once the new view has replaced it, so the
      // row is as you left it when you come back and nothing animates
      // (docs/plans/u3b-rows-undo-views.md, item 1).
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current)
        clickTimerRef.current = null
        const toggled = toggledRef.current
        toggledRef.current = false
        void Promise.resolve(onHoist()).finally(() => {
          if (toggled) onToggleCollapse()
        })
        return
      }

      // Single-click resolves on mouseup, not mousedown — the DnD layer
      // (useOutlinerDnD) owns the press and may activate a drag at >4px
      // displacement. We only fire the toggle if the press ended without a
      // drag. Listeners are torn down on release so they can't cancel the
      // toggle after the click is over.
      const startX = e.clientX
      const startY = e.clientY
      let dragged = false

      function handleMove(ev: MouseEvent) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
          dragged = true
          window.removeEventListener('mousemove', handleMove, true)
        }
      }
      function handleUp() {
        window.removeEventListener('mousemove', handleMove, true)
        window.removeEventListener('mouseup', handleUp, true)
        if (dragged) return
        // The click answers at once. A second press within 250ms makes it
        // a double click, which hoists (the branch above).
        toggledRef.current = hasHiddenContent
        if (hasHiddenContent) onToggleCollapse()
        clickTimerRef.current = setTimeout(() => {
          clickTimerRef.current = null
          toggledRef.current = false
        }, 250)
      }
      window.addEventListener('mousemove', handleMove, true)
      window.addEventListener('mouseup', handleUp, true)
    },
    [hasHiddenContent, onHoist, onToggleCollapse],
  )

  const wrapperClasses = ['outline-item-toggle']
  if (tinted) wrapperClasses.push('tag-tinted')
  if (templated) wrapperClasses.push('template-tinted')
  // A disc behind the glyph says the row hides content. `data-glyph` and
  // `data-collapsed` name the drawing for the drag layer and the specs, so
  // neither reads it off the SVG's geometry.
  const halo = hasHiddenContent && collapsed
  const bulletClasses = ['outline-item-bullet']
  if (isLineGlyph(glyph)) bulletClasses.push('is-line')
  if (passive) bulletClasses.push('is-passive')
  const style = tint !== undefined ? ({ '--tag-tint': tint } as CSSProperties) : undefined
  return (
    <span className={wrapperClasses.join(' ')} style={style}>
      <span
        className={bulletClasses.join(' ')}
        data-glyph={glyph}
        {...(halo ? { 'data-collapsed': '' } : {})}
        onMouseDown={handleMouseDown}
      >
        <BulletShape glyph={glyph} halo={halo} />
      </span>
    </span>
  )
}
