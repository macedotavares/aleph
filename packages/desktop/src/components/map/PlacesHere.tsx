import { useEffect, useLayoutEffect, useRef } from 'react'
import type { MapPin } from '@aleph/shared'
import { leaveAsCopy } from '../../lib/overlay-motion.js'

/**
 * The places that share one point, listed by a click on their group
 * (docs/plans/map-section.md, part 3): a group that never splits, however
 * far in. Each row a place with its count; a press selects it as its pin's
 * click would. An overlay, under the group: it arrives on `aleph-pop` at
 * `base`, leaves at `quick`, and closes on Escape, a click elsewhere, or a
 * move of the map.
 */
export function PlacesHere({
  members,
  x,
  y,
  onPick,
  onClose,
}: {
  members: readonly MapPin[]
  x: number
  y: number
  onPick: (id: string) => void
  onClose: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    return () => {
      if (el !== null) leaveAsCopy(el)
    }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const press = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', press, true)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', press, true)
    }
  }, [onClose])
  return (
    <div ref={box} className="map-places-here overlay-surface" role="menu" aria-label="Places here" style={{ left: x, top: y + 16 }}>
      {members.map((m) => (
        <button
          key={m.id}
          type="button"
          role="menuitem"
          className="map-places-here-row"
          onClick={() => {
            onPick(m.id)
          }}
        >
          <span className="map-places-here-name">{m.name}</span>
          <span className="map-places-here-count">{m.notes === 0 ? '' : m.notes.toLocaleString()}</span>
        </button>
      ))}
    </div>
  )
}
