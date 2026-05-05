import { describe, expect, it } from 'vitest'
import { generateKeyBetween } from './index.js'

describe('shared exports', () => {
  it('re-exports generateKeyBetween that produces sortable keys between two anchors', () => {
    const a = generateKeyBetween(null, null)
    const b = generateKeyBetween(a, null)
    const between = generateKeyBetween(a, b)
    expect(a < between).toBe(true)
    expect(between < b).toBe(true)
  })
})
