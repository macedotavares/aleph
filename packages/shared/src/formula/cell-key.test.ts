import { describe, expect, it } from 'vitest'
import { cellKeyParts, formulaCellKey } from './cell-key.js'

describe('formula cell keys (FX4)', () => {
  it('round-trip a node and a definition', () => {
    const key = formulaCellKey('0193a1b2-node', '0193a1b2-def')
    expect(key).toBe('0193a1b2-node 0193a1b2-def')
    expect(cellKeyParts(key)).toEqual({ holder: '0193a1b2-node', def: '0193a1b2-def' })
  })

  it('give null for an id', () => {
    expect(cellKeyParts('0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeNull()
  })

  it('give null for a key with an empty side', () => {
    expect(cellKeyParts(' def')).toBeNull()
    expect(cellKeyParts('node ')).toBeNull()
    expect(cellKeyParts('')).toBeNull()
  })
})
