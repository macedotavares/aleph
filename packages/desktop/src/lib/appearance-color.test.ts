// The appearance maths (docs/plans/appearance-settings.md): the defaults
// must reproduce the palette as designed, and the guardrails must hold a
// readable pair over the whole control space — these are what let the token
// file hand the chrome's and accent's chroma and hue to the user at all.

import { describe, expect, it } from 'vitest'
import { DEFAULT_APPEARANCE, type AppearanceSettings } from '@aleph/shared'
import {
  accentChroma,
  appearanceToCss,
  chromeMultiplier,
  clampPair,
  deltaEok,
  isInGamut,
  isValidPair,
  maxChroma,
  oklchToRgb,
  validAccentSatRange,
  wcagContrast,
  type Oklch,
} from './appearance-color.js'

/** The pre-settings palette, as hex, against what the knobs now derive. */
const LEGACY: Array<{ name: string; hex: string; derived: Oklch }> = [
  // Light chrome at --chrome-s: 1, --chrome-h: 282.
  { name: 'ground', hex: '#f7f7fa', derived: { l: 0.977, c: 0.004, h: 282 } },
  { name: 'surface-active', hex: '#e8e8f2', derived: { l: 0.9339, c: 0.0134, h: 282 } },
  { name: 'ink', hex: '#15161e', derived: { l: 0.2029, c: 0.016, h: 282 } },
  { name: 'ink-muted', hex: '#55576a', derived: { l: 0.4622, c: 0.0309, h: 282 } },
  { name: 'rule', hex: '#e5e5ee', derived: { l: 0.9245, c: 0.0121, h: 282 } },
  // Light accent at --accent-c: 0.189, --accent-h: 272.
  { name: 'accent', hex: '#3b4ac4', derived: { l: 0.475, c: 0.189, h: 272 } },
  { name: 'accent-hover', hex: '#2f3ca6', derived: { l: 0.4164, c: 0.189 * 0.895, h: 272 } },
  { name: 'accent-edge', hex: '#c3c9f2', derived: { l: 0.8447, c: 0.189 * 0.304, h: 272 } },
  // Dark chrome and accent (the dark blocks scale and rotate the same knobs).
  { name: 'dark ground', hex: '#131419', derived: { l: 0.1924, c: 0.0102, h: 282 } },
  { name: 'dark ink', hex: '#e9e9f2', derived: { l: 0.9366, c: 0.0121, h: 282 } },
  { name: 'dark accent', hex: '#8b94f5', derived: { l: 0.7008, c: 0.189 * 0.749, h: 278 } },
]

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

describe('the default knobs reproduce the designed palette', () => {
  it('emits the designed values for the default settings', () => {
    const css = appearanceToCss(DEFAULT_APPEARANCE)
    expect(css['--chrome-h']).toBe('282')
    expect(Number(css['--chrome-s'])).toBeCloseTo(1, 4)
    expect(css['--accent-h']).toBe('272')
    expect(Number(css['--accent-c'])).toBeCloseTo(0.189, 3)
  })

  it.each(LEGACY)('$name stays within a few channel steps of $hex', ({ hex, derived }) => {
    const [r, g, b] = oklchToRgb(derived.l, derived.c, derived.h)
    const [lr, lg, lb] = hexToRgb(hex)
    // The unified hue (282 for a family measured 276–286) moves channels by
    // at most a few steps at these chromas — under a JND, which is the deal
    // the derivation makes. A regression in the maths shows up far larger.
    expect(Math.abs(r - lr)).toBeLessThanOrEqual(4)
    expect(Math.abs(g - lg)).toBeLessThanOrEqual(4)
    expect(Math.abs(b - lb)).toBeLessThanOrEqual(4)
  })

  it('accepts the default pair without pulling anything', () => {
    expect(isValidPair(DEFAULT_APPEARANCE)).toBe(true)
    expect(clampPair(DEFAULT_APPEARANCE, 'chrome')).toEqual(DEFAULT_APPEARANCE)
    expect(clampPair(DEFAULT_APPEARANCE, 'accent')).toEqual(DEFAULT_APPEARANCE)
  })
})

describe('gamut', () => {
  it('maxChroma sits on the gamut boundary', () => {
    for (const h of [0, 90, 180, 272]) {
      const c = maxChroma(0.475, h)
      expect(isInGamut(0.475, c, h)).toBe(true)
      expect(isInGamut(0.475, c + 0.01, h)).toBe(false)
    }
  })

  it('the accent axis never leaves sRGB, in either theme', () => {
    for (let h = 0; h < 360; h += 15) {
      const c = accentChroma(h, 1)
      expect(isInGamut(0.475, c, h), `light h=${h}`).toBe(true)
      expect(isInGamut(0.7008, c * 0.749, h + 6), `dark h=${h}`).toBe(true)
    }
  })
})

