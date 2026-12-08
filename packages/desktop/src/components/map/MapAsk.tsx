import { useLayoutEffect, useRef } from 'react'
import type { MapDetail } from '@aleph/shared'
import { leaveAsCopy } from '../../lib/overlay-motion.js'
import { MAP_DETAIL_WORDS } from '../../lib/map/detail-words.js'
import { Button } from '../buttons/Button.js'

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
        {MAP_DETAIL_WORDS} Settings › Places changes it later.
      </p>
      <div className="map-ask-actions">
        <Button variant="ghost" onClick={() => { onAnswer('offline') }}>
          Keep it offline
        </Button>
        <Button variant="primary" onClick={() => { onAnswer('web') }}>
          Draw from the web
        </Button>
      </div>
    </div>
  )
}
