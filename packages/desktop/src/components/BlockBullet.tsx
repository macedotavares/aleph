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
}

export function BlockBullet({
  hasHiddenContent,
  collapsed,
  isClone,
  onToggleCollapse,
  onHoist,
  tinted = false,
}: BlockBulletProps) {
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current)
        clickTimerRef.current = null
        onHoist()
        return
      }
      clickTimerRef.current = setTimeout(() => {
        clickTimerRef.current = null
        document.removeEventListener('mousemove', handleDragGuard, true)
        if (hasHiddenContent) onToggleCollapse()
      }, 250)
      // Cancel the pending toggle if the user starts dragging the bullet.
      // The DnD layer (useOutlinerDnD) takes over when displacement crosses
      // its own threshold; without this the timer would fire after release
      // and toggle the just-dropped block's children.
      const startX = e.clientX
      const startY = e.clientY
      function handleDragGuard(ev: MouseEvent) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 3) {
          if (clickTimerRef.current) {
            clearTimeout(clickTimerRef.current)
            clickTimerRef.current = null
          }
          document.removeEventListener('mousemove', handleDragGuard, true)
        }
      }
      document.addEventListener('mousemove', handleDragGuard, true)
    },
    [hasHiddenContent, onHoist, onToggleCollapse],
  )

  return (
    <span className={tinted ? 'outline-item-toggle tag-tinted' : 'outline-item-toggle'}>
      <span className="outline-item-bullet" onMouseDown={handleMouseDown}>
        {hasHiddenContent && collapsed ? (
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
