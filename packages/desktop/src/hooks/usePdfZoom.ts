import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react'
import { token, tokenMs } from '../lib/css-tokens.js'
import { prefersReducedMotion } from '../lib/motion.js'
import { flipAt, flipBox, flipFrom, flipTransform, holdExtent, holdPagePoint, pagePointAt, paperBox, type Box, type Flip } from '../lib/pdf-motion.js'
import type { Point } from '../lib/zoom-pan.js'

// The PDF viewer's zoom step (design-system D94, U4 drift 9, Step 25b): the
// pages ease from their old size to the new one over `base`, round the point
// under the zoom, as the image viewer's step does (D130). pdf.js lays the new
// scale out at once; the step reads where the pages were, lets pdf.js change,
// scrolls the point back, and eases `.pdfViewer` from the old picture to none
// (`lib/pdf-motion.ts`). Under reduced motion it lands in that frame.
//
// A step during a step shares the running one's clock. A new animation starts
// at its first commit, after the click's task and pdf.js's layout, while the
// compositor runs the old one on; started there from where the main thread read
// the pages, it would take the screen back. So the new tween starts, on the
// document's timeline, at the time its from-picture is worked out for.

/** A page whose width moves less than this has no step to show (pdf.js's limits). */
const SAME_WIDTH_PX = 0.5

interface Running {
  anim: Animation
  /** The transform the tween starts from. */
  flip: Flip
  release: () => void
}

/** A running tween on the document's clock now. */
interface Standing {
  /** What it shows now. */
  flip: Flip
  /** The clock's time that was worked out for; null for a tween not yet started. */
  time: CSSNumberish | null
}

/** Where `running` stands, from its own start, length and easing; null when none runs. */
function standingOf(running: Running | null): Standing | null {
  const progress = running?.anim.effect?.getComputedTiming().progress
  if (running === null || progress === null || progress === undefined) return null
  return { flip: flipAt(running.flip, progress), time: running.anim.startTime === null ? null : document.timeline.currentTime }
}

export interface PdfZoom {
  /** Run `change` (a pdf.js scale call, which is synchronous) and ease the pages round `at`, in client coordinates. */
  step: (change: () => void, at: Point) => void
  /** Finish a running step now. */
  land: () => void
}

export function usePdfZoom(paneRef: RefObject<HTMLElement | null>): PdfZoom {
  const running = useRef<Running | null>(null)
  // The step's tween, ended at once, its hidden box gone.
  const end = useCallback((how: 'cancel' | 'finish') => {
    const current = running.current
    running.current = null
    if (current === null) return
    if (how === 'finish') current.anim.finish()
    else current.anim.cancel()
    current.release()
  }, [])
  const step = useCallback(
    (change: () => void, at: Point) => {
      const pane = paneRef.current
      const viewer = pane?.querySelector<HTMLElement>('.pdfViewer') ?? null
      if (pane === null || viewer === null) {
        change()
        return
      }
      // Where a running tween has the pages now; it is then ended, so the boxes read are the layout's own.
      const standing = standingOf(running.current)
      end('cancel')
      const origin = viewer.getBoundingClientRect()
      const drawn = (page: HTMLElement): Box => (standing === null ? paperBox(page) : flipBox(standing.flip, paperBox(page), { x: origin.left, y: origin.top }))
      // Where the point under the zoom is on screen.
      const anchor = pagePointAt(pane, at, drawn)
      const before = anchor === null ? null : drawn(anchor.page)
      change()
      if (anchor === null || before === null) return
      holdPagePoint(pane, anchor, at)
      const after = paperBox(anchor.page)
      if (prefersReducedMotion() || Math.abs(before.width - after.width) < SAME_WIDTH_PX) return
      const v = viewer.getBoundingClientRect()
      const release = holdExtent(pane)
      const flip = flipFrom(before, after, { x: v.left, y: v.top })
      const anim = viewer.animate([{ transform: flipTransform(flip) }, { transform: 'none' }], {
        duration: tokenMs('--motion-base'),
        easing: token('--ease-out') || 'ease-out',
      })
      // On the running tween's clock, from the moment `before` is the picture of.
      if (standing !== null && standing.time !== null) anim.startTime = standing.time
      const entry: Running = { anim, flip, release }
      running.current = entry
      // Ended or cancelled, by the guard of its own identity: a cancel's event arrives after the next step has started.
      const done = () => {
        if (running.current !== entry) return
        running.current = null
        release()
      }
      anim.addEventListener('finish', done)
      anim.addEventListener('cancel', done)
    },
    [paneRef, end],
  )
  const land = useCallback(() => {
    end('finish')
  }, [end])
  useEffect(() => land, [land])
  return useMemo(() => ({ step, land }), [step, land])
}
