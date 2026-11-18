import type { Map as MapLibreMap } from 'maplibre-gl'

// What of the window the map's chrome covers (docs/plans/map-section.md): the
// titlebar's frosted band at the top, the sidebar at the left when it shows,
// and the side pane at the right when it's open. The two panels are the map's
// own padding (`keepChromePadding`), so the camera's centre is between them,
// a fit keeps places between them, and zoomed all the way out the world fits
// between them. The band isn't: the map runs under its glass to the window's
// top, as a view's rows do, and a fit adds it (`top`).

/** The frosted band's height and the gap below it, as `--chrome-band` and its margin draw them. */
const BAND = 88

export function chromeInsets(): { top: number; left: number; right: number; bottom: number } {
  const sidebar = document.querySelector('.sidebar')
  const pane = document.querySelector('.side-pane')
  const left = sidebar === null ? 0 : Math.max(0, sidebar.getBoundingClientRect().right)
  const right = pane === null ? 0 : Math.max(0, window.innerWidth - pane.getBoundingClientRect().left)
  return { top: BAND, left, right, bottom: 0 }
}

/** How long the padding follows the chrome after it changes: the sidebar's travel, 400 ms, and a little. */
const FOLLOW_MS = 500

/**
 * The chrome's insets as `map`'s padding, kept as the sidebar shows, hides or
 * is dragged, the side pane opens, closes or is dragged, and the window
 * resizes: zoomed all the way out, the world fits the part of the window
 * they leave free, and its edges come out from under them (your note,
 * 2026-11-18: America and Asia stayed under the sidebar and the side pane).
 * Each change keeps what the map shows where it is, following the chrome
 * frame by frame while it moves, and waits for a camera in flight to land.
 * `follow` starts it after a change nothing here hears (the side pane's).
 */
export function keepChromePadding(map: MapLibreMap): { follow: () => void; stop: () => void } {
  let frame = 0
  let until = 0
  const inset = () => ({ ...chromeInsets(), top: 0 })
  const pad = () => {
    const next = inset()
    const now = map.getPadding()
    if (next.top === now.top && next.left === now.left && next.right === now.right && next.bottom === now.bottom) return
    const { clientWidth: w, clientHeight: h } = map.getContainer()
    // The free part's centre now, which becomes the camera's centre: the map holds still.
    const center = map.unproject([next.left + (w - next.left - next.right) / 2, next.top + (h - next.top - next.bottom) / 2])
    map.jumpTo({ center, padding: next })
  }
  const step = () => {
    if (!map.isMoving()) pad()
    frame = performance.now() < until || map.isMoving() ? requestAnimationFrame(step) : 0
  }
  const follow = () => {
    until = performance.now() + FOLLOW_MS
    if (frame === 0) frame = requestAnimationFrame(step)
  }
  // A map just made takes it at once: its camera, kept as the panels' centre, stays that.
  map.setPadding(inset())
  const observer = new MutationObserver(follow)
  const layout = document.querySelector('.app-layout')
  if (layout !== null) observer.observe(layout, { attributes: true, attributeFilter: ['class', 'style'] })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
  window.addEventListener('resize', follow)
  return {
    follow,
    stop: () => {
      observer.disconnect()
      window.removeEventListener('resize', follow)
      cancelAnimationFrame(frame)
    },
  }
}
