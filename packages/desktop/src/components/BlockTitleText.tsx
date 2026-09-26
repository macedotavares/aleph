import { motion, type MotionStyle } from 'motion/react'
import type { ReactNode, Ref } from 'react'
import { MOTION } from '../lib/motion.js'

interface BlockTitleTextProps {
  // Per-rendering id used as motion's `layoutId`. Pass the row's
  // `placement.id` on rows; on the title, pass the placement.id of the
  // row the hoist originated from. Different placements of the same
  // block produce different layoutIds, so motion never confuses one
  // rendering of a block with another (no jumping when expanding a
  // sibling that happens to mention the same block, no morph from a
  // stale clone).
  //
  // `null` disables the morph for this rendering — the wrapper still
  // mounts, just without `layoutId`, so motion has nothing to connect
  // it to.
  morphId: string | null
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
 * Shared-layout wrapper used at both ends of the hoist/un-hoist morph.
 * Same `morphId` on the row's text container and on the title's text
 * container lets motion treat them as a single logical element: when one
 * unmounts and the other mounts, motion captures the unmounted one's
 * bounding box and animates the new mount from there.
 *
 * Tags and badges live OUTSIDE this wrapper — they're siblings in the
 * row's flex container, not children here. Keeping them out means tag
 * reflow (e.g. async tag fetches, the user adding a tag) doesn't change
 * the wrapper's bounding box, which would otherwise auto-animate via
 * `layout` and produce the stretch-then-compress flicker we saw on
 * earlier attempts.
 */
export function BlockTitleText({
  morphId,
  children,
  innerRef,
  className,
  taskCount,
}: BlockTitleTextProps) {
  // `layout="position"` (not full `layout`) is deliberate: the morph
  // crosses a font-size boundary (small row text → large title text), and
  // `layout` would bridge that with `transform: scale` — which visibly
  // stretches the glyphs. With `layout="position"` motion only animates
  // the X/Y delta. Font size changes at the boundary (no in-flight grow),
  // but the text never distorts.
  return (
    <motion.div
      ref={innerRef}
      className={className}
      data-task-count={taskCount}
      // The text inside draws it (`::after`), and `attr()` only reads the
      // element's own attributes: a custom property reaches the children.
      {...(taskCount !== undefined ? { style: { '--task-count': JSON.stringify(taskCount) } as MotionStyle } : {})}
      {...(morphId !== null ? { layoutId: `hoist:${morphId}` } : {})}
      layout="position"
      transition={{ duration: MOTION.flow, ease: MOTION.ease }}
    >
      {children}
    </motion.div>
  )
}
