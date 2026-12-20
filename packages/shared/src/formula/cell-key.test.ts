import { describe, expect, it } from 'vitest'
import { cellKeyParts, fnv1a32, formulaCellKey, inlineCellKey, inlineKeyParts } from './cell-key.js'
import { sourceKey } from './sources.js'

describe('formula cell keys (FX4)', () => {
  it('round-trip a node and a definition', () => {
    const key = formulaCellKey('0193a1b2-node', '0193a1b2-def')
    expect(key).toBe('0193a1b2-node 0193a1b2-def')
    expect(cellKeyParts(key)).toEqual({ holder: '0193a1b2-node', def: '0193a1b2-def' })
  })

  it('give null for an id', () => {
    expect(cellKeyParts('0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeNull()
  })

  it('give null for the key of a list read from the graph, and of a column across a list (FX6)', () => {
    const refs = sourceKey({ kind: 'refs', of: '0193a1b2-node', field: '0193a1b2-def' })
    expect(refs).toBe('refs:0193a1b2-node 0193a1b2-def')
    expect(cellKeyParts(refs)).toBeNull()
    expect(cellKeyParts('list:0193a1b2-node 0193a1b2-def')).toBeNull()
    expect(cellKeyParts(`list:${refs} 0193a1b2-other`)).toBeNull()
    expect(cellKeyParts('0193a1b2-node 0193a1b2-def 0193a1b2-other')).toBeNull()
  })

  it('give null for a key with an empty side', () => {
    expect(cellKeyParts(' def')).toBeNull()
    expect(cellKeyParts('node ')).toBeNull()
    expect(cellKeyParts('')).toBeNull()
  })
})

describe('the keys of formulas in a sentence (FX5 2.12)', () => {
  const ROW = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
  const ZWSP = '\u200b'

  it('hash as FNV-1a does, and chain a second pass from the first', () => {
    // The published test vectors of FNV-1a, 32 bits.
    expect(fnv1a32('') >>> 0).toBe(0x811c9dc5)
    expect(fnv1a32('a') >>> 0).toBe(0xe40c292c)
    expect(fnv1a32('foobar') >>> 0).toBe(0xbf9cf968)
    expect(fnv1a32('bar', fnv1a32('foo'))).toBe(fnv1a32('foobar'))
  })

  it('round-trip a row and a body', () => {
    const key = inlineCellKey(ROW, '[[id:a][Left]]*2')
    expect(key).toMatch(new RegExp(`^${ROW}=[0-9a-z]{14}$`))
    expect(inlineKeyParts(key)).toEqual({ block: ROW, hash: key.slice(ROW.length + 1) })
    expect(cellKeyParts(key)).toBeNull()
  })

  it('stay the same through a rename of a linked node and through an escape', () => {
    const key = inlineCellKey(ROW, '[[id:a][Left]]*2')
    expect(inlineCellKey(ROW, '[[id:a][What is left]]*2')).toBe(key)
    expect(inlineCellKey(ROW, `[[id:a][Left]]*${ZWSP}2`)).toBe(key)
    expect(inlineCellKey(ROW, '[[id:a]]*2')).toBe(key)
  })

  it('differ by the body, by the link and by the row', () => {
    const key = inlineCellKey(ROW, '[[id:a][Left]]*2')
    expect(inlineCellKey(ROW, '[[id:a][Left]]*3')).not.toBe(key)
    expect(inlineCellKey(ROW, '[[id:b][Left]]*2')).not.toBe(key)
    expect(inlineCellKey(`${ROW}x`, '[[id:a][Left]]*2')).not.toBe(key)
  })

  it('give null for an id, for a property cell’s key and for a key with no row', () => {
    expect(inlineKeyParts(ROW)).toBeNull()
    expect(inlineKeyParts(formulaCellKey(ROW, ROW))).toBeNull()
    expect(inlineKeyParts('=0000000abcdefg')).toBeNull()
    expect(inlineKeyParts(`${ROW}=short`)).toBeNull()
    expect(inlineKeyParts('')).toBeNull()
  })
})
