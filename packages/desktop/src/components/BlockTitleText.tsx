import { animate, motion, useMotionValue, type MotionStyle } from 'motion/react'
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { MOTION } from '../lib/motion.js'
import { morphOrigin } from '../lib/hoist-morph.js'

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
}

/**
 * The text of a row or of the hoisted title: both ends of the hoist and
 * unhoist morph.
 *
 * The morph is a FLIP from a recorded origin. Motion's shared layout
 * (`layoutId`) measured the leaving end too late, after React had removed
 * the rows around it, so the title flew in from 124px off (measured
 * 2026-09-28). Now the navigation records the leaving end's box before
 * anything moves, and this text, on mount, starts there and slides into
 * place, translating only: the morph crosses a font-size boundary, and a
 * scale would stretch the glyphs.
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
  useLayoutEffect(() => {
    const el = own.current
    if (origin === null || el === null || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const to = el.getBoundingClientRect()
    const dx = origin.x - to.left
    const dy = origin.y - to.top
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
    // The start has to hold from the very first paint. Motion draws its
    // values on its next frame and starts an animation a frame after that,
    // so the offset goes into the values it draws from, and onto the element
    // by hand for the paint that comes first.
    x.set(dx)
    y.set(dy)
    el.style.transform = `translateX(${dx}px) translateY(${dy}px)`
    const transition = { duration: MOTION.flow, ease: MOTION.ease }
    void animate(x, 0, transition)
    void animate(y, 0, transition)
    // Once, for the mount the navigation made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <motion.div
      ref={setRef}
      className={className}
      data-task-count={taskCount}
      style={{
        x,
        y,
        // The text inside draws it (`::after`), and `attr()` only reads the
        // element's own attributes: a custom property reaches the children.
        ...(taskCount !== undefined ? { '--task-count': JSON.stringify(taskCount) } : {}),
      } as MotionStyle}
    >
      {children}
    </motion.div>
  )
}
