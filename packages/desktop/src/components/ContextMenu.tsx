import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useDismiss } from '../hooks/useDismiss.js'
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
  // The button that opened the menu. A press on it closes the menu, and its
  // click doesn't open it again (`useDismiss`).
  anchorRef?: RefObject<Element | null> | undefined
}

// Generic right-click / contextual popup primitive. Portals to <body>,
// closes by the popover rule (`useDismiss`: a press outside, Escape, another
// popover opening) and on a scroll outside it, and clamps within the viewport
// after measuring its own size on first paint; one taller than the window
// scrolls. It grows from (x, y), wherever the clamp put it, and leaves back
// towards it.
export function ContextMenu({ x, y, onClose, children, className, anchorRef }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  useOverlayLeave(ref)
  const [pos, setPos] = useState<{ left: number; top: number; origin: string; popDy: string; maxHeight?: number | undefined }>({
    left: x,
    top: y,
    origin: '0px 0px',
    popDy: '-2px',
  })
  // The strip of sidebar the menu covers, backed opaque while the menu is
  // open (Miguel's answer of 2026-10-09, TASKS.md, Styling). Chromium blurs
  // nothing behind a popover where the window is see-through, and under
  // the sidebar it is: its veil sits on the native material, so a menu
  // over it showed the sidebar sharp (the workspace picker, 2026-10-02).
  // The backing paints the page's floor under that strip, below the
  // sidebar, so its veil has pixels to rest on and the menu has pixels to
  // blur; over Graph, whose canvas is opaque, it changes nothing.
  const [backing, setBacking] = useState<{ left: number; top: number; width: number; height: number; radius: string; clip: string } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const margin = 8
    // A menu taller than the window (the row's whole menu in quick capture's
    // short window ran off its bottom) is held to it, and scrolls.
    const room = vh - 2 * margin
    const maxHeight = el.offsetHeight > room ? room : undefined
    const height = Math.min(rect.height, room)
    const left =
      x + rect.width + margin > vw
        ? Math.max(margin, vw - rect.width - margin)
        : x
    const top =
      y + height + margin > vh
        ? Math.max(margin, vh - height - margin)
        : y
    const { transformOrigin, popDy } = popFrom({ x, y }, { left, top, height })
    setPos({ left, top, origin: transformOrigin, popDy, maxHeight })
    const sidebar = document.querySelector('.sidebar:not(.sidebar--hidden)')?.getBoundingClientRect()
    if (sidebar === undefined) {
      setBacking(null)
      return
    }
    // The menu's layout box (`rect` carries the pop's first frame, scaled),
    // in the menu's own shape, its corners rounded as the menu's are, and
    // cut where the sidebar ends: a strip of the menu's rectangle showed its
    // square corners past the menu's round ones (Miguel's look, 2026-10-10).
    const w = el.offsetWidth
    const h = maxHeight ?? el.offsetHeight
    const over = {
      top: Math.max(0, sidebar.top - top),
      right: Math.max(0, left + w - sidebar.right),
      bottom: Math.max(0, top + h - sidebar.bottom),
      left: Math.max(0, sidebar.left - left),
    }
    const covers = w - over.left - over.right > 0 && h - over.top - over.bottom > 0
    setBacking(covers ? {
      left, top, width: w, height: h,
      radius: getComputedStyle(el).borderRadius,
      clip: `inset(${over.top}px ${over.right}px ${over.bottom}px ${over.left}px)`,
    } : null)
  }, [x, y])

  useDismiss(ref, onClose, { trigger: anchorRef, closeOnScroll: true })

  return createPortal(
    <>
    {backing !== null && (
      <div
        className="overlay-backing"
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: backing.left,
          top: backing.top,
          width: backing.width,
          height: backing.height,
          borderRadius: backing.radius,
          clipPath: backing.clip,
        }}
      />
    )}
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
        ...(pos.maxHeight !== undefined ? { maxHeight: pos.maxHeight, overflowY: 'auto' } : {}),
      } as CSSProperties}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
    </>,
    document.body,
  )
}
