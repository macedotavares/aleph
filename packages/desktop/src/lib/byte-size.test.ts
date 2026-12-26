import { describe, expect, it } from 'vitest'
import { formatBytes } from './byte-size.js'

describe('formatBytes', () => {
  it('writes bytes, whole kilobytes and tenths of a megabyte', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(48 * 1024)).toBe('48 KB')
    expect(formatBytes(3.2 * 1024 * 1024)).toBe('3.2 MB')
  })
})
