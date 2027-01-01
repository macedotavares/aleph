import { describe, expect, it } from 'vitest'
import { isCustomTagColor, present } from '@aleph/shared'
import { rgbToOklch } from './appearance-color.js'
import { blendTagTints, haloGradient, tagTintVar } from '@aleph/look/tints'
import { ownTagColor, ownTagHueStrength, ownTagInk } from './tag-tint.js'

describe('tagTintVar', () => {
  it('names one of the twelve by its token', () => {
    expect(tagTintVar('teal')).toBe('var(--tag-teal)')
  })

  it('draws a colour of your own at each theme’s lightness, its strength held', () => {
    expect(tagTintVar('#3a7bd5')).toBe(
      'light-dark(oklch(from #3a7bd5 0.5 min(c, 0.2) h), oklch(from #3a7bd5 0.74 min(c, 0.2) h))',
    )
  })
})

describe('blendTagTints', () => {
  it('gives nothing for no tags', () => {
    expect(blendTagTints([])).toBeNull()
  })

  it('passes one tint through', () => {
    expect(blendTagTints(['var(--tag-red)'])).toBe('var(--tag-red)')
  })

  it('mixes two equally, in oklch', () => {
    expect(blendTagTints(['var(--tag-red)', 'var(--tag-cyan)'])).toBe(
      'color-mix(in oklch, var(--tag-red), var(--tag-cyan))',
    )
  })

  it('gives three an equal share', () => {
    expect(blendTagTints(['a', 'b', 'c'])).toBe(
      'color-mix(in oklch, color-mix(in oklch, a, b) 66.67%, c)',
    )
  })

  it('gives four an equal share', () => {
    expect(blendTagTints(['a', 'b', 'c', 'd'])).toBe(
      'color-mix(in oklch, color-mix(in oklch, color-mix(in oklch, a, b) 66.67%, c) 75%, d)',
    )
  })
})

describe('haloGradient', () => {
  const at = (t: string) => `oklch(from ${t} var(--halo-l) c h)`

  it('draws nothing for no tag and none for one: a lone tag keeps the glyph’s own colour', () => {
    expect(haloGradient([])).toBeNull()
    expect(haloGradient(['var(--tag-red)'])).toBeNull()
  })

  it('closes the circle with the first colour, from 12 o’clock, blended in oklab', () => {
    expect(haloGradient(['var(--tag-red)', 'var(--tag-cyan)'])).toBe(
      `conic-gradient(in oklab from 0deg, ${at('var(--tag-red)')}, ${at('var(--tag-cyan)')}, ${at('var(--tag-red)')})`,
    )
  })

  it('keeps the tags in the order they stand on the row, one stop each', () => {
    const stops = present(haloGradient(['a', 'b', 'c', 'd', 'e'])).split(oklchFrom).slice(1)
    expect(stops.map((s) => present(/^(\w)/.exec(s))[1])).toEqual(['a', 'b', 'c', 'd', 'e', 'a'])
  })
})

const oklchFrom = 'oklch(from '

describe('a tag colour of your own, from the picker’s two strips', () => {
  /** The angle between two hues, the shorter way round. */
  const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

  it('is written as a hex colour the drawer keeps, and reads back onto the strips', () => {
    for (const [hue, strength] of [[250, 0.8], [30, 0.5], [140, 0.3]] as const) {
      const color = ownTagColor(hue, strength)
      expect(isCustomTagColor(color)).toBe(true)
      const back = ownTagHueStrength(color)
      expect(apart(back.hue, hue)).toBeLessThan(4)
      expect(Math.abs(back.strength - strength)).toBeLessThan(0.06)
    }
  })

  it('keeps the hue at the strongest strip, where the hue’s own limit holds the strength back', () => {
    for (const hue of [30, 140, 190, 215, 250, 330]) {
      const back = ownTagHueStrength(ownTagColor(hue, 1))
      expect(apart(back.hue, hue)).toBeLessThan(4)
    }
  })

  it('draws a stronger pick with more chroma, and a strength of nothing as a grey', () => {
    expect(ownTagHueStrength(ownTagColor(250, 0.9)).strength).toBeGreaterThan(ownTagHueStrength(ownTagColor(250, 0.3)).strength)
    const [r, g, b] = ownTagInk(250, 0, 'light')
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1)
  })

  it('reads a colour stronger than the palette’s top as the top of the strip', () => {
    expect(ownTagHueStrength('#ff0000').strength).toBe(1)
  })

  it('keeps the strength to what the hue and lightness can show, never past the strip’s top', () => {
    expect(ownTagHueStrength(ownTagColor(250, 1)).strength).toBeLessThanOrEqual(1)
    expect(ownTagHueStrength(ownTagColor(250, 5)).strength).toBeLessThanOrEqual(1)
  })

  it('inks the strips in the colour picked, at the strongest the theme can show it', () => {
    const [r, g, b] = ownTagInk(200, 0.7, 'light')
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeGreaterThan(20)
    for (const theme of ['light', 'dark'] as const) {
      for (const hue of [30, 140, 250, 330]) {
        const ink = ownTagInk(hue, 1, theme)
        expect(apart(rgbToOklch(...ink).h, hue)).toBeLessThan(4)
      }
    }
  })

  it('inks the strips lighter on the dark theme than on the light one, in the 0 to 255 range', () => {
    const light = ownTagInk(200, 0.7, 'light')
    const dark = ownTagInk(200, 0.7, 'dark')
    expect(dark.reduce((a, v) => a + v, 0)).toBeGreaterThan(light.reduce((a, v) => a + v, 0))
    for (const v of [...light, ...dark]) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(255)
    }
  })
})

