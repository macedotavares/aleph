import { describe, expect, it } from 'vitest'
import { LEGACY_TAG_COLOR_NAMES, TAG_COLOR_NAMES, isTagColorName, normalizeTagColorName } from './tag-color.js'

describe('tag colours', () => {
  it('is the neutral, then Carbon 01–11, in palette order', () => {
    expect(TAG_COLOR_NAMES).toEqual([
      'neutral',
      'purple',
      'cyan',
      'teal',
      'magenta',
      'red',
      'maroon',
      'green',
      'blue',
      'pink',
      'yellow',
      'aqua',
    ])
  })

  it('validates a drawer value', () => {
    expect(isTagColorName('teal')).toBe(true)
    expect(isTagColorName('Teal')).toBe(false)
    expect(isTagColorName('')).toBe(false)
    expect(isTagColorName(null)).toBe(false)
  })

  it('maps each retired name onto a current one', () => {
    const retired = Object.keys(LEGACY_TAG_COLOR_NAMES)
    expect(retired.sort()).toEqual(['amber', 'indigo', 'lime', 'navy', 'orange', 'rose', 'violet'])
    for (const target of Object.values(LEGACY_TAG_COLOR_NAMES)) {
      expect(isTagColorName(target)).toBe(true)
      expect(retired).not.toContain(target)
    }
    // Navy's place went to the neutral (2026-10-11), and indigo, read as
    // navy, follows it.
    expect(normalizeTagColorName('navy')).toBe('neutral')
    expect(normalizeTagColorName('indigo')).toBe('neutral')
    // The first palette's six stay distinct, as before.
    const first = ['orange', 'amber', 'lime', 'indigo', 'violet', 'rose'].map(n => LEGACY_TAG_COLOR_NAMES[n])
    expect(new Set(first).size).toBe(6)
  })

  it('normalizes a drawer value', () => {
    expect(normalizeTagColorName('teal')).toBe('teal')
    expect(normalizeTagColorName('rose')).toBe('pink')
    expect(normalizeTagColorName('Rose')).toBe(null)
    expect(normalizeTagColorName('salmon')).toBe(null)
    expect(normalizeTagColorName(null)).toBe(null)
  })
})
