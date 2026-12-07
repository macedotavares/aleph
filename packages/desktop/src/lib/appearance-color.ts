/**
 * The colour math behind Settings → Appearance
 * (docs/plans/appearance-settings.md, Five strips).
 *
 * tokens.css derives every chromatic token from a few custom properties;
 * this module maps the stored `AppearanceSettings` (hues in degrees, the
 * vividnesses and the depth normalized 0–1) onto them, paints the strips,
 * and holds the floors that keep every combination readable. All of it is
 * OKLCH. The chrome's lightness moves only with the depth; the accent's
 * stays where it was designed until its chroma doesn't fit there, and then
 * moves as little as it must, within the AA floors.
 */

import { DEFAULT_APPEARANCE, type AppearanceSettings, present } from '@aleph/shared'

/* ── OKLCH ↔ sRGB ──────────────────────────────────────────────────────── */

export interface Oklch {
  l: number
  c: number
  h: number
}

/** Linear sRGB, possibly outside [0, 1] when the colour is out of gamut. */
function oklchToLinearSrgb(l: number, c: number, h: number): [number, number, number] {
  const hr = (h * Math.PI) / 180
  const a = c * Math.cos(hr)
  const b = c * Math.sin(hr)
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b
  const s_ = l - 0.0894841775 * a - 1.291485548 * b
  const l3 = l_ ** 3
  const m3 = m_ ** 3
  const s3 = s_ ** 3
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ]
}

function toGamma(v: number): number {
  const c = Math.min(1, Math.max(0, v))
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
}

/** sRGB 0–255, gamut-clamped per channel (callers stay inside the gamut). */
export function oklchToRgb(l: number, c: number, h: number): [number, number, number] {
  const [r, g, b] = oklchToLinearSrgb(l, c, h)
  return [Math.round(toGamma(r) * 255), Math.round(toGamma(g) * 255), Math.round(toGamma(b) * 255)]
}

/** sRGB 0–255 as OKLCH, its hue in degrees (0 for a grey). */
export function rgbToOklch(r: number, g: number, b: number): Oklch {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)]
  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
  const c = Math.hypot(a, bb)
  const h = c < 1e-6 ? 0 : ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360
  return { l: L, c, h }
}

export function isInGamut(l: number, c: number, h: number): boolean {
  return oklchToLinearSrgb(l, c, h).every(v => v >= -1e-6 && v <= 1 + 1e-6)
}

/** The largest chroma that stays inside sRGB at this lightness and hue. */
export function maxChroma(l: number, h: number): number {
  let lo = 0
  let hi = 0.5
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (isInGamut(l, mid, h)) lo = mid
    else hi = mid
  }
  return lo
}

/** Perceptual distance in OKLab (a JND is roughly 0.02). */
export function deltaEok(a: Oklch, b: Oklch): number {
  const ha = (a.h * Math.PI) / 180
  const hb = (b.h * Math.PI) / 180
  const dl = a.l - b.l
  const da = a.c * Math.cos(ha) - b.c * Math.cos(hb)
  const db = a.c * Math.sin(ha) - b.c * Math.sin(hb)
  return Math.hypot(dl, da, db)
}

