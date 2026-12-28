import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { selectionOffsets, selectOffsets } from '../lib/editor-dom.js'
import { useWritingMode } from './WritingModeContext.js'

// Whether a page's View options are open in line under its title (design-system
// D147, docs/plans/view-options-in-line.md). The title's button, the view's
// chip above the list and the card under the title sit in different subtrees,
// so one state serves all three: open for one page at a time, and shut again
// when the page changes, so a hoist, Back, a crumb or a jump leaves them closed.
//
// Writing mode (backlog #2142) leaves the page's furniture out, options left
// open included, and shows them again as it ends. View… asked for in the mode
// shows them there. With no View button to go back to, closing gives the caret
// back to where it was, and a press elsewhere closes them.

interface PageViewOptionsValue {
  open: boolean
  /** Writing mode keeps options opened outside it out of sight until it ends. */
  hidden: boolean
  /** The card's id: the button's and the chip's `aria-controls`. */
  regionId: string
  /** The card, for focus and for where it stands. */
  regionRef: RefObject<HTMLDivElement>
  /** A press on the button or the chip; `byKey` when it came from the keyboard. */
  toggle: (byKey: boolean) => void
  /** View… from a menu or the palette: opens them if shut, and focuses their first control. */
  show: () => void
  close: () => void
  /** The card calls it once it has loaded: focuses the first control if one was asked for. */
  takeFocus: () => void
}

const PageViewOptionsContext = createContext<PageViewOptionsValue | null>(null)

const FIRST_CONTROL = 'select, button:not([tabindex="-1"]), input:not([tabindex="-1"])'

/** A layer over the page: a press in one, such as a picker the options opened, is no press elsewhere. */
const LAYER = '.overlay-surface, [role="dialog"], [role="menu"], [role="listbox"]'

/** Where the caret stood as the options were asked for: a text, and the selection in it. */
interface CaretPlace {
  el: HTMLElement
  selection: [number, number] | null
}

function caretPlace(card: HTMLElement | null): CaretPlace | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || !el.isContentEditable || card?.contains(el) === true) return null
  return { el, selection: selectionOffsets(el) }
}

/**
 * Put the caret back where it was; where it was in no text (the title's menu),
 * at the end of the page's title. A day's title takes no caret.
 */
function giveCaretBack(place: CaretPlace | null, card: HTMLElement | null): void {
  if (place?.el.isConnected === true) {
    place.el.focus({ preventScroll: true })
    if (place.selection !== null) selectOffsets(place.el, place.selection[0], place.selection[1])
    return
  }
  const title = card?.closest('.app-main')?.querySelector<HTMLElement>('.hoist-title[contenteditable="true"]')
  if (title) {
    title.focus({ preventScroll: true })
    window.getSelection()?.selectAllChildren(title)
    window.getSelection()?.collapseToEnd()
  } else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

/**
 * Esc steps out one level: a press something else took (a row, a popover) is
 * left to it, and the next one closes the options. In writing mode they hear
 * it on the document, before the mode does, which leaves on an Escape nothing
 * took.
 */
function useEscapeCloses(open: boolean, writing: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return
    const target: GlobalEventHandlers = writing ? document : window
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return
      e.preventDefault()
      close()
    }
    target.addEventListener('keydown', onKey)
    return () => {
      target.removeEventListener('keydown', onKey)
    }
  }, [open, writing, close])
}

/**
 * Writing mode has no button to close them by, so a press elsewhere does.
 * Heard as the press ends: closing as it began would move the rows from under
 * the pointer. Not on the click, which a press on the page's room never makes
 * (the marquee's shield takes its end).
 */
function usePressElsewhereCloses(listening: boolean, card: RefObject<HTMLDivElement>, close: () => void): void {
  useEffect(() => {
    if (!listening) return
    let elsewhere = false
    const onDown = (e: MouseEvent) => {
      const at = e.target
      elsewhere = e.button === 0 && at instanceof Element && card.current?.contains(at) !== true && at.closest(LAYER) === null
    }
    const onUp = () => {
      if (elsewhere) close()
      elsewhere = false
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('mouseup', onUp, true)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('mouseup', onUp, true)
    }
  }, [listening, card, close])
}

export function PageViewOptionsProvider({ pageId, children }: { pageId: string; children: ReactNode }) {
  const [openFor, setOpenFor] = useState<string | null>(null)
  const writing = useWritingMode().on
  const [askedInMode, setAskedInMode] = useState(false)
  const hidden = writing && !askedInMode
  const open = openFor === pageId && !hidden
  const caret = useRef<CaretPlace | null>(null)
  const regionId = useId()
  const regionRef = useRef<HTMLDivElement>(null)
  const wantFocus = useRef(false)

  useEffect(() => {
    setOpenFor(null)
    wantFocus.current = false
    caret.current = null
  }, [pageId])

  useEffect(() => {
    if (!writing) setAskedInMode(false)
  }, [writing])

  const takeFocus = useCallback(() => {
    if (!wantFocus.current) return
    wantFocus.current = false
    regionRef.current?.querySelector<HTMLElement>(FIRST_CONTROL)?.focus({ preventScroll: true })
  }, [])

  const close = useCallback(() => {
    const active = document.activeElement
    const inside = active instanceof HTMLElement && regionRef.current?.contains(active) === true
    const button = document.querySelector<HTMLElement>(`.page-view-button[aria-controls="${CSS.escape(regionId)}"]`)
    if (button) {
      if (inside) button.focus({ preventScroll: true })
    } else if (writing && (inside || active === document.body)) giveCaretBack(caret.current, regionRef.current)
    else if (inside) active.blur()
    setOpenFor(null)
  }, [regionId, writing])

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
    if (writing) caret.current = caretPlace(regionRef.current)
    setAskedInMode(writing)
    if (open) takeFocus()
    else setOpenFor(pageId)
  }, [open, takeFocus, pageId, writing])

  useEscapeCloses(open, writing, close)
  usePressElsewhereCloses(open && writing, regionRef, close)

  const value = useMemo(() => ({ open, hidden, regionId, regionRef, toggle, show, close, takeFocus }), [open, hidden, regionId, toggle, show, close, takeFocus])
  return <PageViewOptionsContext.Provider value={value}>{children}</PageViewOptionsContext.Provider>
}

export function usePageViewOptions(): PageViewOptionsValue {
  const value = useContext(PageViewOptionsContext)
  if (value === null) throw new Error("the page's View options are read inside a page")
  return value
}
