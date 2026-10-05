import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { tween } from '../lib/motion.js'
import { RevealGateProvider, useRevealGate } from '../contexts/RevealGate.js'

interface CollapsibleBodyProps {
  open: boolean
  className: string
  children: ReactNode
  /**
   * Clip at rest as well, as a row's children always have. Without it the
   * body clips only while it grows or shrinks, so a hover background pulled
   * past its edge (the References breadcrumbs') still shows once it's open.
   */
  clipAlways?: boolean
}

// What a disclosure opens: a row's children, the Properties and Search
// panels, a References subsection. It grows and shrinks on a tween, and
// what sits below moves with it in the normal flow, pushed. Opened or closed
// in one frame, it left the rows below to travel on their own springs past
// the headers that had jumped with it (measured 2026-09-29: the References
// heading moved 124 px in one frame, its rows over 230 ms).
//
// Mounted with its host, it appears at full size (`initial={false}`): only
// `open` animates. Opening, it grows once what it reveals has loaded
// (`RevealGate`), so the grow measures the whole of it.
export function CollapsibleBody({ open, className, children, clipAlways = false }: CollapsibleBodyProps) {
  // A body that mounts after this has rendered once is opening, and starts
  // clipped at zero height; one mounted with its host starts at rest.
  const rendered = useRef(false)
  useEffect(() => { rendered.current = true }, [])
  return (
    <AnimatePresence initial={false}>
      {open && (
        <Body key="body" className={className} clipAlways={clipAlways} opening={rendered.current}>
          {children}
        </Body>
      )}
    </AnimatePresence>
  )
}

// The clip that can't scroll. A body clipped with `overflow: hidden` is a
// scroll container: a right-click that focused a row inside it while it grew
// scrolled the body to show the row (28.5 px, measured 2026-10-05), the rows
// jumped, and the scroll closed the menu the right-click had just opened.
// `clip` cuts the same edge and never scrolls; `flow-root` keeps the block
// formatting context `hidden` gave, so margins inside don't collapse through.
const CLIP = { overflow: 'clip', display: 'flow-root' } as const

// Its own component, so the clip is state of the body: AnimatePresence keeps
// a leaving body mounted and still renders its state, where a prop from the
// parent no longer reaches it. motion's `transitionEnd` never lifted the clip
// after a grow (measured: still `hidden` with the height back at `auto`).
function Body({ className, clipAlways, opening, children }: {
  className: string
  clipAlways: boolean
  opening: boolean
  children: ReactNode
}) {
  const [moving, setMoving] = useState(opening)
  const { ready, gate } = useRevealGate(opening)
  return (
    <motion.div
      className={className}
      initial={{ height: 0, opacity: 0 }}
      animate={ready ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
      exit={{ height: 0, opacity: 0 }}
      transition={tween()}
      style={clipAlways || moving ? CLIP : {}}
      onAnimationStart={() => setMoving(true)}
      onAnimationComplete={() => setMoving(false)}
    >
      <RevealGateProvider value={gate}>{children}</RevealGateProvider>
    </motion.div>
  )
}
