import { describe, expect, it } from 'vitest'
import { newBlockId, timeOfId, yearBlockId, yearOfId } from './block-id.js'

describe('block ids (EA12c)', () => {
  it('makes a UUIDv7 holding the time it is given', () => {
    const at = Date.UTC(2026, 10, 4, 10, 14, 33, 517)
    const id = newBlockId(at)
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u)
    expect(timeOfId(id)).toBe(at)
  })

  it('makes a different id each time, in the same millisecond too', () => {
    const at = Date.now()
    const ids = new Set(Array.from({ length: 1000 }, () => newBlockId(at)))
    expect(ids.size).toBe(1000)
  })

  it('reads no time from an id that holds none', () => {
    expect(timeOfId('cebac7f7-3d2e-4f5f-b1e0-21abc912ef1d')).toBeNull()
    expect(timeOfId('00000000-0000-0000-0000-000000000003')).toBeNull()
    expect(timeOfId(yearBlockId(2026))).toBeNull()
    expect(timeOfId('not an id')).toBeNull()
  })

  it('names a year by its date, and reads it back', () => {
    expect(yearBlockId(2026)).toBe('00000000-0000-0000-0003-000000002026')
    expect(yearOfId(yearBlockId(2026))).toBe(2026)
    expect(yearOfId(yearBlockId(1999))).toBe(1999)
    expect(yearOfId('00000000-0000-0000-0000-000000000003')).toBeNull()
  })
})
