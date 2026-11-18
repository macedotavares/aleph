import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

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
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setHost(document.querySelector<HTMLElement>('.map-backdrop'))
  }, [])
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const mirror = canvas.current
    if (mirror === null) return
    // Nothing drawn yet: the backdrop's ground shows, as the map's own does.
    const clear = () => {
      mirror.width = 0
      mirror.height = 0
    }
    clear()
    if (map === null) return
    const copy = () => {
      const source = map.getCanvas()
      if (mirror.width !== source.width) mirror.width = source.width
      if (mirror.height !== source.height) mirror.height = source.height
      mirror.style.width = source.style.width
      mirror.style.height = source.style.height
      const g = mirror.getContext('2d')
      if (g === null) return
      g.clearRect(0, 0, mirror.width, mirror.height)
      g.drawImage(source, 0, 0)
    }
    const whileFading = () => {
      if (document.documentElement.classList.contains('view-fading')) copy()
    }
    map.on('idle', copy)
    map.on('render', whileFading)
    return () => {
      map.off('idle', copy)
      map.off('render', whileFading)
      clear()
    }
  }, [map, host])
  if (host === null) return null
  return createPortal(<canvas ref={canvas} className={`map-mirror${loading ? ' map-mirror--loading' : ''}`} aria-hidden="true" />, host)
}
