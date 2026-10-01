import { describe, expect, it } from 'vitest'
import { LEGACY_TAG_COLOR_NAMES, TAG_COLOR_NAMES, isTagColorName, normalizeTagColorName } from './tag-color.js'

describe('tag colours', () => {
  it('is Carbon 01–12, in palette order', () => {
    expect(TAG_COLOR_NAMES).toEqual([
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
      'navy',
    ])
  })

  it('validates a drawer value', () => {
    expect(isTagColorName('teal')).toBe(true)
    expect(isTagColorName('Teal')).toBe(false)
    expect(isTagColorName('')).toBe(false)
    expect(isTagColorName(null)).toBe(false)
  })

  it('maps each retired name onto a distinct current one', () => {
    const retired = Object.keys(LEGACY_TAG_COLOR_NAMES)
    expect(retired.sort()).toEqual(['amber', 'indigo', 'lime', 'orange', 'rose', 'violet'])
    const targets = Object.values(LEGACY_TAG_COLOR_NAMES)
    // A bijection onto the names the old palette didn't have: twelve old
    // tags come through as twelve distinct colours.
    expect(new Set(targets).size).toBe(targets.length)
    for (const target of targets) {
      expect(isTagColorName(target)).toBe(true)
      expect(retired).not.toContain(target)
    }
  })

  it('normalizes a drawer value', () => {
    expect(normalizeTagColorName('teal')).toBe('teal')
    expect(normalizeTagColorName('rose')).toBe('pink')
    expect(normalizeTagColorName('Rose')).toBe(null)
    expect(normalizeTagColorName('salmon')).toBe(null)
    expect(normalizeTagColorName(null)).toBe(null)
  })
})
