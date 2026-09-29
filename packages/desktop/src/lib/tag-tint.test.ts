import { describe, expect, it } from 'vitest'
import { blendTagTints, tagTintVar } from './tag-tint.js'

describe('tagTintVar', () => {
  it('names the token', () => {
    expect(tagTintVar('teal')).toBe('var(--tag-teal)')
  })
})

describe('blendTagTints', () => {
  it('gives nothing for no tags', () => {
    expect(blendTagTints([])).toBeNull()
  })

  it('passes one tint through', () => {
    expect(blendTagTints(['var(--tag-red)'])).toBe('var(--tag-red)')
  })

  it('mixes two equally, in oklab', () => {
    expect(blendTagTints(['var(--tag-red)', 'var(--tag-cyan)'])).toBe(
      'color-mix(in oklab, var(--tag-red), var(--tag-cyan))',
    )
  })

  it('gives three an equal share', () => {
    expect(blendTagTints(['a', 'b', 'c'])).toBe(
      'color-mix(in oklab, color-mix(in oklab, a, b) 66.67%, c)',
    )
  })

  it('gives four an equal share', () => {
    expect(blendTagTints(['a', 'b', 'c', 'd'])).toBe(
      'color-mix(in oklab, color-mix(in oklab, color-mix(in oklab, a, b) 66.67%, c) 75%, d)',
    )
  })
})
