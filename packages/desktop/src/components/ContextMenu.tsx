import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface ContextMenuProps {
  // Viewport-relative coordinates (typically the right-click event's
  // clientX/clientY). The menu opens with its top-left at these coords
  // and reflows up/left if it would overflow the viewport.
  x: number
  y: number
  onClose: () => void
  children: ReactNode
  // Class on the menu element. Lets callers reuse their own visual
  // styling (e.g. `block-context-menu`) without ContextMenu owning a look.
  className?: string
}

// Generic right-click / contextual popup primitive. Portals to <body>,
// closes on outside-mousedown or Escape, and clamps within the viewport
// after measuring its own size on first paint.
export function ContextMenu({ x, y, onClose, children, className }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y })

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
    setPos({ left, top })
  }, [x, y])

  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    function onScroll() {
      onClose()
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={ref}
      className={className}
      style={{ position: 'fixed', left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>,
    document.body,
  )
}
