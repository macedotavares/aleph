import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'

// Whether a page's View options are open in line under its title (design-system
// D147, docs/plans/view-options-in-line.md). The title's button, the view's
// chip above the list and the card under the title sit in different subtrees,
// so one state serves all three: open for one page at a time, and shut again
// when the page changes, so a hoist, Back, a crumb or a jump leaves them closed.

interface PageViewOptionsValue {
  open: boolean
  /** The card's id: the button's and the chip's `aria-controls`. */
  regionId: string
  /** The card, for focus and for where it stands. */
  regionRef: RefObject<HTMLDivElement>
  /** A press on the button or the chip; `byKey` when it came from the keyboard. */
  toggle: (byKey: boolean) => void
  /** View… from a menu: opens them if shut, and focuses their first control. */
  show: () => void
  close: () => void
  /** The card calls it once it has loaded: focuses the first control if one was asked for. */
  takeFocus: () => void
}

const PageViewOptionsContext = createContext<PageViewOptionsValue | null>(null)

const FIRST_CONTROL = 'select, button:not([tabindex="-1"]), input:not([tabindex="-1"])'

export function PageViewOptionsProvider({ pageId, children }: { pageId: string; children: ReactNode }) {
  const [openFor, setOpenFor] = useState<string | null>(null)
  const open = openFor === pageId
  const regionId = useId()
  const regionRef = useRef<HTMLDivElement>(null)
  const wantFocus = useRef(false)

  useEffect(() => {
    setOpenFor(null)
    wantFocus.current = false
  }, [pageId])

  const takeFocus = useCallback(() => {
    if (!wantFocus.current) return
    wantFocus.current = false
    regionRef.current?.querySelector<HTMLElement>(FIRST_CONTROL)?.focus({ preventScroll: true })
  }, [])

  const close = useCallback(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && regionRef.current?.contains(active) === true) {
      const button = document.querySelector<HTMLElement>(`.page-view-button[aria-controls="${CSS.escape(regionId)}"]`)
      if (button) button.focus({ preventScroll: true })
      else active.blur()
    }
    setOpenFor(null)
  }, [regionId])

  const toggle = useCallback(
    (byKey: boolean) => {
      if (open) {
        close()
        return
      }
      wantFocus.current = byKey
      setOpenFor(pageId)
    },
    [open, close, pageId],
  )

  const show = useCallback(() => {
    wantFocus.current = true
    if (open) takeFocus()
    else setOpenFor(pageId)
  }, [open, takeFocus, pageId])

  // Esc steps out one level: a press something else took (a row, a popover)
  // is left to it, and the next one closes the options.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return
      e.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  const value = useMemo(() => ({ open, regionId, regionRef, toggle, show, close, takeFocus }), [open, regionId, toggle, show, close, takeFocus])
  return <PageViewOptionsContext.Provider value={value}>{children}</PageViewOptionsContext.Provider>
}

export function usePageViewOptions(): PageViewOptionsValue {
  const value = useContext(PageViewOptionsContext)
  if (value === null) throw new Error("the page's View options are read inside a page")
  return value
}
