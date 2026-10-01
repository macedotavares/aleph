/**
 * The colour math behind Settings → Appearance
 * (docs/plans/appearance-settings.md).
 *
 * tokens.css derives every chromatic token from four custom properties; this
 * module maps the stored `AppearanceSettings` (hues in degrees, saturations
 * normalized 0–1) onto them, renders the pads, and holds the guardrails that
 * keep a tint/accent pair readable. All of it is OKLCH: the token file fixes
 * every lightness, so the user's two dimensions are hue and chroma.
 */

import { DEFAULT_APPEARANCE, type AppearanceSettings } from '@aleph/shared'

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
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!
  }
  const la = lum(a)
  const lb = lum(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/* ── The mapping from settings to token knobs ──────────────────────────── */

/* The lightnesses tokens.css fixes for the colours the guardrails compare:
   the accent and the muted ink, per theme, plus the dark accent's measured
   scale and rotation. Keep in step with tokens.css. */
const ACCENT_L_LIGHT = 0.475
const ACCENT_L_DARK = 0.7008
const DARK_ACCENT_SCALE = 0.749
const DARK_ACCENT_ROTATE = 6
const INK_MUTED = { light: { l: 0.4622, k: 0.0309 }, dark: { l: 0.7106, k: 0.029 } }

/** `--chrome-s`: 1 is the palette as designed; the designed sat is 0.25. */
export function chromeMultiplier(chromeSat: number): number {
  return chromeSat / DEFAULT_APPEARANCE.chromeSat
}

/**
 * The accent saturation axis maps onto [0, ceiling(hue)], where the ceiling
 * honours the sRGB gamut in BOTH themes: the dark accent is the light
 * chroma × 0.749 at its own lightness and hue, and near-blue hues run out of
 * gamut there first. An axis capped this way never asks the browser to
 * gamut-map the accent, so what the pad shows is what both themes draw.
 */
export function accentCeiling(accentHue: number): number {
  return Math.min(
    maxChroma(ACCENT_L_LIGHT, accentHue),
    maxChroma(ACCENT_L_DARK, accentHue + DARK_ACCENT_ROTATE) / DARK_ACCENT_SCALE,
  )
}

export function accentChroma(accentHue: number, accentSat: number): number {
  return accentSat * accentCeiling(accentHue)
}

/** The four custom properties tokens.css derives everything from. */
export function appearanceToCss(s: AppearanceSettings): Record<string, string> {
  return {
    '--chrome-h': String(s.chromeHue),
    '--chrome-s': chromeMultiplier(s.chromeSat).toFixed(4),
    '--accent-h': String(s.accentHue),
    '--accent-c': accentChroma(s.accentHue, s.accentSat).toFixed(4),
  }
}

/* ── Guardrails ────────────────────────────────────────────────────────── */

/* The accent must stay an accent: never grey, and far enough from the
   chrome-tinted neutrals that sit nearest it in lightness (the muted ink,
   whose chroma rises with the tint). 0.06 is three JNDs — past it the two
   read as different colours, not shades. Checked in both themes. */
const ACCENT_MIN_CHROMA = 0.05
const MIN_SEPARATION = 0.06

export function isValidPair(s: AppearanceSettings): boolean {
  const c = accentChroma(s.accentHue, s.accentSat)
  if (c < ACCENT_MIN_CHROMA) return false
  const mult = Math.min(chromeMultiplier(s.chromeSat), 2)
  const light = deltaEok(
    { l: ACCENT_L_LIGHT, c, h: s.accentHue },
    { l: INK_MUTED.light.l, c: INK_MUTED.light.k * mult, h: s.chromeHue },
  )
  const dark = deltaEok(
    { l: ACCENT_L_DARK, c: c * DARK_ACCENT_SCALE, h: s.accentHue + DARK_ACCENT_ROTATE },
    { l: INK_MUTED.dark.l, c: INK_MUTED.dark.k * mult, h: s.chromeHue },
  )
  return light >= MIN_SEPARATION && dark >= MIN_SEPARATION
}

/**
 * For the accent pad's shading: the saturations valid at this hue under the
 * current tint, as [min, max] of the normalized axis (max is always 1 — the
 * ceiling already caps the chroma), or null when no saturation is valid.
 */
export function validAccentSatRange(accentHue: number, s: AppearanceSettings): [number, number] | null {
  const probe = { ...s, accentHue }
  for (let sat = 0; sat <= 1.0001; sat += 0.01) {
    if (isValidPair({ ...probe, accentSat: Math.min(sat, 1) })) return [Math.min(sat, 1), 1]
  }
  return null
}

/**
 * The guardrail the user chose: an edit that pushes the pair out of range
 * pulls the OTHER value to the nearest valid point — raising the accent's
 * saturation away from a tint that crept toward it, or calming a tint the
 * accent moved onto. Only saturations move; a hue is always the user's.
 * If even that cannot mend the pair, the edited value is clamped too.
 */
export function clampPair(s: AppearanceSettings, edited: 'chrome' | 'accent'): AppearanceSettings {
  if (isValidPair(s)) return s

  const scan = (fix: (sat: number) => AppearanceSettings, from: number): AppearanceSettings | null => {
    let best: AppearanceSettings | null = null
    let bestDist = Infinity
    for (let sat = 0; sat <= 1.0001; sat += 0.005) {
      const candidate = fix(Math.min(sat, 1))
      if (!isValidPair(candidate)) continue
      const dist = Math.abs(Math.min(sat, 1) - from)
      if (dist < bestDist) {
        best = candidate
        bestDist = dist
      }
    }
    return best
  }

  const byAccent = (): AppearanceSettings | null => scan(sat => ({ ...s, accentSat: sat }), s.accentSat)
  const byChrome = (): AppearanceSettings | null => scan(sat => ({ ...s, chromeSat: sat }), s.chromeSat)

  const other = edited === 'chrome' ? byAccent() : byChrome()
  if (other) return other
  const self = edited === 'chrome' ? byChrome() : byAccent()
  if (self) return self
  return { ...DEFAULT_APPEARANCE }
}
