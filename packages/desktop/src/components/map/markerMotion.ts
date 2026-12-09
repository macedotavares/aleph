import { Marker, type Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useLayoutEffect, useRef } from 'react'
import type { MapPin } from '@aleph/shared'
import { token, tokenMs } from '../../lib/css-tokens.js'
import { present } from '@aleph/shared'

// Groups split and join with motion (docs/plans/map-section.md, part 3, from
// Atlante's `markerMotion.ts`), so the map keeps its sense of place as the
// zoom moves. After each change to the markers shown:
// - a new marker glides out of the marker that held most of its places,
//   growing and fading in, on the travel spring;
// - a marker that stays but moves (a group recentred) glides to its place;
// - a marker that goes glides into the marker that took all its places,
//   shrinking and fading out, on the travel spring, or fades where it stood,
//   at `quick`, when they went to several;
// - a new marker that no marker held (a place coming into the kept area
//   around the view, or one just added) grows and fades in where it stands,
//   at `quick`, as Atlante's do.
// A glide travels, so it moves on the spring (motion rule 5): it starts
// gently, 13% of the way in its first frame, where `base`'s ease-out went 42%
// and read as a jump (your note, 2026-11-18; Atlante's curve goes 17%).
// A marker scrolling out of view goes with none. Each marker's content
// sits in an inner element registered with `ref(key)`; the motion moves it,
// and MapLibre keeps placing the marker. A marker that goes keeps its element
// on the map, in a marker of its own, until its motion ends. Off under
// reduced motion: the markers change in place (motion rule 7).

/** A marker as it is shown: its key, place and places. */
export interface ShownMarker {
  key: string
  lng: number
  lat: number
  members: readonly MapPin[]
  zIndex: number
}

interface Flight {
  animation: Animation
  dx: number
  dy: number
}

/** How small a marker starts as it comes out of a group, and ends as it goes into one. */
const EMERGE_SCALE = 0.6

export function useMarkerMotion(map: MapLibreMap | null, shown: readonly ShownMarker[]): (key: string) => (el: HTMLElement | null) => void {
  const elements = useRef(new Map<string, HTMLElement>())
  const flights = useRef(new Map<string, Flight>())
  const previous = useRef(new Map<string, ShownMarker>())

  const ref = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      // A removed marker's element is kept: it is what glides away.
      if (el !== null) elements.current.set(key, el)
    },
    [],
  )

  useLayoutEffect(() => {
    if (map === null) return
    const before = previous.current
    const now = new Map(shown.map((m) => [m.key, m]))
    previous.current = now
    if (before.size === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const key of elements.current.keys()) if (!now.has(key)) elements.current.delete(key)
      return
    }
    const travel = tokenMs('--motion-travel')
    const spring = token('--ease-spring') || 'ease-out'
    const quick = tokenMs('--motion-quick')
    const easeOut = token('--ease-out') || 'ease-out'

    const ownerBefore = new Map<string, string>()
    for (const m of before.values()) for (const p of m.members) ownerBefore.set(p.id, m.key)
    const ownerNow = new Map<string, string>()
    for (const m of now.values()) for (const p of m.members) ownerNow.set(p.id, m.key)

    /** Where a marker is drawn now, in screen px: its place plus what is left of a glide in progress. */
    const drawnAt = (m: ShownMarker) => {
      const { x, y } = map.project([m.lng, m.lat])
      const flight = flights.current.get(m.key)
      if (flight === undefined) return { x, y }
      const progress = flight.animation.playState === 'running' ? (flight.animation.effect?.getComputedTiming().progress ?? 1) : 1
      return { x: x + flight.dx * (1 - progress), y: y + flight.dy * (1 - progress) }
    }
    const glide = (key: string, el: HTMLElement, frames: Keyframe[], run: { dx: number; dy: number; duration: number; easing: string }) => {
      const { dx, dy, duration, easing } = run
      flights.current.get(key)?.animation.cancel()
      const animation = el.animate(frames, { duration, easing, fill: 'both' })
      const flight = { animation, dx, dy }
      flights.current.set(key, flight)
      animation.onfinish = animation.oncancel = () => {
        if (flights.current.get(key) === flight) flights.current.delete(key)
        if (animation.playState === 'finished') animation.cancel()
      }
    }
    const small = `scale(${EMERGE_SCALE})`

    for (const m of now.values()) {
      const el = elements.current.get(m.key)
      if (el === undefined) continue
      const old = before.get(m.key)
      if (old !== undefined) {
        if (old.lng === m.lng && old.lat === m.lat) continue
        const from = drawnAt(old)
        const to = map.project([m.lng, m.lat])
        const dx = from.x - to.x
        const dy = from.y - to.y
        glide(m.key, el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { dx, dy, duration: travel, easing: spring })
        continue
      }
      // New: out of the marker that held most of its places (the lead's on a tie), else in place.
      const counts = new Map<string, number>()
      let origin: string | undefined
      for (const p of m.members) {
        const owner = ownerBefore.get(p.id)
        if (owner === undefined) continue
        const count = (counts.get(owner) ?? 0) + 1
        counts.set(owner, count)
        if (origin === undefined || count > present(counts.get(origin))) origin = owner
      }
      if (origin === undefined) {
        glide(m.key, el, [{ transform: small, opacity: 0 }, { transform: 'none', opacity: 1 }], { dx: 0, dy: 0, duration: quick, easing: easeOut })
        continue
      }
      const from = drawnAt(present(before.get(origin)))
      const to = map.project([m.lng, m.lat])
      const dx = from.x - to.x
      const dy = from.y - to.y
      glide(m.key, el, [{ transform: `translate(${dx}px, ${dy}px) ${small}`, opacity: 0 }, { transform: 'none', opacity: 1 }], { dx, dy, duration: travel, easing: spring })
    }

    for (const old of before.values()) {
      if (now.has(old.key)) continue
      const el = elements.current.get(old.key)
      elements.current.delete(old.key)
      const destinations = new Set(old.members.map((p) => ownerNow.get(p.id)))
      destinations.delete(undefined)
      // Places no longer shown: the marker scrolled out of view.
      if (el === undefined || destinations.size === 0) continue
      const from = drawnAt(old)
      const shell = document.createElement('div')
      shell.style.pointerEvents = 'none'
      shell.style.zIndex = String(old.zIndex)
      shell.append(el)
      const ghost = new Marker({ element: shell, anchor: 'center' }).setLngLat([old.lng, old.lat]).addTo(map)
      const here = map.project([old.lng, old.lat])
      const sx = from.x - here.x
      const sy = from.y - here.y
      const into = destinations.size === 1 ? now.get(present([...destinations][0])) : undefined
      const start = `translate(${sx}px, ${sy}px)`
      let end = `${start} ${small}`
      if (into !== undefined) {
        const to = map.project([into.lng, into.lat])
        end = `translate(${to.x - here.x}px, ${to.y - here.y}px) ${small}`
      }
      flights.current.get(old.key)?.animation.cancel()
      flights.current.delete(old.key)
      const animation = el.animate([{ transform: start, opacity: 1 }, { transform: end, opacity: 0 }], {
        duration: into !== undefined ? travel : quick,
        easing: into !== undefined ? spring : easeOut,
        fill: 'both',
      })
      animation.onfinish = animation.oncancel = () => ghost.remove()
    }
  }, [map, shown])

  return ref
}
