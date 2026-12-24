import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react'
import { token, tokenMs } from '../lib/css-tokens.js'
import { prefersReducedMotion } from '../lib/motion.js'
import { flipFrom, flipTransform, holdExtent, holdPagePoint, pagePointAt, paperBox } from '../lib/pdf-motion.js'
import type { Point } from '../lib/zoom-pan.js'

// The PDF viewer's zoom step (design-system D94, U4 drift 9, Step 25b): the
// pages ease from their old size to the new one over `base`, round the point
// under the zoom, as the image viewer's step does (D130). pdf.js lays the new
// scale out at once; the step reads where the pages were, lets pdf.js change,
// scrolls the point back, and eases `.pdfViewer` from the old picture to none
// (`lib/pdf-motion.ts`). Under reduced motion it lands in that frame.

/** A page whose width moves less than this has no step to show (pdf.js's limits). */
const SAME_WIDTH_PX = 0.5

interface Running {
  anim: Animation
  release: () => void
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
      // Where the point under the zoom is drawn now, a running tween included.
      const anchor = pagePointAt(pane, at)
      const before = anchor === null ? null : paperBox(anchor.page)
      end('cancel')
      change()
      if (anchor === null || before === null) return
      holdPagePoint(pane, anchor, at)
      const after = paperBox(anchor.page)
      if (prefersReducedMotion() || Math.abs(before.width - after.width) < SAME_WIDTH_PX) return
      const v = viewer.getBoundingClientRect()
      const release = holdExtent(pane)
      const anim = viewer.animate([{ transform: flipTransform(flipFrom(before, after, { x: v.left, y: v.top })) }, { transform: 'none' }], {
        duration: tokenMs('--motion-base'),
        easing: token('--ease-out') || 'ease-out',
      })
      const entry: Running = { anim, release }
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
