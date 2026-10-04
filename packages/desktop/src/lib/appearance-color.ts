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
const INK_MUTED = { light: { l: 0.4622, c: 0.0309 }, dark: { l: 0.7106, c: 0.029 } }

/** `--chrome-s`: 1 is the palette as designed; the designed sat is 0.25. */
export function chromeMultiplier(chromeSat: number): number {
  return chromeSat / DEFAULT_APPEARANCE.chromeSat
}

/**
 * How far past the designed saturation the tint is: 0 up to the default,
 * 3 at the top of the pad. The light theme spends it on lightness, since
 * near white there is no room for colour: every light chrome token and
 * the two faint inks give up 0.02 of lightness per step, 0.06 at the top,
 * so the steps between them and the faint inks' contrast hold, and the
 * colour gets room to show. tokens.css holds the same formula.
 */
export function chromeOver(chromeSat: number): number {
  return Math.max(0, chromeMultiplier(chromeSat) - 1)
}

/** The light theme's lightness given up at this saturation (tokens.css). */
export function lightDrop(chromeSat: number): number {
  return chromeOver(chromeSat) * 0.02
}

/**
 * The light `--surface`, the outline page and every raised panel:
 * paper-white up to the default saturation, then a tinted paper whose
 * chroma gains 0.01 per step, 0.03 at the top, what the tightest hues
 * (orange, violet) have room for at that lightness.
 */
export function lightSurface(chromeHue: number, chromeSat: number): Oklch {
  return { l: 1 - lightDrop(chromeSat), c: chromeOver(chromeSat) * 0.01, h: chromeHue }
}

/**
 * The accent axis is a SAFE STRIP per hue: saturation 0 sits on the floor
 * below, 1 on the two-theme sRGB gamut ceiling, so every point of the
 * accent pad is valid against every point of the tint pad and the two
 * controls never constrain each other (the user's ask, 2026-10-01 — no
 * pulling, no excluded region).
 *
 * The ceiling honours the gamut in BOTH themes: the dark accent is the
 * light chroma × 0.749 at its own lightness and hue, and near-blue hues run
 * out of gamut there first.
 *
 * The floor keeps the accent an accent. Never grey (0.05), and — where the
 * gamut allows a strip of at least 0.02 above it — at least ~3/2 JNDs of
 * chroma off the muted ink in both themes. The inks keep their designed
 * chroma whatever the tint (tokens.css), so this worst case (the tint's hue
 * on the accent's) is a CONSTANT, which is what makes the strip safe
 * against every tint: at ΔEok 0.03 it works out to
 * `inkC + sqrt(0.03² − ΔL²)` per theme, the dark theme binding through the
 * 0.749 scale.
 */
const SEPARATION = 0.03
const INK_SAFE_CHROMA = Math.max(
  INK_MUTED.light.c + Math.sqrt(SEPARATION ** 2 - (ACCENT_L_LIGHT - INK_MUTED.light.l) ** 2),
  (INK_MUTED.dark.c + Math.sqrt(SEPARATION ** 2 - (ACCENT_L_DARK - INK_MUTED.dark.l) ** 2)) /
    DARK_ACCENT_SCALE,
)

export function accentCeiling(accentHue: number): number {
  return Math.min(
    maxChroma(ACCENT_L_LIGHT, accentHue),
    maxChroma(ACCENT_L_DARK, accentHue + DARK_ACCENT_ROTATE) / DARK_ACCENT_SCALE,
  )
}

export function accentFloor(accentHue: number): number {
  return Math.max(0.05, Math.min(INK_SAFE_CHROMA, accentCeiling(accentHue) - 0.02))
}

export function accentChroma(accentHue: number, accentSat: number): number {
  const floor = accentFloor(accentHue)
  return floor + accentSat * (accentCeiling(accentHue) - floor)
}

/** The custom properties tokens.css derives everything from. */
export function appearanceToCss(s: AppearanceSettings): Record<string, string> {
  return {
    '--chrome-h': String(s.chromeHue),
    '--chrome-s': chromeMultiplier(s.chromeSat).toFixed(4),
    '--accent-h': String(s.accentHue),
    '--accent-c': accentChroma(s.accentHue, s.accentSat).toFixed(4),
  }
}
