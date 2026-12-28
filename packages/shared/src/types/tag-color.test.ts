import { describe, expect, it } from 'vitest'
import { TAG_COLOR_NAMES, iconOfTags, isTagColorName, isTagColorValue, normalTagColor } from './tag-color.js'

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

  it('takes a colour of your own as # and six hex digits, kept lowercase', () => {
    expect(isTagColorValue('#3a7bd5')).toBe(true)
    expect(isTagColorValue('#3A7BD5')).toBe(false)
    expect(isTagColorValue('#3a7bd')).toBe(false)
    expect(normalTagColor(' #3A7BD5 ')).toBe('#3a7bd5')
    expect(normalTagColor('teal')).toBe('teal')
    expect(normalTagColor('salmon')).toBeNull()
  })
})

describe('the icon a node’s tags give it (docs/plans/tag-icons.md)', () => {
  const icons = new Map([
    ['garden', '🌱'],
    ['book', '📚'],
  ])

  it('is the first tag’s by name that has one, whatever order the tags come in', () => {
    expect(iconOfTags(['garden', 'archive', 'book'], icons)).toBe('📚')
    expect(iconOfTags(['book', 'garden'], icons)).toBe('📚')
    expect(iconOfTags(['garden'], icons)).toBe('🌱')
  })

  it('is none when no tag has one', () => {
    expect(iconOfTags(['archive'], icons)).toBeUndefined()
    expect(iconOfTags(['garden'], new Map())).toBeUndefined()
  })
})
