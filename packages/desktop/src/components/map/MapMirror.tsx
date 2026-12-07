import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'
import { clearMirror, copyFrame, viewFading } from '../../lib/backdrop-mirror.js'
import { BackdropMirror } from '../BackdropMirror.js'

/**
 * The map's own picture, drawn into its backdrop (`MapBackdrop`, App.tsx).
 * The sidebar's glass frosts the map behind it. While a view fades, the main
 * column is a picture cut at the sidebar's edge, so the backdrop stands in
 * for the map there; a flat colour made the sidebar jump as the fade ended
 * (your recording, 2026-11-18: navy for the fade, then the grey of land).
 * This copies the map's frame into the backdrop each time the map comes to
 * rest, and on each frame it draws while a fade runs, so a fade out of the
 * map starts on what the sidebar frosted and a fade into it ends there. A
 * frame is copied in the map's `render` and `idle`, while it is still in the
 * map's canvas. Its fade-in is the map canvas's own (map.css).
 */
export function MapMirror({ map, loading }: { map: MapLibreMap | null; loading: boolean }) {
  const [mirror, setMirror] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (mirror === null) return
    clearMirror(mirror)
    if (map === null) return
    const copy = () => {
      copyFrame(mirror, [map.getCanvas()])
    }
    const whileFading = () => {
      if (viewFading()) copy()
    }
    map.on('idle', copy)
    map.on('render', whileFading)
    return () => {
      map.off('idle', copy)
      map.off('render', whileFading)
      clearMirror(mirror)
    }
  }, [map, mirror])
  return <BackdropMirror host=".map-backdrop" className={`map-mirror${loading ? ' map-mirror--loading' : ''}`} canvasRef={setMirror} />
}
