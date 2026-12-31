// A box that eases to its content's new height (design-system Motion, rule 2;
// U4 Step 27). What it holds changes at once, as a panel's words do (D128),
// and its edge travels over `base` from where it stood to where the new
// content ends, clipped while it moves, so what sits below glides, pushed in
// the normal flow, as it does under an opening disclosure. A change of width
// is the window's or the column's and lands at once, and so does every change
// under reduced motion, where travel stops (rule 7), as a disclosure's height
// does there. Keep page's panel is the first box that follows (`KeepPage`,
// between its stages).

import { token, tokenMs } from './css-tokens.js'
import { prefersReducedMotion } from './motion.js'

/**
 * Eases `box`'s height each time `content`, its one child, changes height at
 * the same width. Call it in a layout effect once both are mounted; it
 * returns what stops it. The duration is `--motion-base` as each move
 * starts. Under reduced motion, read at each change, no move starts and the
 * new height stands at once.
 */
export function followHeight(box: HTMLElement, content: HTMLElement): () => void {
  // Nothing to play where nothing animates (jsdom).
  if (typeof box.animate !== 'function') return noop
  const rest = box.style.overflow
  let shown = box.offsetHeight
  let width = content.offsetWidth
  let moving: Animation | null = null
  const settle = () => {
    moving = null
    box.style.overflow = rest
  }
  const observer = new ResizeObserver(() => {
    // Where the edge stands now, then, with nothing running, where the content ends.
    const from = moving === null ? shown : box.offsetHeight
    moving?.cancel()
    settle()
    const to = box.offsetHeight
    const sameWidth = content.offsetWidth === width
    width = content.offsetWidth
    shown = to
    const duration = tokenMs('--motion-base')
    if (!sameWidth || from === to || duration <= 0 || prefersReducedMotion()) return
    // `clip`, never `hidden`, which would make the box a scroll container (CollapsibleBody's note).
    box.style.overflow = 'clip'
    const move = box.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration,
      easing: token('--ease-out') || 'ease-out',
    })
    moving = move
    const done = () => {
      if (moving === move) settle()
    }
    void move.finished.then(done, done)
  })
  observer.observe(content)
  return () => {
    observer.disconnect()
    moving?.cancel()
    settle()
  }
}

function noop(): void {
  /* nothing was started */
}
