/**
 * The window chrome's vertical footprint, read from the CSS that draws it.
 *
 * The frosted titlebar floats over the content, and `.app-main` is a
 * full-height scroll container, so content genuinely passes underneath the
 * bar. Anything that reasons about "the top of what the user can see" —
 * drag autoscroll, marquee hit-testing, popup flipping, the graph's
 * fit-to-viewport — has to subtract the chrome, or it will act on rows that
 * are behind it.
 *
 * The number lives in one place, `--chrome-inset` on `.app-layout`
 * (styles/outliner.css), registered via `@property` so it computes to a real
 * length rather than the literal `calc(...)` string. Reading it here instead
 * of restating `12 + 40 + 8` means the titlebar's height can change in one
 * file and every call site follows.
 */

const FALLBACK = 60

let cached: number | null = null

/** Pixels from the top of the window to the first row the user can see. */
export function chromeInset(): number {
  if (cached !== null) return cached
  if (typeof document === 'undefined') return FALLBACK
  const layout = document.querySelector('.app-layout')
  if (!layout) return FALLBACK
  const raw = getComputedStyle(layout).getPropertyValue('--chrome-inset')
  const value = parseFloat(raw)
  // Not memoised until it resolves: before the first paint, or under a
  // renderer that leaves the property unregistered, parseFloat sees the
  // calc() text and returns NaN. Falling back without caching lets a later
  // call get the real number.
  if (!Number.isFinite(value)) return FALLBACK
  cached = value
  return cached
}
