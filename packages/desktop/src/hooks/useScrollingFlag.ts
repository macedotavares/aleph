import { useEffect, useRef } from 'react'
import { MOTION } from '../lib/motion.js'

/**
 * Marks an element `data-scrolling` while a scroller around it moves, and
 * for `quiet` seconds after its last scroll event (`MOTION.settle`, the
 * pointer's own wait): what waits for a pointer to settle, the Trash's
 * buttons (D123), waits for the scroll under it too, since a hover rule
 * alone can't tell that an entry staying under a still pointer, a wheel's
 * notches and a trackpad's glide, is being scrolled past. The attribute is
 * set on the element itself, so no render follows a scroll.
 */
export function useScrollingFlag<T extends HTMLElement>(quiet: number = MOTION.settle) {
  const ref = useRef<T>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onScroll = (e: Event) => {
      const el = ref.current
      // A scroller around the element; one inside it (a code block's) is no
      // scroll of the element's own place.
      if (el === null || !(e.target instanceof Node) || !e.target.contains(el)) return
      el.setAttribute('data-scrolling', '')
      clearTimeout(timer)
      timer = setTimeout(() => ref.current?.removeAttribute('data-scrolling'), quiet * 1000)
    }
    // A scroll event doesn't bubble: the capture phase hears every scroller.
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('scroll', onScroll, true)
      clearTimeout(timer)
    }
  }, [quiet])
  return ref
}
