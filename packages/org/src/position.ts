// Fractional-index order keys.
//
// The format must match the JS `fractional-indexing` package that the renderer
// uses, or `generateKeyBetween` throws the next time the user inserts a block
// between two siblings. An earlier Rust implementation emitted `b0`..`b9`,
// which that package rejects as malformed.
//
// See docs/plans/a1-org-spec/read-path.md.

/**
 * 0 -> a0, 9 -> a9, 10 -> b00, 15 -> b05, 109 -> b99, 110 -> c000,
 * 1109 -> c999, 1110 -> d0000. Strictly lexicographically sorted.
 */
export function indexToKey(n: number): string {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(`indexToKey: expected a non-negative integer, got ${n}`)
  }
  let remaining = n
  let prefixIdx = 0
  for (;;) {
    const digitCount = prefixIdx + 1
    const slotCount = 10 ** digitCount
    if (remaining < slotCount) {
      const letter = String.fromCharCode(0x61 + prefixIdx)
      return letter + String(remaining).padStart(digitCount, '0')
    }
    remaining -= slotCount
    prefixIdx += 1
    if (prefixIdx > 25) {
      throw new RangeError(`indexToKey: n=${n} overflows prefix range`)
    }
  }
}
