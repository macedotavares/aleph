// Back and Forward give a view back its scroll position, as a browser does.
// Each view's last offset is kept as the main column scrolls, keyed by the
// view itself, which is what the back and forward stacks hold. Arriving by
// Back or Forward, the offset is put back once the rows below it have
// loaded; a new navigation leaves the column as it is.

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useNavigationContext, type AppView } from '../contexts/NavigationContext.js'

/** How long a restore waits for the rows to reach the offset, in frames. */
const RESTORE_FRAMES = 60

/** Keep and restore the scroll of `scroller`, the main column. */
export function useHistoryScroll(scroller: RefObject<HTMLElement | null>): void {
  const { view, lastMove } = useNavigationContext()
  const offsets = useRef(new WeakMap<AppView, number>())
  const current = useRef<AppView>(view)

  useLayoutEffect(() => {
    // From the commit on, a scroll belongs to the view on screen: the clamp
    // a shorter page causes is the new view's, not the old one's.
    current.current = view
    if (lastMove === 'push') return
    const top = offsets.current.get(view)
    const el = scroller.current
    if (top === undefined || el === null) return
    let frames = 0
    let raf = 0
    const stop = () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('wheel', stop)
      el.removeEventListener('pointerdown', stop)
      window.removeEventListener('keydown', stop, true)
    }
    // The page loads its rows after it mounts: wait for them to reach the
    // offset, and give up at the deepest it allows. Anything the user does
    // meanwhile wins.
    const step = () => {
      frames += 1
      const room = el.scrollHeight - el.clientHeight
      if (room >= top || frames >= RESTORE_FRAMES) {
        el.scrollTop = Math.min(top, room)
        stop()
        return
      }
      raf = requestAnimationFrame(step)
    }
    el.addEventListener('wheel', stop, { passive: true })
    el.addEventListener('pointerdown', stop)
    window.addEventListener('keydown', stop, true)
    raf = requestAnimationFrame(step)
    return stop
  }, [view, lastMove, scroller])

  useEffect(() => {
    const el = scroller.current
    if (el === null) return
    const onScroll = () => offsets.current.set(current.current, el.scrollTop)
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [scroller])
}
