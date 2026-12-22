import { animate, motion, useMotionValue } from 'motion/react'
import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode, type Ref } from 'react'
import { SPRING } from '../lib/motion.js'
import { morphOrigin, morphText } from '../lib/hoist-morph.js'

interface BlockTitleTextProps {
  // Where this rendering's text can fly in from (`lib/hoist-morph.ts`). A
  // hoist records the row's text under `title:<block id>` and the title
  // passes that key; an unhoist records the title under `row:<placement
  // id>` and the row passes its own. Keyed per placement, so a clone or a
  // search result showing the same block never takes another rendering's
  // flight. `null` for a rendering that never morphs.
  morphKey: string | null
  children: ReactNode
  // Forwarded to the underlying motion.div so callers (the row's
  // contentEditable, the title's contentEditable) can keep their refs
  // for cursor management.
  innerRef?: Ref<HTMLDivElement>
  className?: string | undefined
  // "2/5": the finished tasks directly under the row (O8). Drawn by CSS
  // right after the text, so it wraps with the words and is never part of
  // what the editor holds.
  taskCount?: string | undefined
  /** A press on the cell outside its text: a row with its tags inline puts the caret in its text. */
  onMouseDown?: ((e: ReactMouseEvent<HTMLDivElement>) => void) | undefined
  /** A row resting as a pill: its node's colour, for the box the cell draws while the pill is selected (D133). */
  tint?: string | undefined
  /** Drawn before the text: a built row's part of its built text before the typed text (backlog #31, D11). */
  before?: ReactNode
}

/**
 * The text of a row or of the hoisted title: both ends of the hoist and
 * unhoist morph.
 *
 * The morph is a FLIP from a recorded origin. Motion's shared layout
 * (`layoutId`) measured the leaving end too late, after React had removed
 * the rows around it, so the title flew in from 124px off (measured
 * 2026-09-28). Now the navigation records the leaving end's glyphs before
 * anything moves, and this text, on mount, starts on them at their size and
 * travels into place as it grows (or shrinks, into a row) to its own. The
 * scale is one factor for both axes, around the first glyph: motion's
 * layout morph scaled a box's width and height apart, which stretched the
 * glyphs. It flies above the rows it crosses, which are in place from the
 * first frame and come later in the page.
 *
 * Tags and badges live OUTSIDE this wrapper, as siblings in the row's flex
 * container, so their reflow never moves the text.
 */
export function BlockTitleText({
  morphKey,
  children,
  innerRef,
  className,
  taskCount,
  onMouseDown,
  tint,
  before = null,
}: BlockTitleTextProps) {
  const own = useRef<HTMLDivElement | null>(null)
  const setRef = useCallback((el: HTMLDivElement | null) => {
    own.current = el
    if (typeof innerRef === 'function') innerRef(el)
    else if (innerRef) (innerRef as { current: HTMLDivElement | null }).current = el
  }, [innerRef])

  const [origin] = useState(() => (morphKey === null ? null : morphOrigin(morphKey)))
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const scale = useMotionValue(1)
  useLayoutEffect(() => {
    const el = own.current
    if (origin === null || el === null || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const to = morphText(el)
    const dx = origin.x - to.x
    const dy = origin.y - to.y
    const s = origin.fontSize / to.fontSize
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < 0.01) return
    // It grows around its first glyph, which is the point that travels
    // from the origin's first glyph.
    const box = el.getBoundingClientRect()
    el.style.transformOrigin = `${to.x - box.left}px ${to.y - box.top}px`
    // The start has to hold from the very first paint. Motion draws its
    // values on its next frame and starts an animation a frame after that,
    // so the offset goes into the values it draws from, and onto the element
    // by hand for the paint that comes first.
    x.set(dx)
    y.set(dy)
    scale.set(s)
    el.style.transform = `translateX(${dx}px) translateY(${dy}px) scale(${s})`
    el.style.position = 'relative'
    el.style.zIndex = '1'
    void Promise.all([
      animate(x, 0, SPRING.view),
      animate(y, 0, SPRING.view),
      animate(scale, 1, SPRING.view),
    ]).then(() => {
      el.style.position = ''
      el.style.zIndex = ''
    })
    // Once, for the mount the navigation made.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the mount the navigation made
  }, [])

  return (
    <motion.div
      ref={setRef}
      className={className}
      data-task-count={taskCount}
      onMouseDown={onMouseDown}
      style={{
        x,
        y,
        scale,
        // The text inside draws it (`::after`), and `attr()` only reads the
        // element's own attributes: a custom property reaches the children.
        ...(taskCount !== undefined ? { '--task-count': JSON.stringify(taskCount) } : {}),
        ...(tint !== undefined ? { '--row-pill-tint': tint } : {}),
      }}
    >
      {before}
      {children}
    </motion.div>
  )
}
