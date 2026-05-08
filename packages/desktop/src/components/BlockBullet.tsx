import { useCallback, useRef } from 'react'

interface BlockBulletProps {
  hasHiddenContent: boolean
  collapsed: boolean
  isClone: boolean
  onToggleCollapse: () => void
  onHoist: () => void
  // When true, the bullet takes on the tag accent color so tagged rows
  // are scannable at a glance.
  tinted?: boolean | undefined
  // When true, the bullet renders in the template accent color — flags
  // blocks that were seeded by tag-template application.
  templated?: boolean | undefined
  // Search-kind blocks render a magnifying-glass glyph instead of the
  // default dot, signalling that the row's children are computed.
  isSearch?: boolean | undefined
  // Drop the pointer cursor on hover. Used by the in-place portal panel,
  // where the bullet's single-click toggle is suppressed and there's no
  // useful interaction to advertise.
  passive?: boolean | undefined
}

export function BlockBullet({
  hasHiddenContent,
  collapsed,
  isClone,
  onToggleCollapse,
  onHoist,
  tinted = false,
  templated = false,
  isSearch = false,
  passive = false,
}: BlockBulletProps) {
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()

      // Double-click → hoist. The first click set a 250ms timer; if a second
      // mousedown lands while the timer is still pending, treat it as a hoist.
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current)
        clickTimerRef.current = null
        onHoist()
        return
      }

      // Single-click resolves on mouseup, not mousedown — the DnD layer
      // (useOutlinerDnD) owns the press and may activate a drag at >4px
      // displacement. We only fire the toggle if the press ended without a
      // drag. Listeners are torn down on release so they can't cancel the
      // toggle after the click is over.
      const startX = e.clientX
      const startY = e.clientY
      let dragged = false

      function handleMove(ev: MouseEvent) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
          dragged = true
          window.removeEventListener('mousemove', handleMove, true)
        }
      }
      function handleUp() {
        window.removeEventListener('mousemove', handleMove, true)
        window.removeEventListener('mouseup', handleUp, true)
        if (dragged) return
        // Schedule the toggle so a quick second click can preempt it as a
        // double-click → hoist. Cleared by the double-click branch above.
        clickTimerRef.current = setTimeout(() => {
          clickTimerRef.current = null
          if (hasHiddenContent) onToggleCollapse()
        }, 250)
      }
      window.addEventListener('mousemove', handleMove, true)
      window.addEventListener('mouseup', handleUp, true)
    },
    [hasHiddenContent, onHoist, onToggleCollapse],
  )

  const wrapperClasses = ['outline-item-toggle']
  if (tinted) wrapperClasses.push('tag-tinted')
  if (templated) wrapperClasses.push('template-tinted')
  return (
    <span className={wrapperClasses.join(' ')}>
      <span
        className={passive ? 'outline-item-bullet is-passive' : 'outline-item-bullet'}
        onMouseDown={handleMouseDown}
      >
        {isSearch && hasHiddenContent && collapsed ? (
          // Collapsed search bullet: same outer "halo" circle as the regular
          // collapsed bullet, with a magnifying-glass glyph inside instead of
          // the inner solid dot. The handle slightly clips the halo — fine
          // for now per design.
          <svg width="14" height="14" viewBox="0 0 14 14">
            <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="6" cy="6" r="2.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <line x1="8" y1="8" x2="10" y2="10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        ) : isSearch ? (
          // Expanded search bullet: just the magnifying glass at the same
          // size as the regular expanded bullet (10×10).
          <svg width="10" height="10" viewBox="0 0 10 10">
            <circle cx="4" cy="4" r="2.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <line x1="6" y1="6" x2="9" y2="9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        ) : hasHiddenContent && collapsed ? (
          <svg width="14" height="14" viewBox="0 0 14 14">
            <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
            {isClone ? (
              <rect x="5" y="5" width="4" height="4" fill="currentColor" transform="rotate(45 7 7)" />
            ) : (
              <circle cx="7" cy="7" r="3" fill="currentColor" />
            )}
          </svg>
        ) : isClone ? (
          <svg width="10" height="10" viewBox="0 0 10 10">
            <rect x="2" y="2" width="6" height="6" fill="currentColor" transform="rotate(45 5 5)" />
          </svg>
        ) : (
          <svg width="10" height="10" viewBox="0 0 10 10">
            <circle cx="5" cy="5" r="3" fill="currentColor" />
          </svg>
        )}
      </span>
    </span>
  )
}
