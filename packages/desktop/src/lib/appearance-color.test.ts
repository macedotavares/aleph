// The appearance maths (docs/plans/appearance-settings.md, Five strips):
// the defaults must reproduce the palette as designed, and the five strips
// must be mutually safe — every point of each is valid with every point of
// the others, within the AA floors (the answers of 2026-10-01,
// 2026-10-09 and 2026-10-18), so the controls never constrain each other.

import { describe, expect, it } from 'vitest'
import { DEFAULT_APPEARANCE, type AppearanceSettings } from '@aleph/shared'
import {
  CHROME_SURFACES,
  accentCeiling,
  accentColour,
  accentFloor,
  appearanceToCss,
  chromeSurface,
  isInGamut,
  lightDrop,
  maxChroma,
  oklchToRgb,
  type ChromeSurface,
  type Oklch,
  type Theme,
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
    expect(Number(css['--chrome-depth'])).toBe(0)
    expect(css['--accent-h']).toBe('272')
    expect(Number(css['--accent-c'])).toBeCloseTo(0.189, 3)
    expect(Number(css['--accent-l'])).toBe(0.475)
    expect(Number(css['--accent-l-dark'])).toBe(0.7008)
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
        for (const theme of ['light', 'dark'] as const) {
          const a = accentColour(h, sat, theme)
          expect(isInGamut(a.l, a.c, a.h), `${theme} h=${h} sat=${sat}`).toBe(true)
        }
      }
    }
  })
})

describe('the accent strip', () => {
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
      const light = accentColour(h, 0, 'light')
      const dark = accentColour(h, 0, 'dark')
      expect(deltaEok(light, { l: 0.4622, c: 0.0309, h }), `light h=${h}`).toBeGreaterThanOrEqual(0.0299)
      expect(deltaEok(dark, { l: 0.7106, c: 0.029, h: h + 6 }), `dark h=${h}`).toBeGreaterThanOrEqual(0.0299)
    }
  })

  it('gives a vivid red more chroma than its designed lightness holds, the lightness yielding', () => {
    // A vivid red (13.6°) at the top of its strip: even at the top of the
    // band, accent colours read as bland.
    const red = accentColour(13.6, 1, 'light')
    expect(red.c).toBeGreaterThan(maxChroma(0.475, 13.6) + 0.02)
    expect(red.l).toBeGreaterThan(0.475)
  })

  it('keeps the designed lightness until the chroma needs another', () => {
    const lapis = accentColour(272, DEFAULT_APPEARANCE.accentSat, 'light')
    expect(lapis.l).toBe(0.475)
    expect(lapis.c).toBeCloseTo(0.189, 3)
    const dark = accentColour(272, DEFAULT_APPEARANCE.accentSat, 'dark')
    expect(dark.l).toBe(0.7008)
    expect(dark.h).toBe(278)
  })
})

