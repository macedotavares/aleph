import { useEffect, type RefObject } from 'react'
import { anchorComposition, linkifyAfterInput, releaseCompositionAnchors, repairInlineCode } from '../lib/editor-dom.js'

/**
 * A composition (an accent's dead key, an input method) beside a code span's
 * hidden mark starts on an anchor of its own, so what is being composed
 * shows, and the repair waits for it to end (C2, `anchorComposition`,
 * `repairInlineCode`), for the row editor and the hoisted title. The content
 * was read right already; only the DOM moves.
 *
 * A row's two refs, read at each event: a code block has no marks, so its
 * composition is the browser's own (`codeBlock`), and a composition's end
 * may finish typing "```" on a plain row, which makes it one (`codeFence`, C3).
 */
export function useCompositionRepair(
  ref: RefObject<HTMLDivElement | null>,
  codeBlock?: { readonly current: boolean | undefined },
  codeFence?: { readonly current: () => boolean },
): void {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onCompositionStart = () => {
      if (!codeBlock?.current) anchorComposition(el)
    }
    const onCompositionEnd = () => {
      if (codeBlock?.current) return
      releaseCompositionAnchors()
      if (codeFence?.current()) return
      if (repairInlineCode(el)) linkifyAfterInput(el)
    }
    el.addEventListener('compositionstart', onCompositionStart)
    el.addEventListener('compositionend', onCompositionEnd)
    return () => {
      el.removeEventListener('compositionstart', onCompositionStart)
      el.removeEventListener('compositionend', onCompositionEnd)
    }
  }, [ref, codeBlock, codeFence])
}
