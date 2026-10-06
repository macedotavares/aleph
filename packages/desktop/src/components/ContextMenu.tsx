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

  useDismiss(ref, onClose, { trigger: anchorRef, closeOnScroll: true })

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