/** WCAG 2 contrast ratio between two in-gamut OKLCH colours. */
export function wcagContrast(a: Oklch, b: Oklch): number {
  const lum = (o: Oklch): number => {
    const [r, g, bl] = oklchToLinearSrgb(o.l, o.c, o.h).map(v => Math.min(1, Math.max(0, v)))
    return 0.2126 * present(r) + 0.7152 * present(g) + 0.0722 * present(bl)
  }
  const la = lum(a)
  const lb = lum(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** WCAG 2 relative luminance of an in-gamut OKLCH colour. */
function luminance(o: Oklch): number {
  const [r, g, b] = oklchToLinearSrgb(o.l, o.c, o.h).map(v => Math.min(1, Math.max(0, v)))
  return 0.2126 * present(r) + 0.7152 * present(g) + 0.0722 * present(b)
}

function ratio(la: number, lb: number): number {
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/* ── The chrome ────────────────────────────────────────────────────────── */

export type Theme = 'light' | 'dark'

/** `--chrome-s`: 1 is the palette as designed; the designed vividness is 0.25. */
function chromeMultiplier(chromeSat: number): number {
  return chromeSat / DEFAULT_APPEARANCE.chromeSat
}

/**
 * The depth's reach (Miguel's answer of 2026-10-18): how far the light
 * chrome steps down from white, every light chrome token and the two faint
 * inks together, and how much deeper the dark chrome's greys go. 0.075 is
 * the most the light ramp gives before the muted ink on a pressed row falls
 * under 4.5:1. tokens.css holds the same numbers.
 */
const LIGHT_DEPTH = 0.075
const DARK_DEPTH = 0.05

export function lightDrop(depth: number): number {
  return depth * LIGHT_DEPTH
}

function darkDrop(depth: number): number {
  return depth * DARK_DEPTH
}

/** The chrome surfaces' designed lightness and chroma, per theme (tokens.css). */
export const CHROME_SURFACES = {
  ground: { light: [0.977, 0.004], dark: [0.1924, 0.0102] },
  surface: { light: [1, 0], dark: [0.2285, 0.0136] },
  sunken: { light: [0.9596, 0.0067], dark: [0.1743, 0.0105] },
  hover: { light: [0.9569, 0.008], dark: [0.2632, 0.0168] },
  active: { light: [0.9339, 0.0134], dark: [0.2968, 0.0199] },
} as const satisfies Record<string, Record<Theme, readonly [number, number]>>

export type ChromeSurface = keyof typeof CHROME_SURFACES

/**
 * A chrome surface under these settings. The light `--surface` is white at
 * depth 0 whatever the vividness, near white having no room for colour, and
 * takes `depth × --chrome-s × 0.0075` of chroma as it steps down.
 */
export function chromeSurface(name: ChromeSurface, theme: Theme, s: AppearanceSettings): Oklch {
  const [l, c] = CHROME_SURFACES[name][theme]
  const m = chromeMultiplier(s.chromeSat)
  if (theme === 'dark') return { l: l - darkDrop(s.chromeDepth), c: m * c, h: s.chromeHue }
  const chroma = name === 'surface' ? s.chromeDepth * m * 0.0075 : m * c
  return { l: l - lightDrop(s.chromeDepth), c: chroma, h: s.chromeHue }
}

/* ── The accent ────────────────────────────────────────────────────────── */

/* The accent's designed placement per theme: its lightness, the dark one's
   scale and rotation against the light, the label on it, and the offset of
   the hover step, which is also the links' ink. Keep in step with
   tokens.css. */
const ACCENT = {
  light: { l: 0.475, scale: 1, rotate: 0, on: 1, linkDl: -0.0586, linkScale: 0.895 },
  dark: { l: 0.7008, scale: 0.749, rotate: 6, on: 0.0075, linkDl: 0.0589, linkScale: 0.6 / 0.749 },
} as const
// `on` is the label's luminance: #ffffff, and #14151c in dark.

/* The washes the accent sits on as a selected thing's ground (tokens.css). */
const WASHES = { light: [0.9514, 0.9218], dark: [0.2693, 0.3057] } as const

/**
 * The greys the accent must stand on, per theme, at the depth least
 * favourable to it: the deepest light chrome, the lightest dark one. With
 * the floors met there, every depth is safe, so the strips never constrain
 * each other. Chroma is left out: at these tints it moves the ratio by a
 * few hundredths, which the margins below absorb, and the test sweeps the
 * tinted surfaces themselves.
 */
function standOn(theme: Theme): { all: number[]; pages: number[] } {
  const depth = theme === 'light' ? 1 : 0
  const grey = (l: number): number => luminance({ l, c: 0, h: 0 })
  const drop = theme === 'light' ? lightDrop(depth) : darkDrop(depth)
  const pages = (['ground', 'surface', 'sunken', 'hover'] as const).map(n => grey(CHROME_SURFACES[n][theme][0] - drop))
  const all = [...pages, grey(CHROME_SURFACES.active[theme][0] - drop), ...WASHES[theme].map(grey)]
  return { all, pages }
}
const STAND_ON = { light: standOn('light'), dark: standOn('dark') }

/* The floors (Miguel's answer of 2026-10-09): 4.5:1 for the label on the
   accent, 3:1 for the accent on the chrome; and the links, which are text in
   the hover step, 4.5:1 on the pages. A small margin covers the tint. */
const TEXT_FLOOR = 4.5 + 0.1
const UI_FLOOR = 3 + 0.1

/** Whether an accent at this lightness and chroma meets every floor in this theme. */
function meetsFloors(theme: Theme, l: number, c: number, h: number): boolean {
  const a = ACCENT[theme]
  if (!isInGamut(l, c, h)) return false
  const lum = luminance({ l, c, h })
  if (ratio(lum, a.on) < TEXT_FLOOR) return false
  const stand = STAND_ON[theme]
  if (stand.all.some(g => ratio(lum, g) < UI_FLOOR)) return false
  const link = luminance({ l: l + a.linkDl, c: c * a.linkScale, h })
  return stand.pages.every(g => ratio(link, g) >= TEXT_FLOOR)
}

const L_STEP = 0.0025
const L_RANGE: readonly [number, number] = [0.3, 0.97]

/**
 * The most chroma this theme's accent reaches at this hue, at any lightness
 * the floors allow. Cached by hue: the strips paint every hue.
 */
const ceilingCache: Record<Theme, Map<number, number>> = { light: new Map(), dark: new Map() }
function themeCeiling(theme: Theme, h: number): number {
  const key = Math.round(h * 4) / 4
  const cached = ceilingCache[theme].get(key)
  if (cached !== undefined) return cached
  let best = 0
  for (let l = L_RANGE[0]; l <= L_RANGE[1]; l += L_STEP) {
    let c = maxChroma(l, key) * 0.995
    // Chroma moves the luminance a little at a fixed lightness, so a point on
    // the gamut's edge may miss a floor that a step less meets.
    while (c > best && !meetsFloors(theme, l, c, key)) c -= 0.004
    if (c > best) best = c
  }
  ceilingCache[theme].set(key, best)
  return best
}

/**
 * Fill the ceiling cache for `hues` in idle time, a slice of a few
 * milliseconds at a time: Settings' accent strip asks for 180 hues in both
 * themes as it first paints, about 360 searches, and with the cache empty
 * the window froze a quarter second on the first opening after each launch
 * (measured 2026-11-13: 236 to 258 ms; 14 ms once warm). The values are the
 * ones the strip would compute. Returns a stop.
 */
export function warmAccentCeilings(hues: readonly number[], sliceMs = 6): () => void {
  let i = 0
  let handle = 0
  let stopped = false
  const idle = typeof requestIdleCallback === 'function'
  const step = () => {
    const until = performance.now() + sliceMs
    while (i < hues.length && performance.now() < until) {
      const h = present(hues[i++])
      themeCeiling('light', h)
      themeCeiling('dark', h + ACCENT.dark.rotate)
    }
    if (i < hues.length && !stopped) handle = idle ? requestIdleCallback(step) : window.setTimeout(step, 16)
  }
  handle = idle ? requestIdleCallback(step) : window.setTimeout(step, 16)
  return () => {
    stopped = true
    if (idle) cancelIdleCallback(handle)
    else window.clearTimeout(handle)
  }
}

/** The lightness nearest the designed one at which this chroma meets every floor. */
function accentLightness(theme: Theme, h: number, c: number): number {
  const home = ACCENT[theme].l
  if (meetsFloors(theme, home, c, h)) return home
  for (let d = L_STEP; d <= 0.7; d += L_STEP) {
    if (home - d >= L_RANGE[0] && meetsFloors(theme, home - d, c, h)) return home - d
    if (home + d <= L_RANGE[1] && meetsFloors(theme, home + d, c, h)) return home + d
  }
  return home
}

/**
 * The accent's chroma runs, per hue, from a floor to a ceiling, and every
 * point between is valid under every chrome (the strips never constrain
 * each other, Miguel's answer of 2026-10-01).
 *
 * The ceiling is the most chroma the hue reaches in BOTH themes at a
 * lightness the floors allow: the dark accent is the light chroma × 0.749
 * at +6°, as designed.
 *
 * The floor keeps the accent an accent. Never grey (0.05), and — where the
 * gamut allows a strip of at least 0.02 above it — at least ~3/2 JNDs of
 * chroma off the muted ink in both themes, at the designed lightnesses. The
 * inks keep their designed chroma whatever the tint (tokens.css), so this
 * worst case (the tint's hue on the accent's) is a constant: at ΔEok 0.03 it
 * works out to `inkC + sqrt(0.03² − ΔL²)` per theme, the dark theme binding
 * through the 0.749 scale.
 */
const INK_MUTED = { light: { l: 0.4622, c: 0.0309 }, dark: { l: 0.7106, c: 0.029 } }
const SEPARATION = 0.03
const INK_SAFE_CHROMA = Math.max(
  INK_MUTED.light.c + Math.sqrt(SEPARATION ** 2 - (ACCENT.light.l - INK_MUTED.light.l) ** 2),
  (INK_MUTED.dark.c + Math.sqrt(SEPARATION ** 2 - (ACCENT.dark.l - INK_MUTED.dark.l) ** 2)) / ACCENT.dark.scale,
)

export function accentCeiling(accentHue: number): number {
  return Math.min(
    themeCeiling('light', accentHue),
    themeCeiling('dark', accentHue + ACCENT.dark.rotate) / ACCENT.dark.scale,
  )
}

export function accentFloor(accentHue: number): number {
  return Math.max(0.05, Math.min(INK_SAFE_CHROMA, accentCeiling(accentHue) - 0.02))
}

export function accentChroma(accentHue: number, accentSat: number): number {
  const floor = accentFloor(accentHue)
  return floor + accentSat * (accentCeiling(accentHue) - floor)
}

/** The accent in each theme: the light chroma, and each theme's own lightness. */
export function accentColour(accentHue: number, accentSat: number, theme: Theme): Oklch {
  const c = accentChroma(accentHue, accentSat)
  const a = ACCENT[theme]
  const h = accentHue + a.rotate
  const chroma = c * a.scale
  return { l: accentLightness(theme, h, chroma), c: chroma, h }
}

/** The custom properties tokens.css derives everything from. */
export function appearanceToCss(s: AppearanceSettings): Record<string, string> {
  return {
    '--chrome-h': String(s.chromeHue),
    '--chrome-s': chromeMultiplier(s.chromeSat).toFixed(4),
    '--chrome-depth': s.chromeDepth.toFixed(4),
    '--accent-h': String(s.accentHue),
    '--accent-c': accentChroma(s.accentHue, s.accentSat).toFixed(4),
    '--accent-l': accentColour(s.accentHue, s.accentSat, 'light').l.toFixed(4),
    '--accent-l-dark': accentColour(s.accentHue, s.accentSat, 'dark').l.toFixed(4),
  }
}
