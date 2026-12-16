// A node's text as the surfaces naming it show it (backlog #1641,
// `lib/shown-text.ts`): each formula in its sentence as its value. Two hooks
// over the one function: `useShownText` for a component that draws names
// itself, `useShownLinks` for a container of pills drawn as HTML. Neither
// reads or hears anything until a text holds `{=`.

import { useCallback, useContext, useEffect, useLayoutEffect, useReducer, useRef, type RefObject } from 'react'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { paintShownLinks } from '../lib/shown-links.js'
import { shownText, subscribeShownText } from '../lib/shown-text.js'

/**
 * `shown(id, text, content?)`: what the surface shows for node `id`, which it
 * names by `text` (`shownText`). The component draws again when what it
 * showed changes, from the first time it showed a text holding `{=`.
 */
export function useShownText(): (id: string, text: string, content?: string) => string {
  const { subscribe } = useContext(DataVersionContext)
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const uses = useRef(false)
  useEffect(
    () =>
      subscribeShownText(() => {
        if (uses.current) redraw()
      }),
    [],
  )
  return useCallback(
    (id: string, text: string, content?: string) => {
      if (!text.includes('{=')) return text
      uses.current = true
      return shownText(id, text, subscribe, content)
    },
    [subscribe],
  )
}

/**
 * The pills in `ref`'s element, drawn as HTML from `content`, each showing
 * what its node shows (`paintShownLinks`): after each draw, each time what
 * they show changes, and each time the element's nodes change without a
 * draw (an editor written again, a pill relabelled). Nothing runs while
 * `content` holds no `{=`.
 */
export function useShownLinks(ref: RefObject<HTMLElement | null>, content: string): void {
  const { subscribe } = useContext(DataVersionContext)
  const holds = content.includes('{=')
  useLayoutEffect(() => {
    if (holds && ref.current !== null) paintShownLinks(ref.current, subscribe)
  })
  useEffect(() => {
    const el = ref.current
    if (!holds || el === null) return
    const repaint = () => {
      paintShownLinks(el, subscribe)
    }
    const off = subscribeShownText(repaint)
    const watch = new MutationObserver(repaint)
    watch.observe(el, { childList: true, subtree: true })
    return () => {
      off()
      watch.disconnect()
    }
  }, [ref, holds, subscribe])
}
