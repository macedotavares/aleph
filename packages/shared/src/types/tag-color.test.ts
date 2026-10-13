import { describe, expect, it } from 'vitest'
import { TAG_COLOR_NAMES, isTagColorName } from './tag-color.js'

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
})
