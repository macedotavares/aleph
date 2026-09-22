import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Whether anything has scrolled beneath the titlebar.
 *
 * The frosted band is invisible on an unscrolled page — there is nothing under
 * it to frost, and a faint stripe across an empty view is just chrome for its
 * own sake. It appears the moment content passes under it.
 *
 * Two things move content under the bar, and only one of them fires a scroll
 * event. Scrolling does. Collapsing a long branch — or navigating to a shorter
 * view — shrinks the content until the browser clamps `scrollTop`, and whether
 * that emits a scroll event is not something to rely on. So the element is
 * also measured whenever its content box changes size.
 */
export function useScrolledUnderChrome(): {
  ref: React.RefCallback<HTMLElement>
  scrolled: boolean
  onScroll: () => void
} {
  const [scrolled, setScrolled] = useState(false)
  const elRef = useRef<HTMLElement | null>(null)
  const observerRef = useRef<ResizeObserver | null>(null)

  // `scrollTop > 0` and not a threshold: the bar earning its material the
  // instant the page moves is what makes the window feel attached to the
  // content. A dead zone reads as lag.
  const measure = useCallback(() => {
    const el = elRef.current
    setScrolled(el !== null && el.scrollTop > 0)
  }, [])

  const ref = useCallback<React.RefCallback<HTMLElement>>((node) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    elRef.current = node
    if (!node) return
    measure()
    // The scrollport's own size never changes, so watch what is inside it.
    const child = node.firstElementChild
    if (child) {
      const observer = new ResizeObserver(measure)
      observer.observe(child)
      observerRef.current = observer
    }
  }, [measure])

  useEffect(() => () => observerRef.current?.disconnect(), [])

  return { ref, scrolled, onScroll: measure }
}
