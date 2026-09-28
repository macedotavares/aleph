import { useEffect } from 'react'

// How long the caret stays solid after it last moved. The system caret waits
// about as long before it starts blinking again.
const CARET_HOLD_MS = 600

/**
 * Hold the focused editor's caret solid while it moves.
 *
 * The caret breathes (global.css), and a loop keeps running while you type:
 * without this the caret could be fading out under the letter you just typed.
 * Every selection change marks the focused element with `data-caret-hold`,
 * which pauses the loop at full strength; the mark lifts once the caret has
 * been still for `CARET_HOLD_MS`, and the loop starts again from full.
 * Mounted once, for the whole app.
 */
export function useCaretHold(): void {
  useEffect(() => {
    let held: HTMLElement | null = null
    let timer: number | undefined
    const release = () => {
      held?.removeAttribute('data-caret-hold')
      held = null
    }
    const hold = () => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el === document.body) return
      if (held !== el) release()
      el.setAttribute('data-caret-hold', '')
      held = el
      window.clearTimeout(timer)
      timer = window.setTimeout(release, CARET_HOLD_MS)
    }
    document.addEventListener('selectionchange', hold)
    document.addEventListener('input', hold, true)
    return () => {
      document.removeEventListener('selectionchange', hold)
      document.removeEventListener('input', hold, true)
      window.clearTimeout(timer)
      release()
    }
  }, [])
}
