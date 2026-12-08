import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { present } from '@aleph/shared'
import type { Placement } from '@floating-ui/dom'
import { useDismiss } from '../hooks/useDismiss.js'
import { useOverlayLeave } from '../hooks/useOverlayLeave.js'
import { POPUP_GAP, float, pointReference, type PlacedBox } from '../lib/floating.js'

interface ContextMenuProps {
  // Viewport-relative coordinates (typically the right-click event's
  // clientX/clientY). The menu opens with its top-left at this point, above
  // it when there's no room below. Without them the menu opens under
  // `anchorRef`.
  x?: number
  y?: number
  onClose: () => void
  children: ReactNode
  // Extra class on the menu element, APPENDED to the `overlay-surface`
  // base. Callers use it for size, padding and tone; they never have to
  // remember to paint the thing.
  className?: string
  // The button that opened the menu. A press on it closes the menu, and its
  // click doesn't open it again (`useDismiss`). With no point, the menu is
  // placed against it.
  anchorRef?: RefObject<Element | null> | undefined
  // Against the anchor: `bottom-start` lines the menu up with the button's
  // left edge, `bottom-end` with its right (a menu at the window's right).
  placement?: Placement
  // Space between the anchor and the menu.
  gap?: number
}

// Generic right-click / contextual popup primitive. Portals to <body>,
// closes by the popover rule (`useDismiss`: a press outside, Escape, another
// popover opening) and on a scroll outside it. Placed by `float`, the one
// placement every overlay takes: held inside the window and clear of the
// titlebar, and one taller than the room it has scrolls, its list fading at
// the edge with more to show. It grows from its anchor and leaves back
// towards it.
export function ContextMenu({ x, y, onClose, children, className, anchorRef, placement, gap }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  useOverlayLeave(ref)
  // The strip of sidebar the menu covers, backed opaque while the menu is
  // open (Miguel's answer of 2026-10-09, TASKS.md, Styling). Chromium blurs
  // nothing behind a popover where the window is see-through, and under
  // the sidebar it is: its veil sits on the native material, so a menu
  // over it showed the sidebar sharp (the workspace picker, 2026-10-02).
  // The backing paints the page's floor under that strip, below the
  // sidebar, so its veil has pixels to rest on and the menu has pixels to
  // blur; over Graph, whose canvas is opaque, it changes nothing.
  const [backing, setBacking] = useState<{ left: number; top: number; width: number; height: number; radius: string; shape: string; clip: string } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const atPoint = x !== undefined && y !== undefined
    const anchor = anchorRef?.current
    if (!atPoint && !anchor) return
    const reference = atPoint ? pointReference(x, y) : present(anchor)
    const g = gap ?? (atPoint ? 0 : POPUP_GAP)
    // Where it opens before `float` has placed it: at the point, or under
    // the anchor. It never starts hidden: a menu that takes the focus as it
    // opens (the workspace menu) couldn't, while hidden.
    const at = reference.getBoundingClientRect()
    el.style.left = `${at.left}px`
    el.style.top = `${at.bottom + g}px`
    const onPlaced = (box: PlacedBox) => {
      const next = backingFor(el, box)
      setBacking(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    const { stop } = float(reference, el, {
      ...(placement ? { placement } : {}),
      gap: g,
      onPlaced,
    })
    return stop
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the effect reads other values as they stand when it runs; the list names its triggers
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
          // React 18's types lack `corner-shape` (D137): the backing copies the menu's.
          ...({ cornerShape: backing.shape } as CSSProperties),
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
      className={className ? `overlay-surface overlay-menu ${className}` : 'overlay-surface overlay-menu'}
      // The object is the same on every render, so React's style diff never
      // clobbers what `float` writes.
      style={{ position: 'fixed' }}
      onContextMenu={(e) => { e.preventDefault() }}
    >
      <div className="overlay-scroll">{children}</div>
    </div>
    </>,
    document.body,
  )
}

// The menu's layout box, in the menu's own shape, its corners rounded as
// the menu's are (the radius and the corner shape both, D81 and D137), and
// cut where the sidebar ends: a strip of the menu's rectangle showed its
// square corners past the menu's round ones (Miguel's look, 2026-10-10).
// Null where the menu doesn't cover the sidebar.
function backingFor(el: HTMLElement, { left, top, width: w, height: h }: PlacedBox) {
  const sidebar = document.querySelector('.sidebar:not(.sidebar--hidden)')?.getBoundingClientRect()
  if (sidebar === undefined) return null
  const over = {
    top: Math.max(0, sidebar.top - top),
    right: Math.max(0, left + w - sidebar.right),
    bottom: Math.max(0, top + h - sidebar.bottom),
    left: Math.max(0, sidebar.left - left),
  }
  const covers = w - over.left - over.right > 0 && h - over.top - over.bottom > 0
  return covers ? {
    left, top, width: w, height: h,
    radius: getComputedStyle(el).borderRadius,
    shape: getComputedStyle(el).getPropertyValue('corner-shape'),
    clip: `inset(${over.top}px ${over.right}px ${over.bottom}px ${over.left}px)`,
  } : null
}