/* WCAG luminance of an sRGB hex, for the labels on the accent. */
function hexLuminance(hex: string): number {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = hexToRgb(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function luminanceOf(o: Oklch): number {
  return hexLuminance('#' + oklchToRgb(o.l, o.c, o.h).map(v => v.toString(16).padStart(2, '0')).join(''))
}

const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

// The two measures the floors are written in, kept here with the cases that
// read them and apart from the code they measure (test audit RA11). The
// conversion to linear sRGB uses the same OKLab constants as the code's.

/** Linear sRGB of an OKLCH colour, possibly outside [0, 1] when out of gamut. */
function linearSrgb(o: Oklch): [number, number, number] {
  const hr = (o.h * Math.PI) / 180
  const a = o.c * Math.cos(hr)
  const b = o.c * Math.sin(hr)
  const l3 = (o.l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m3 = (o.l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s3 = (o.l - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ]
}

/** Perceptual distance in OKLab (a JND is roughly 0.02). */
function deltaEok(a: Oklch, b: Oklch): number {
  const ha = (a.h * Math.PI) / 180
  const hb = (b.h * Math.PI) / 180
  return Math.hypot(a.l - b.l, a.c * Math.cos(ha) - b.c * Math.cos(hb), a.c * Math.sin(ha) - b.c * Math.sin(hb))
}

/** WCAG 2 contrast ratio between two in-gamut OKLCH colours. */
function wcagContrast(a: Oklch, b: Oklch): number {
  const unit = (v: number) => Math.min(1, Math.max(0, v))
  const lum = (o: Oklch): number => {
    const [r, g, bl] = linearSrgb(o)
    return 0.2126 * unit(r) + 0.7152 * unit(g) + 0.0722 * unit(bl)
  }
  return ratio(lum(a), lum(b))
}

describe('the floors hold over the whole control space, with nothing clamped', () => {
  const settings: AppearanceSettings[] = []
  for (let chromeHue = 0; chromeHue < 360; chromeHue += 60) {
    for (const chromeSat of [0, 0.25, 0.6, 1]) {
      for (const chromeDepth of [0, 0.5, 1]) {
        for (let accentHue = 0; accentHue < 360; accentHue += 30) {
          for (const accentSat of [0, 0.5, 1]) {
            settings.push({ chromeHue, chromeSat, chromeDepth, accentHue, accentSat })
          }
        }
      }
    }
  }
  const SURFACES = Object.keys(CHROME_SURFACES) as ChromeSurface[]
  const PAGES: ChromeSurface[] = ['ground', 'surface', 'sunken', 'hover']
  const LABEL: Record<Theme, number> = { light: hexLuminance('#ffffff'), dark: hexLuminance('#14151c') }
  const LINK = { light: { dl: -0.0586, scale: 0.895 }, dark: { dl: 0.0589, scale: 0.6 / 0.749 } }

  it.each(['light', 'dark'] as const)('%s: the label on the accent 4.5:1, the accent on the chrome 3:1, links 4.5:1', (theme) => {
    for (const s of settings) {
      const accent = accentColour(s.accentHue, s.accentSat, theme)
      const lum = luminanceOf(accent)
      expect(ratio(lum, LABEL[theme]), `label ${JSON.stringify(s)}`).toBeGreaterThanOrEqual(4.5)
      for (const name of SURFACES) {
        const ground = luminanceOf(chromeSurface(name, theme, s))
        expect(ratio(lum, ground), `${name} ${JSON.stringify(s)}`).toBeGreaterThanOrEqual(3)
      }
      const link = luminanceOf({ l: accent.l + LINK[theme].dl, c: accent.c * LINK[theme].scale, h: accent.h })
      for (const name of PAGES) {
        const page = luminanceOf(chromeSurface(name, theme, s))
        expect(ratio(link, page), `link on ${name} ${JSON.stringify(s)}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('the chrome', () => {
  it('rests on an off-white page at depth 0, the dark one as designed', () => {
    const page = chromeSurface('surface', 'light', DEFAULT_APPEARANCE)
    expect(oklchToRgb(page.l, page.c, page.h)).toEqual([250, 250, 250])
    expect(chromeSurface('ground', 'dark', DEFAULT_APPEARANCE)).toEqual({ l: 0.1924, c: 0.0102, h: 282 })
  })

  it('never draws a pure white or a pure black surface, at any setting', () => {
    for (let chromeHue = 0; chromeHue < 360; chromeHue += 30) {
      for (const chromeSat of [0, 0.25, 1]) {
        for (const chromeDepth of [0, 0.5, 1]) {
          const s = { ...DEFAULT_APPEARANCE, chromeHue, chromeSat, chromeDepth }
          for (const name of Object.keys(CHROME_SURFACES) as ChromeSurface[]) {
            const light = chromeSurface(name, 'light', s)
            const dark = chromeSurface(name, 'dark', s)
            expect(Math.min(...oklchToRgb(light.l, light.c, light.h)), `light ${name} ${JSON.stringify(s)}`).toBeLessThan(255)
            expect(Math.max(...oklchToRgb(dark.l, dark.c, dark.h)), `dark ${name} ${JSON.stringify(s)}`).toBeGreaterThan(0)
          }
        }
      }
    }
  })

  it('keeps the light page a neutral off-white at any vividness until the depth steps it down', () => {
    const vivid = { ...DEFAULT_APPEARANCE, chromeSat: 1 }
    expect(chromeSurface('surface', 'light', vivid)).toEqual({ l: 0.985, c: 0, h: 282 })
    const deep = chromeSurface('surface', 'light', { ...vivid, chromeDepth: 1 })
    expect(deep.l).toBeCloseTo(0.925, 6)
    expect(deep.c).toBeCloseTo(0.03, 6)
    // And a soft grey with no colour at all (the answer of 2026-10-18).
    expect(chromeSurface('surface', 'light', { ...DEFAULT_APPEARANCE, chromeSat: 0, chromeDepth: 1 }).c).toBe(0)
  })

  it('takes the dark greys deeper', () => {
    const deep = chromeSurface('ground', 'dark', { ...DEFAULT_APPEARANCE, chromeDepth: 1 })
    expect(deep.l).toBeCloseTo(0.1424, 6)
  })

  it('keeps the inks readable on every surface at every depth', () => {
    const inks: Record<Theme, Oklch[]> = {
      light: [{ l: 0.2029, c: 0.016, h: 0 }, { l: 0.4622, c: 0.0309, h: 0 }],
      dark: [{ l: 0.9366, c: 0.0121, h: 0 }, { l: 0.7106, c: 0.029, h: 0 }],
    }
    for (let chromeHue = 0; chromeHue < 360; chromeHue += 30) {
      for (const chromeSat of [0, 0.25, 1]) {
        for (const chromeDepth of [0, 0.5, 1]) {
          const s = { ...DEFAULT_APPEARANCE, chromeHue, chromeSat, chromeDepth }
          for (const theme of ['light', 'dark'] as const) {
            for (const name of Object.keys(CHROME_SURFACES) as ChromeSurface[]) {
              const ground = chromeSurface(name, theme, s)
              for (const ink of inks[theme]) {
                expect(wcagContrast({ ...ink, h: chromeHue }, ground), `${theme} ${name} ${JSON.stringify(s)}`).toBeGreaterThanOrEqual(4.5)
              }
            }
          }
          // The faint ink steps down with the light page and keeps its contrast.
          const faint: Oklch = { l: 0.6488 - lightDrop(chromeDepth), c: 0.0312, h: chromeHue }
          expect(wcagContrast(faint, chromeSurface('surface', 'light', s)), `faint ${JSON.stringify(s)}`).toBeGreaterThan(3.1)
        }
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
