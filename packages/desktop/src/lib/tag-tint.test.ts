import { describe, expect, it } from 'vitest'
import { blendTagTints, haloGradient, tagTintVar } from './tag-tint.js'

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
    const stops = haloGradient(['a', 'b', 'c', 'd', 'e'])!.split(oklchFrom).slice(1)
    expect(stops.map((s) => s.match(/^(\w)/)![1])).toEqual(['a', 'b', 'c', 'd', 'e', 'a'])
  })
})

const oklchFrom = 'oklch(from '
