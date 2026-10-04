// The appearance maths (docs/plans/appearance-settings.md): the defaults
// must reproduce the palette as designed, and the two pads must be mutually
// safe — the accent's axis is a per-hue strip whose every point is valid
// under every tint, so the controls never constrain each other (revised
// 2026-10-01 from the earlier pull-the-other guardrail, at Miguel's word).

import { describe, expect, it } from 'vitest'
import { DEFAULT_APPEARANCE, type AppearanceSettings } from '@aleph/shared'
import {
  accentCeiling,
  accentChroma,
  accentFloor,
  appearanceToCss,
  chromeMultiplier,
  lightDrop,
  deltaEok,
  isInGamut,
  lightSurface,
  maxChroma,
  oklchToRgb,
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
})

describe('gamut', () => {
  it('maxChroma sits on the gamut boundary', () => {
    for (const h of [0, 90, 180, 272]) {
      const c = maxChroma(0.475, h)
      expect(isInGamut(0.475, c, h)).toBe(true)
      expect(isInGamut(0.475, c + 0.01, h)).toBe(false)
    }
  })

  it('the whole accent strip stays inside sRGB, in either theme', () => {
    for (let h = 0; h < 360; h += 15) {
      for (const sat of [0, 0.5, 1]) {
        const c = accentChroma(h, sat)
        expect(isInGamut(0.475, c, h), `light h=${h} sat=${sat}`).toBe(true)
        expect(isInGamut(0.7008, c * 0.749, h + 6), `dark h=${h} sat=${sat}`).toBe(true)
      }
    }
  })
})

describe('the accent strip is safe against every tint, on its own', () => {
  it('never dips to grey and always offers some range', () => {
    for (let h = 0; h < 360; h += 5) {
      const floor = accentFloor(h)
      expect(floor, `floor h=${h}`).toBeGreaterThanOrEqual(0.05)
      expect(accentCeiling(h) - floor, `strip h=${h}`).toBeGreaterThanOrEqual(0.0199)
    }
  })

  it('keeps the ink separation wherever the gamut allows it', () => {
    // The inks hold their designed chroma whatever the tint (tokens.css), so
    // the worst case — the tint's hue on the accent's — is a constant, and a
    // floor-level accent stays ΔEok ≥ 0.03 from the muted ink in both
    // themes. Where the gamut is too tight for that (cyan hues), the floor
    // concedes to keep a usable strip, never below 0.05 chroma.
    for (let h = 0; h < 360; h += 5) {
      const floor = accentFloor(h)
      if (floor >= accentCeiling(h) - 0.02 - 1e-9) continue // gamut-limited hue
      const light = deltaEok(
        { l: 0.475, c: floor, h },
        { l: 0.4622, c: 0.0309, h },
      )
      const dark = deltaEok(
        { l: 0.7008, c: floor * 0.749, h: h + 6 },
        { l: 0.7106, c: 0.029, h: h + 6 },
      )
      expect(light, `light h=${h}`).toBeGreaterThanOrEqual(0.0299)
      expect(dark, `dark h=${h}`).toBeGreaterThanOrEqual(0.0299)
    }
  })
})

describe('contrast holds over the whole control space, with nothing clamped', () => {
  const settings: AppearanceSettings[] = []
  for (let chromeHue = 0; chromeHue < 360; chromeHue += 60) {
    for (const chromeSat of [0, 0.25, 0.6, 1]) {
      for (let accentHue = 0; accentHue < 360; accentHue += 60) {
        for (const accentSat of [0, 0.5, 1]) {
          settings.push({ chromeHue, chromeSat, accentHue, accentSat })
        }
      }
    }
  }

  it('every accent reads against both themes (WCAG 4.4:1)', () => {
    // Fixed lightnesses are what carry contrast; this holds them honest over
    // every hue and chroma the pads can produce. 4.4 rather than 4.5: the
    // accent is UI colour (links, focus, the active thing at 15px), and the
    // designed palette itself measures 5.4 with margin that yellows spend.
    for (const s of settings) {
      const c = accentChroma(s.accentHue, s.accentSat)
      const lightAccent: Oklch = { l: 0.475, c, h: s.accentHue }
      const surface = lightSurface(s.chromeHue, s.chromeSat)
      const lightGround: Oklch = { l: 0.977 - lightDrop(s.chromeSat), c: chromeMultiplier(s.chromeSat) * 0.004, h: s.chromeHue }
      expect(wcagContrast(lightAccent, surface), `light ${JSON.stringify(s)}`).toBeGreaterThan(4.4)
      expect(wcagContrast(lightAccent, lightGround)).toBeGreaterThan(4)
      const darkAccent: Oklch = { l: 0.7008, c: c * 0.749, h: s.accentHue + 6 }
      const darkSurface: Oklch = { l: 0.2285, c: chromeMultiplier(s.chromeSat) * 0.0136, h: s.chromeHue }
      expect(wcagContrast(darkAccent, darkSurface), `dark ${JSON.stringify(s)}`).toBeGreaterThan(4.4)
    }
  })

  // The tag palette is Carbon's categorical set since 2026-10-01: fixed
  // hexes in tokens.css that no longer derive from the chrome knobs, so
  // there is nothing parametric to hold here.
})

describe('the light tint', () => {
  it('leaves the designed light palette as it was at the default', () => {
    expect(lightDrop(DEFAULT_APPEARANCE.chromeSat)).toBe(0)
    expect(lightSurface(282, DEFAULT_APPEARANCE.chromeSat)).toEqual({ l: 1, c: 0, h: 282 })
  })

  it('spends the rest of the pad on a darker, tinted paper', () => {
    const top = lightSurface(282, 1)
    expect(top.l).toBeCloseTo(0.94, 6)
    expect(top.c).toBeCloseTo(0.03, 6)
  })

  it('keeps the faint ink as legible on the tinted paper as on white', () => {
    for (let chromeHue = 0; chromeHue < 360; chromeHue += 15) {
      for (const chromeSat of [0.25, 0.6, 1]) {
        const page = lightSurface(chromeHue, chromeSat)
        const faint: Oklch = { l: 0.6488 - lightDrop(chromeSat), c: 0.0312, h: chromeHue }
        const ink: Oklch = { l: 0.2029, c: 0.016, h: chromeHue }
        expect(wcagContrast(faint, page), `faint ${chromeHue} ${chromeSat}`).toBeGreaterThan(3.1)
        expect(wcagContrast(ink, page), `ink ${chromeHue} ${chromeSat}`).toBeGreaterThan(12)
      }
    }
  })
})

describe('deltaEok', () => {
  it('is zero for identical colours and grows with distance', () => {
    const a: Oklch = { l: 0.5, c: 0.1, h: 100 }
    expect(deltaEok(a, a)).toBe(0)
    expect(deltaEok(a, { ...a, h: 180 })).toBeGreaterThan(deltaEok(a, { ...a, h: 120 }))
  })
})
