import { useEffect } from 'react'

/**
 * The rows on the path to focus, kept as `data-on-path` on each
 * `.outline-item` holding it: the thread to the active row (design-system
 * D90) draws from them, with `:focus-within`.
 *
 * Focus passes through no row between two editors: ↑ and ↓ blur one before
 * focusing the next, and the outline is styled in that moment, so a thread
 * drawn from `:focus-within` alone was torn down and made again at every
 * step. The attribute moves in one step, from the old path to the new, when
 * focus lands; it leaves only once focus has rested outside the outline for
 * a frame. So the thread stays put while the caret moves within a list, and
 * a list that starts drawing it is one the path arrived in, which it fades
 * in under (your answer of 2026-11-13).
 */
export function useActivePath(): void {
  useEffect(() => {
    let path: Element[] = []
    let clearing: number | null = null

    const set = (next: Element[]) => {
      const keep = new Set(next)
      for (const el of path) if (!keep.has(el)) el.removeAttribute('data-on-path')
      for (const el of next) if (!el.hasAttribute('data-on-path')) el.setAttribute('data-on-path', '')
      path = next
    }
    const pathTo = (target: EventTarget | null): Element[] => {
      const out: Element[] = []
      if (!(target instanceof Element)) return out
      for (let el = target.closest('.outline-item'); el !== null; el = el.parentElement?.closest('.outline-item') ?? null) out.push(el)
      return out
    }
    const onIn = (e: FocusEvent) => {
      if (clearing !== null) {
        cancelAnimationFrame(clearing)
        clearing = null
      }
      set(pathTo(e.target))
    }
    const onOut = (e: FocusEvent) => {
      // Focus moving to another place in the outline: its focusin sets it.
      if (e.relatedTarget instanceof Element && e.relatedTarget.closest('.outline-item') !== null) return
      if (clearing !== null) return
      clearing = requestAnimationFrame(() => {
        clearing = null
        set(pathTo(document.activeElement))
      })
    }
    document.addEventListener('focusin', onIn)
    document.addEventListener('focusout', onOut)
    return () => {
      document.removeEventListener('focusin', onIn)
      document.removeEventListener('focusout', onOut)
      if (clearing !== null) cancelAnimationFrame(clearing)
      set([])
    }
  }, [])
}
