import { useEffect } from 'react'
import { getPlaces, placeReading } from '../lib/ipc.js'

/** How often the window reads where the Mac is while Places is on. */
const EVERY_MS = 5 * 60_000

/**
 * Where nodes are made (docs/plans/where-made.md): while Settings › Places
 * is on, the window reads where the Mac is (Chromium's own location, Core
 * Location on the Mac, which macOS asks you about once) every five minutes
 * and when it's focused, and gives it to the main process, which stamps the
 * rows you make next. Off, nothing is read.
 */
export function usePlaceReadings(): void {
  useEffect(() => {
    let timer: number | null = null
    let live = true
    const read = () => {
      void getPlaces().then((settings) => {
        if (!live || settings?.on !== true || !('geolocation' in navigator)) return
        navigator.geolocation.getCurrentPosition(
          (p) => void placeReading({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }),
          () => undefined,
          { maximumAge: EVERY_MS, timeout: 30_000 },
        )
      })
    }
    read()
    timer = window.setInterval(read, EVERY_MS)
    window.addEventListener('focus', read)
    window.addEventListener('aleph:places-changed', read)
    return () => {
      live = false
      if (timer !== null) window.clearInterval(timer)
      window.removeEventListener('focus', read)
      window.removeEventListener('aleph:places-changed', read)
    }
  }, [])
}
