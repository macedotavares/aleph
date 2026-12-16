// A reference's chip opened in place in one editor (backlog #1640,
// `lib/formula-field-open.ts`): its presses, and, while the editor has the
// focus, each change of the selection; an open chip closes and a selected one
// steps out as the editor loses the focus (#1642). On in an editor that can hold a formula's text: a row's
// (a formula row, a property's formula, a value, a sentence's open formula)
// and a page's title.

import { useEffect, type RefObject } from 'react'
import { closeFieldChipsIn, fieldChipPresses, followFieldSelection } from '../lib/formula-field-open.js'
import { followSelectedFieldChip } from '../lib/formula-field-select.js'

export function useFieldChipOpening(ref: RefObject<HTMLElement | null>, on = true): void {
  useEffect(() => {
    const el = ref.current
    if (!on || el === null) return
    const follow = () => {
      followFieldSelection(el)
      followSelectedFieldChip(el)
    }
    const onFocus = () => {
      document.addEventListener('selectionchange', follow)
    }
    const onBlur = () => {
      document.removeEventListener('selectionchange', follow)
      closeFieldChipsIn(el)
    }
    const stopPresses = fieldChipPresses(el)
    if (document.activeElement === el) onFocus()
    el.addEventListener('focus', onFocus)
    el.addEventListener('blur', onBlur)
    return () => {
      stopPresses()
      document.removeEventListener('selectionchange', follow)
      el.removeEventListener('focus', onFocus)
      el.removeEventListener('blur', onBlur)
    }
  }, [ref, on])
}
