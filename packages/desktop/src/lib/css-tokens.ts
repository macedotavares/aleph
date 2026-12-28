// Motion tokens as the page computes them now (packages/look/src/tokens.css), for the
// Web Animations that play on them: a value changes under reduced motion,
// so it is read when an animation starts.

/** A duration token in milliseconds. */
export function tokenMs(name: string): number {
  const raw = token(name)
  const n = parseFloat(raw)
  if (!Number.isFinite(n)) return 0
  return raw.endsWith('ms') ? n : n * 1000
}

/** Any token's value, trimmed; '' when it isn't set. */
export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}
