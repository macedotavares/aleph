import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useOverlayLeave } from '../hooks/useOverlayLeave.js'
import { popFrom } from '../lib/overlay-motion.js'

interface ContextMenuProps {
  // Viewport-relative coordinates (typically the right-click event's
  // clientX/clientY). The menu opens with its top-left at these coords
  // and reflows up/left if it would overflow the viewport.
  x: number
  y: number
  onClose: () => void
  children: ReactNode
  // Extra class on the menu element, APPENDED to the `overlay-surface`
  // base. Callers use it for size, padding and tone; they never have to
  // remember to paint the thing.
  className?: string
  // The button that opened the menu. A press on it is not an outside click:
  // the button's own onClick toggles the menu shut. Without this the press
  // closes the menu and the click that follows reopens it.
  anchorRef?: RefObject<Element | null> | undefined
}

// One popover at a time, app-wide. Opening a menu closes whichever other one
// is open, whatever surface it belongs to. Outside-mousedown already covers
// most of this; the registry covers menus opened without a press elsewhere
// (keyboard, a right-click caught before it bubbles).
let closeOpenMenu: (() => void) | null = null

// Generic right-click / contextual popup primitive. Portals to <body>,
// closes on outside-mousedown, Escape or a scroll outside it, and clamps within the viewport
// after measuring its own size on first paint. It grows from (x, y), wherever
// the clamp put it, and leaves back towards it.
export function ContextMenu({ x, y, onClose, children, className, anchorRef }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  useOverlayLeave(ref)
  const [pos, setPos] = useState<{ left: number; top: number; origin: string; popDy: string }>({
    left: x,
    top: y,
    origin: '0px 0px',
    popDy: '-2px',
  })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const margin = 8
    const left =
      x + rect.width + margin > vw
        ? Math.max(margin, vw - rect.width - margin)
        : x
    const top =
      y + rect.height + margin > vh
        ? Math.max(margin, vh - rect.height - margin)
        : y
    const { transformOrigin, popDy } = popFrom({ x, y }, { left, top, height: rect.height })
    setPos({ left, top, origin: transformOrigin, popDy })
  }, [x, y])

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    const close = () => onCloseRef.current()
    if (closeOpenMenu !== null) closeOpenMenu()
    closeOpenMenu = close
    return () => {
      if (closeOpenMenu === close) closeOpenMenu = null
    }
  }, [])

  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      const target = e.target as Node
      if (ref.current?.contains(target)) return
      if (anchorRef?.current?.contains(target)) return
      onClose()
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    // The page moving under the menu closes it; the menu's own list
    // scrolling doesn't (a code block's languages, TASKS.md 2026-10-06).
    function onScroll(e: Event) {
      if (e.target instanceof Node && ref.current?.contains(e.target)) return
      onClose()
    }
    // Capture phase: triggers and rows stop mousedown propagation (to keep
    // selection and drag out of it), and a bubbling listener never heard
    // those presses — so a second trigger opened a second menu.
    document.addEventListener('mousedown', onMouseDown, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [onClose, anchorRef])

  return createPortal(
    <div
      ref={ref}
      // `overlay-surface` is a zero-specificity floor (see primitives.css):
      // every overlay this primitive renders is painted and stacked, and any
      // caller class still overrides it without a specificity fight.
      //
      // This used to be `className={className}` — a REPLACEMENT — so a caller
      // passing its own class got no base at all. `.settings-popover` did
      // exactly that and rendered as unpainted, unstacked geometry: the tree
      // behind it showed through at full contrast and its items sat on top of
      // the rows beneath.
      className={className ? `overlay-surface ${className}` : 'overlay-surface'}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        transformOrigin: pos.origin,
        '--pop-dy': pos.popDy,
      } as CSSProperties}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>,
    document.body,
  )
}
