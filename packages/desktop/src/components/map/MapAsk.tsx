import { useLayoutEffect, useRef } from 'react'
import type { MapDetail } from '@aleph/shared'
import { leaveAsCopy } from '../../lib/overlay-motion.js'

/**
 * The question the Map asks at its first open (docs/plans/map-section.md,
 * The drawing): whether to draw streets and detail from the web. Until it's
 * answered the map draws the world built into the app, and nothing about it
 * reaches the web. Either answer is kept, this computer's, and Settings › Places
 * changes it. Arrives at `base`, as an overlay pops; leaves at `quick`.
 */
export function MapAsk({ onAnswer }: { onAnswer: (detail: MapDetail) => void }) {
  const card = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = card.current
    return () => {
      if (el !== null) leaveAsCopy(el)
    }
  }, [])
  return (
    <div ref={card} className="map-ask overlay-surface" role="dialog" aria-labelledby="map-ask-title" style={{ ['--pop-dy' as string]: '2px', transformOrigin: 'bottom center' }}>
      <h2 id="map-ask-title" className="map-ask-title">
        Draw streets and detail from the web?
      </h2>
      <p className="map-ask-text">
        Each area you look at is asked of OpenFreeMap, which sees it and your internet address. Your notes and your places never go. Settings › Places changes it later.
      </p>
      <div className="map-ask-actions">
        <button type="button" className="btn btn--ghost" onClick={() => onAnswer('offline')}>
          Keep it offline
        </button>
        <button type="button" className="btn btn--primary" onClick={() => onAnswer('web')}>
          Draw from the web
        </button>
      </div>
    </div>
  )
}
