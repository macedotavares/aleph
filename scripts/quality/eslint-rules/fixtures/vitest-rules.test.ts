// Seeded violations of the vitest rules for a test file. Nothing runs it: the
// vitest config leaves the fixtures out.

import { describe, expect, it } from 'vitest'

describe('seeded', () => {
  // seed: @vitest/expect-expect
  it('asserts nothing', () => {})
  // seed: @vitest/no-focused-tests
  it.only('is focused', () => {
    expect(1).toBe(1)
  })
  // seed: @vitest/no-disabled-tests
  it.skip('is disabled', () => {
    expect(1).toBe(1)
  })
  it('never finishes its assertion', () => {
    // seed: @vitest/valid-expect
    expect(1)
  })
  it('branches', () => {
    if (Math.random() > 2) {
      // seed: @vitest/no-conditional-expect
      expect(1).toBe(1)
    }
  })
  it('throws', () => {
    // seed: @vitest/require-to-throw-message
    expect(() => JSON.parse('{')).toThrow()
  })
  // seed: @vitest/no-identical-title
  it('asserts nothing', () => {
    expect(1).toBe(1)
  })
})
