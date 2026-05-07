import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ReferencesSection } from './ReferencesSection.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'

interface BlockReferenceBadgeProps {
  blockId: string
  // Parent of the current rendering's placement, or null if the rendering
  // isn't a placement (e.g. property-value pill). Forwarded to
  // ReferencesSection so the current placement is excluded from the
  // "Cloned in" list.
  currentParentId: string | null
  // Total references to the block. The badge shows `referenceCount - 1`
  // (excludes the current rendering); caller is expected to gate on
  // `referenceCount > 1` if they want to hide the badge for unique blocks.
  referenceCount: number
}

// Small "N" badge after a row's content, indicating how many other places
// the block is referenced. Clicking opens a floating popover with the same
// references panel that appears under a hoisted block.
export function BlockReferenceBadge({ blockId, currentParentId, referenceCount }: BlockReferenceBadgeProps) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)

  // Compute the popover's position based on the badge rect and the
  // popover's own measured size. Only runs once the popover element is
  // attached so popWidth/popHeight are real (not 0).
  //
  // Horizontal anchoring: prefer dropping the popover from the badge's
  // left edge, but if that would push it past the right of the viewport
  // we right-anchor it to the badge's right edge instead so the popover
  // never extends past the click target. Right-anchoring is also robust
  // against window-chrome width reporting quirks where window.innerWidth
  // can be a few px wider than the actually-visible content area.
  const reposition = useCallback(() => {
    const btn = buttonRef.current
    const pop = popoverRef.current
    if (!btn || !pop) return
    const rect = btn.getBoundingClientRect()
    const popWidth = pop.offsetWidth
    const popHeight = pop.offsetHeight
    const margin = 6
    const spaceBelow = window.innerHeight - rect.bottom
    const top = spaceBelow < popHeight + margin && rect.top > popHeight + margin
      ? rect.top - popHeight - margin
      : rect.bottom + margin
    const wouldOverflowRight = rect.left + popWidth > window.innerWidth - 8
    const anchoredLeft = wouldOverflowRight ? rect.right - popWidth : rect.left
    const left = Math.max(8, anchoredLeft)
    setPosition((prev) =>
      prev && prev.top === top && prev.left === left ? prev : { top, left },
    )
  }, [])

  // Re-clamp on viewport scroll/resize while open. The initial measurement
  // happens via the popoverRef callback below — running it here too would
  // fire before the popover mounts (popWidth=0) and produce a stale value.
  useLayoutEffect(() => {
    if (!open) return
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open, reposition])

  // Reset position when closing so the next open starts hidden until
  // re-measured (avoids a one-frame flash at the previous position).
  useEffect(() => {
    if (!open) setPosition(null)
  }, [open])

  // Callback ref: fires when the popover element mounts. Measures real
  // dimensions and sets the final position; the popover stays
  // visibility:hidden until `position` is non-null so the user never sees
  // the un-clamped intermediate frame.
  const setPopoverRef = useCallback((el: HTMLDivElement | null) => {
    popoverRef.current = el
    if (el) reposition()
  }, [reposition])

  // Dismiss on Escape and on mousedown outside the popover (and outside
  // the trigger, so re-clicking the trigger toggles closed via its own
  // click handler instead of being treated as an outside click).
  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    function onMouseDown(e: MouseEvent) {
      const target = e.target as Node | null
      if (!target) return
      if (popoverRef.current?.contains(target)) return
      if (buttonRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [open])

  const { navigateToBlock } = useNavigationContext()

  // Both nav callbacks close the popover before navigating — leaving it
  // open after a hoist would float above the new view, anchored to a row
  // that no longer exists.
  const handleHoist = useCallback(
    (targetId: string, ancestorIds: string[], fullPath?: string[]) => {
      setOpen(false)
      navigateToBlock(targetId, fullPath ?? ancestorIds)
    },
    [navigateToBlock],
  )
  const handleNavigateAbsolute = useCallback(
    (targetId: string, fullPath: string[]) => {
      setOpen(false)
      navigateToBlock(targetId, fullPath)
    },
    [navigateToBlock],
  )

  const otherCount = referenceCount - 1
  const label = `Referenced in ${otherCount} other ${otherCount === 1 ? 'place' : 'places'}`

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="block-reference-count"
        title={label}
        aria-label={label}
        aria-expanded={open}
        onMouseDown={(e) => {
          // preventDefault: keep focus where it is.
          // stopPropagation: keep document-level mousedown listeners
          // (marquee, DnD, autocomplete dismissers) from interpreting
          // the click as a stray event — important when the badge is
          // rendered inside a PortalView, where any outer-frame
          // dismiss path would tear the portal down before the
          // popover renders.
          e.preventDefault()
          e.stopPropagation()
        }}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((o) => !o)
        }}
      >
        {otherCount}
      </button>
      {open && createPortal(
        <div
          ref={setPopoverRef}
          className="reference-popover"
          style={{
            top: position?.top ?? 0,
            left: position?.left ?? 0,
            visibility: position ? 'visible' : 'hidden',
          }}
          role="dialog"
          aria-label="References"
        >
          <ReferencesSection
            blockId={blockId}
            currentParentId={currentParentId}
            onHoist={handleHoist}
            onNavigateAbsolute={handleNavigateAbsolute}
          />
        </div>,
        document.body,
      )}
    </>
  )
}
