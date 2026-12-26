import { isModKey } from '../lib/keys.js'
import { useCallback, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { isLineGlyph, type BulletGlyph } from '../lib/bullet-glyph.js'
import { BulletShape } from './BulletShape.js'
import { haloGradient } from '../lib/tag-tint.js'
import type { OpenKeys } from '../hooks/useOpenElsewhere.js'

interface BlockBulletProps {
  /**
   * The row has something to open: a click on the bullet folds it, and
   * folded, it draws the disc. Its fields count, empty ones too (#1521).
   */
  hasHiddenContent: boolean
  /** The row's only fold is a query panel with no results under it: nothing folded is drawn, so no disc (#1667). */
  noDisc?: boolean
  // What the bullet's tooltip says: the block's times (lib/block-times.ts).
  title?: string | undefined
  collapsed: boolean
  // What the block is, as a shape: see `bulletGlyphFor`.
  glyph: BulletGlyph
  onToggleCollapse: () => void
  // May return the navigation's promise: the bullet waits for it before it
  // puts back a collapse the double click's first click made.
  onHoist: () => void | Promise<void>
  // A double click with Cmd or Shift opens the row elsewhere, a new tab or
  // the side pane (`useOpenElsewhere`), and leaves this view as it is; true
  // when it did.
  onOpenElsewhere?: ((keys: OpenKeys) => boolean) | undefined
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
  // The row's tags' colours one by one, in the order they stand on the row
  // (`tint` is their blend): with two or more, the halo's fill is a conic
  // gradient through them (`haloGradient`). The glyph keeps `tint`.
  tints?: readonly string[] | undefined
  // Drop the pointer cursor on hover. Used by the in-place portal panel,
  // where the bullet's single-click toggle is suppressed and there's no
  // useful interaction to advertise.
  passive?: boolean | undefined
  // The bullet only draws: no press, no hover step, no pointer. A value
  // Aleph sets (a system field's) keeps its row and its bullet and takes no
  // action on either.
  inert?: boolean | undefined
  // What a decoration draws on the bullet: a shared node's members'
  // initials (`outline-item/SharedMarks.tsx`). Inside the bullet's element, so
  // a press on it is the bullet's.
  marks?: ReactNode
}

/** How long a click on a bullet waits for a second press before it toggles the row (Miguel's answer of 2026-10-10: 100, from 150). */
const CLICK_WAIT = 100
/** How long after a release a second press still makes a double click. */
const DOUBLE_CLICK = 250

export function BlockBullet({
  hasHiddenContent,
  noDisc = false,
  title,
  collapsed,
  glyph,
  onToggleCollapse,
  onHoist,
  onOpenElsewhere,
  tinted = false,
  templated = false,
  tint,
  tints,
  passive = false,
  inert = false,
  marks,
}: BlockBulletProps) {
  // After a click the row waits `CLICK_WAIT` before it toggles, and the
  // double click's window stays open for `DOUBLE_CLICK` from the release.
  // A second press inside the wait hoists with nothing toggled; one after
  // the wait, inside the window, hoists and puts the toggle back once the
  // new view is up. Miguel's answer of 2026-10-08 (TASKS.md): 150 ms, from
  // the 250 ms before U3b, and 100 ms on his look of 2026-10-10; U3b had the click answer at once, so a double
  // click caught the row halfway through opening, and the hoist's
  // animation started from there.
  const toggleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const windowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Whether that click collapsed or expanded the row.
  const toggledRef = useRef(false)

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()

      // Double-click → hoist. Inside the wait, nothing has toggled yet, so
      // the hoist is clean. After it, the first click toggled the row, and
      // the hoist puts it back once the new view has replaced it, so the
      // row is as you left it when you come back and nothing animates
      // (docs/plans/u3b-rows-undo-views.md, item 1).
      if (windowTimerRef.current) {
        clearTimeout(windowTimerRef.current)
        windowTimerRef.current = null
        if (toggleTimerRef.current) {
          clearTimeout(toggleTimerRef.current)
          toggleTimerRef.current = null
        }
        const toggled = toggledRef.current
        toggledRef.current = false
        if (onOpenElsewhere?.(e)) {
          if (toggled) onToggleCollapse()
          return
        }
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
        // The toggle waits for a possible second press; the window for one
        // outlasts the wait (the branch above).
        toggledRef.current = false
        // With Cmd or Shift held the press may be the first of a double
        // click that opens the row elsewhere, where this view stays: the
        // toggle waits out the whole window, so the row never folds and
        // opens again under the new tab or pane.
        const wait = onOpenElsewhere && (isModKey(e) || e.shiftKey) && !e.altKey ? DOUBLE_CLICK : CLICK_WAIT
        toggleTimerRef.current = setTimeout(() => {
          toggleTimerRef.current = null
          toggledRef.current = hasHiddenContent
          if (hasHiddenContent) onToggleCollapse()
        }, wait)
        windowTimerRef.current = setTimeout(() => {
          windowTimerRef.current = null
          toggledRef.current = false
        }, DOUBLE_CLICK)
      }
      window.addEventListener('mousemove', handleMove, true)
      window.addEventListener('mouseup', handleUp, true)
    },
    [hasHiddenContent, onHoist, onOpenElsewhere, onToggleCollapse],
  )

  const wrapperClasses = ['outline-item-toggle']
  if (tinted) wrapperClasses.push('tag-tinted')
  if (templated) wrapperClasses.push('template-tinted')
  // A disc behind the glyph says the row hides content. `data-glyph` and
  // `data-collapsed` name the drawing for the drag layer and the specs, so
  // neither reads it off the SVG's geometry.
  const drawn = hasHiddenContent && !noDisc
  const halo = drawn && collapsed
  const haloFill = drawn && tints !== undefined ? haloGradient(tints) : null
  const bulletClasses = ['outline-item-bullet']
  if (isLineGlyph(glyph)) bulletClasses.push('is-line')
  if (passive) bulletClasses.push('is-passive')
  if (inert) bulletClasses.push('is-inert')
  const style = tint !== undefined ? ({ '--tag-tint': tint } as CSSProperties) : undefined
  return (
    <span className={wrapperClasses.join(' ')} style={style} title={title}>
      <span
        className={bulletClasses.join(' ')}
        data-glyph={glyph}
        {...(halo ? { 'data-collapsed': '' } : {})}
        onMouseDown={inert ? undefined : handleMouseDown}
      >
        <BulletShape glyph={glyph} halo={drawn} haloShown={halo} haloFill={haloFill} />
        {marks}
      </span>
    </span>
  )
}
