import { describe, expect, it } from 'vitest'
import { TAG_COLOR_HUES, TAG_COLOR_NAMES, isTagColorName } from './tag-color.js'

describe('tag colours', () => {
  it('has twelve names, thirty degrees apart, in palette order', () => {
    expect(TAG_COLOR_NAMES).toHaveLength(12)
    const hues = TAG_COLOR_NAMES.map(n => TAG_COLOR_HUES[n])
    expect(hues[0]).toBe(20)
    for (let i = 1; i < hues.length; i++) expect(hues[i]! - hues[i - 1]!).toBe(30)
  })

  it('keeps every hue off the accent (h 272 light, 278 dark)', () => {
    for (const name of TAG_COLOR_NAMES) {
      expect(Math.abs(TAG_COLOR_HUES[name] - 272)).toBeGreaterThanOrEqual(12)
      expect(Math.abs(TAG_COLOR_HUES[name] - 278)).toBeGreaterThanOrEqual(12)
    }
  })

  it('validates a drawer value', () => {
    expect(isTagColorName('teal')).toBe(true)
    expect(isTagColorName('Teal')).toBe(false)
    expect(isTagColorName('')).toBe(false)
    expect(isTagColorName(null)).toBe(false)
  })
})
