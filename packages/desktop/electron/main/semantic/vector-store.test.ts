// The semantic index's vectors (docs/plans/s2-semantic-index.md): kept in a
// file beside the index, searched from one array in memory.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VectorIndex, openVectorStore } from './vector-store.js'

const MODEL = { id: 'test-model', dimensions: 3 }
const unit = (...xs: number[]) => {
  const n = Math.hypot(...xs)
  return Float32Array.from(xs, (x) => x / n)
}

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'aleph-vectors-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('the vector store', () => {
  it('keeps vectors and their hashes across opens', () => {
    const path = join(dir, 'vectors.db')
    const a = openVectorStore(path, MODEL)
    a.put([{ blockId: 'b1', hash: 'h1', vector: unit(1, 0, 0) }, { blockId: 'b2', hash: 'h2', vector: unit(0, 1, 0) }])
    a.remove(['b2'])
    a.close()

    const b = openVectorStore(path, MODEL)
    expect([...b.hashes()]).toEqual([['b1', 'h1']])
    const index = new VectorIndex(3)
    b.loadInto(index)
    expect(index.search(unit(1, 0, 0), 5)).toEqual([{ blockId: 'b1', score: expect.closeTo(1, 5) }])
    b.close()
  })

  it('starts over for another model', () => {
    const path = join(dir, 'vectors.db')
    const a = openVectorStore(path, MODEL)
    a.put([{ blockId: 'b1', hash: 'h1', vector: unit(1, 0, 0) }])
    a.close()
    const b = openVectorStore(path, { id: 'other-model', dimensions: 3 })
    expect(b.hashes().size).toBe(0)
    b.close()
  })
})

describe('the vector index', () => {
  it('returns the closest blocks first, at most the limit', () => {
    const index = new VectorIndex(3, 2)
    index.set('x', unit(1, 0, 0))
    index.set('y', unit(0, 1, 0))
    index.set('xy', unit(1, 1, 0))
    index.set('z', unit(0, 0, 1))
    expect(index.search(unit(1, 0.1, 0), 2).map((h) => h.blockId)).toEqual(['x', 'xy'])
    expect(index.size).toBe(4)
  })

  it('stays right after a delete moves the last vector into the gap', () => {
    const index = new VectorIndex(3)
    index.set('x', unit(1, 0, 0))
    index.set('y', unit(0, 1, 0))
    index.set('z', unit(0, 0, 1))
    index.delete('x')
    expect(index.size).toBe(2)
    expect(index.search(unit(0, 0, 1), 1)[0]!.blockId).toBe('z')
    expect(index.search(unit(1, 0, 0), 3).map((h) => h.blockId)).not.toContain('x')
    index.set('z', unit(0, 1, 0))
    expect(index.search(unit(0, 1, 0), 2).every((h) => h.score > 0.99)).toBe(true)
  })
})