describe('the guardrails hold over the whole control space', () => {
  const settings: AppearanceSettings[] = []
  for (let chromeHue = 0; chromeHue < 360; chromeHue += 60) {
    for (const chromeSat of [0, 0.25, 0.6, 1]) {
      for (let accentHue = 0; accentHue < 360; accentHue += 60) {
        for (const accentSat of [0, 0.3, 0.7, 1]) {
          settings.push({ chromeHue, chromeSat, accentHue, accentSat })
        }
      }
    }
  }

  it('clampPair always lands on a valid pair', () => {
    for (const s of settings) {
      expect(isValidPair(clampPair(s, 'chrome')), JSON.stringify(s)).toBe(true)
      expect(isValidPair(clampPair(s, 'accent')), JSON.stringify(s)).toBe(true)
    }
  })

  it('a valid pair is left exactly alone', () => {
    for (const s of settings) {
      if (!isValidPair(s)) continue
      expect(clampPair(s, 'chrome')).toEqual(s)
      expect(clampPair(s, 'accent')).toEqual(s)
    }
  })

  it('every clamped accent reads against both themes (WCAG 4.4:1)', () => {
    // Fixed lightnesses are what carry contrast; this holds them honest over
    // every hue and chroma the pads can produce. 4.4 rather than 4.5: the
    // accent is UI colour (links, focus, the active thing at 15px), and the
    // designed palette itself measures 5.4 with margin that yellows spend.
    for (const s of settings) {
      const v = clampPair(s, 'chrome')
      const c = accentChroma(v.accentHue, v.accentSat)
      const mult = Math.min(chromeMultiplier(v.chromeSat), 2)
      const lightAccent: Oklch = { l: 0.475, c, h: v.accentHue }
      const white: Oklch = { l: 1, c: 0, h: 0 }
      const lightGround: Oklch = { l: 0.977, c: (v.chromeSat / 0.25) * 0.004, h: v.chromeHue }
      expect(wcagContrast(lightAccent, white), `light ${JSON.stringify(v)}`).toBeGreaterThan(4.4)
      expect(wcagContrast(lightAccent, lightGround)).toBeGreaterThan(4)
      const darkAccent: Oklch = { l: 0.7008, c: c * 0.749, h: v.accentHue + 6 }
      const darkSurface: Oklch = { l: 0.2285, c: (v.chromeSat / 0.25) * 0.0136, h: v.chromeHue }
      expect(wcagContrast(darkAccent, darkSurface), `dark ${JSON.stringify(v)}`).toBeGreaterThan(4.4)
      void mult
    }
  })

  it('tag text keeps its floor on both surfaces at any tint', () => {
    // tokens.css: --tag-c compensates as the chrome's own chroma rises.
    for (const chromeSat of [0, 0.25, 0.5, 1]) {
      const mult = chromeSat / 0.25
      const lightTagC = 0.1 + 0.012 * Math.max(0, mult - 1)
      const darkTagC = 0.11 + 0.012 * Math.max(0, mult - 1)
      for (let chromeHue = 0; chromeHue < 360; chromeHue += 60) {
        for (const tagHue of [20, 80, 140, 200, 260, 320]) {
          const lightTag: Oklch = { l: 0.5, c: lightTagC, h: tagHue }
          const white: Oklch = { l: 1, c: 0, h: 0 }
          expect(wcagContrast(lightTag, white), `light tag h=${tagHue}`).toBeGreaterThan(4.5)
          const darkTag: Oklch = { l: 0.72, c: darkTagC, h: tagHue }
          const darkSurface: Oklch = { l: 0.2285, c: mult * 0.0136, h: chromeHue }
          expect(wcagContrast(darkTag, darkSurface), `dark tag h=${tagHue}`).toBeGreaterThan(4.5)
        }
      }
    }
  })

  it('the valid range the pad shades matches what clamping accepts', () => {
    const tinted: AppearanceSettings = { chromeHue: 272, chromeSat: 1, accentHue: 272, accentSat: 1 }
    const range = validAccentSatRange(272, tinted)
    expect(range).not.toBeNull()
    const [min] = range!
    // Just under the shaded floor is invalid; at it, valid.
    if (min > 0.01) {
      expect(isValidPair({ ...tinted, accentSat: Math.max(0, min - 0.02) })).toBe(false)
    }
    expect(isValidPair({ ...tinted, accentSat: min })).toBe(true)
  })

  it('a tint pushed onto the accent pulls the accent, not the tint', () => {
    // A grey accent (sat 0 → chroma 0) is never valid; editing the tint must
    // mend the pair by moving the accent's saturation.
    const start: AppearanceSettings = { ...DEFAULT_APPEARANCE, accentSat: 0 }
    const pulled = clampPair(start, 'chrome')
    expect(pulled.chromeHue).toBe(start.chromeHue)
    expect(pulled.chromeSat).toBe(start.chromeSat)
    expect(pulled.accentSat).toBeGreaterThan(0)
    expect(isValidPair(pulled)).toBe(true)
  })
})

describe('deltaEok', () => {
  it('is zero for identical colours and grows with distance', () => {
    const a: Oklch = { l: 0.5, c: 0.1, h: 100 }
    expect(deltaEok(a, a)).toBe(0)
    expect(deltaEok(a, { ...a, h: 180 })).toBeGreaterThan(deltaEok(a, { ...a, h: 120 }))
  })
})
