// The semantic index's vectors (docs/plans/s2-semantic-index.md; EA9,
// docs/plans/ea9-semantic-index-by-change.md): kept in a file beside the
// index as int8 and float16, searched by int8 in memory and ranked again by
// float16, which gives what a float search gives.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { seeded } from '../../../test-support/writer-workspace.js'
import { VectorIndex, encodeVector, nearest, openVectorStore, type VectorStore } from './vector-store.js'
import { present } from '@aleph/shared'

const MODEL = { id: 'test-model', dimensions: 3 }
const unit = (...xs: number[]) => {
  const n = Math.hypot(...xs)
  return Float32Array.from(xs, (x) => x / n)
}
const stored = (blockId: string, hash: string, v: Float32Array) => ({ blockId, hash, vector: encodeVector(v) })
const put = (index: VectorIndex, blockId: string, v: Float32Array) => {
  const { q8, scale } = encodeVector(v)
  index.set(blockId, q8, scale)
}

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-vectors-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('the vector store', () => {
  it('keeps vectors and their hashes across opens', () => {
    const path = join(dir, 'vectors.db')
    const a = openVectorStore(path, MODEL)
    a.put([stored('b1', 'h1', unit(1, 0, 0)), stored('b2', 'h2', unit(0, 1, 0))])
    a.remove(['b2'])
    a.close()

    const b = openVectorStore(path, MODEL)
    expect([...b.hashes()]).toEqual([['b1', 'h1']])
    const index = new VectorIndex(3)
    b.loadInto(index)
    expect(nearest(index, b, unit(1, 0, 0), 5)).toEqual([{ blockId: 'b1', score: expect.closeTo(1, 3) }])
    b.close()
  })

  it('starts over for another model', () => {
    const path = join(dir, 'vectors.db')
    const a = openVectorStore(path, MODEL)
    a.put([stored('b1', 'h1', unit(1, 0, 0))])
    a.close()
    const b = openVectorStore(path, { id: 'other-model', dimensions: 3 })
    expect(b.hashes().size).toBe(0)
    b.close()
  })

  it('starts over from the 32-bit format', () => {
    const path = join(dir, 'vectors.db')
    const old = new Database(path)
    old.exec(`
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE vectors (block_id TEXT PRIMARY KEY, text_hash TEXT NOT NULL, vector BLOB NOT NULL);
      INSERT INTO meta VALUES ('format', '1'), ('model', 'test-model'), ('dimensions', '3');
      INSERT INTO vectors VALUES ('b1', 'h1', x'00');
    `)
    old.close()
    const store = openVectorStore(path, MODEL)
    expect(store.hashes().size).toBe(0)
    store.put([stored('b1', 'h1', unit(1, 0, 0))])
    expect([...store.hashes()]).toEqual([['b1', 'h1']])
    store.close()
  })
})

// What a worker owes as it starts again (MD16, docs/test-audit.md): the changes it has not taken, a whole pass
// under way, the version of the documents, and whether the last session ended as it should.
describe('what the store records for the next worker', () => {
  const path = () => join(dir, 'vectors.db')
  const changes = (blocks: string[], renamed: string[] = [], moved: string[] = [], lists: string[] = []) => ({ blocks, renamed, moved, lists })

  it('keeps the changes sent, each id once per kind, across opens, and takes them up to the last one read', () => {
    const a = openVectorStore(path(), MODEL)
    expect(a.pending()).toEqual({ upTo: 0, changes: changes([]) })
    a.addPending(changes(['b1', 'b2'], ['b1'], ['m1'], ['l1']))
    a.addPending(changes(['b2', 'b3']))
    a.close()

    const b = openVectorStore(path(), MODEL)
    const first = b.pending()
    expect(first.changes.blocks.sort()).toEqual(['b1', 'b2', 'b3'])
    expect(first.changes).toMatchObject({ renamed: ['b1'], moved: ['m1'], lists: ['l1'] })
    // A change sent after a pass read the first lands past it, and stays when the pass is done.
    b.addPending(changes(['b4']))
    b.donePending(first.upTo)
    const left = b.pending()
    expect(left.changes).toEqual(changes(['b4']))
    expect(left.upTo).toBeGreaterThan(first.upTo)
    b.donePending(left.upTo)
    expect(b.pending()).toEqual({ upTo: 0, changes: changes([]) })
    b.close()
  })

  it('puts an id written again past a pass that read the first', () => {
    const store = openVectorStore(path(), MODEL)
    store.addPending(changes(['b1']))
    const read = store.pending()
    store.addPending(changes(['b1']))
    store.donePending(read.upTo)
    expect(store.pending().changes).toEqual(changes(['b1']))
    store.close()
  })

  it('keeps a whole pass under way, and forgets it when it is cleared', () => {
    const a = openVectorStore(path(), MODEL)
    expect(a.whole()).toBeNull()
    a.setWhole({ kind: 'build', from: 120 })
    a.close()
    const b = openVectorStore(path(), MODEL)
    expect(b.whole()).toEqual({ kind: 'build', from: 120 })
    b.setWhole({ kind: 'check', from: 7 })
    expect(b.whole()).toEqual({ kind: 'check', from: 7 })
    b.setWhole(null)
    expect(b.whole()).toBeNull()
    b.close()
  })

  it('keeps the version of the documents the vectors were made under', () => {
    const a = openVectorStore(path(), MODEL)
    expect(a.documents()).toBeNull()
    a.setDocuments(4)
    a.close()
    const b = openVectorStore(path(), MODEL)
    expect(b.documents()).toBe(4)
    b.setDocuments(5)
    expect(b.documents()).toBe(5)
    b.close()
  })

  it('says the last session crashed unless it was stopped', () => {
    const a = openVectorStore(path(), MODEL)
    expect(a.crashed()).toBe(false)
    a.begin()
    expect(a.crashed()).toBe(true)
    a.close()
    // A worker that died: the next open finds the session open.
    const b = openVectorStore(path(), MODEL)
    expect(b.crashed()).toBe(true)
    b.begin()
    b.stop()
    expect(b.crashed()).toBe(false)
    b.close()
    expect(openVectorStore(path(), MODEL).crashed()).toBe(false)
  })

  it('forgets the pass, the documents and the session for another model, and keeps the changes owed', () => {
    const a = openVectorStore(path(), MODEL)
    a.addPending(changes(['b1']))
    a.setWhole({ kind: 'build', from: 1 })
    a.setDocuments(3)
    a.begin()
    a.close()
    const b = openVectorStore(path(), { id: 'other-model', dimensions: 3 })
    // The changes name blocks, whatever model reads them next.
    expect(b.pending().changes).toEqual(changes(['b1']))
    expect(b.whole()).toBeNull()
    expect(b.documents()).toBeNull()
    expect(b.crashed()).toBe(false)
    b.close()
  })
})

describe('the vector index', () => {
  it('returns the closest blocks first, at most the count', () => {
    const index = new VectorIndex(3, 2)
    put(index, 'x', unit(1, 0, 0))
    put(index, 'y', unit(0, 1, 0))
    put(index, 'xy', unit(1, 1, 0))
    put(index, 'z', unit(0, 0, 1))
    expect(index.candidates(unit(1, 0.1, 0), 2).map((h) => h.blockId)).toEqual(['x', 'xy'])
    expect(index.candidates(unit(1, 0.1, 0), 2, new Set(['y', 'z'])).map((h) => h.blockId)).toEqual(['y', 'z'])
    expect(index.size).toBe(4)
  })

  it('stays right after a delete moves the last vector into the gap', () => {
    const index = new VectorIndex(3)
    put(index, 'x', unit(1, 0, 0))
    put(index, 'y', unit(0, 1, 0))
    put(index, 'z', unit(0, 0, 1))
    index.delete('x')
    expect(index.size).toBe(2)
    expect(present(index.candidates(unit(0, 0, 1), 1)[0]).blockId).toBe('z')
    expect(index.candidates(unit(1, 0, 0), 3).map((h) => h.blockId)).not.toContain('x')
    put(index, 'z', unit(0, 1, 0))
    expect(index.candidates(unit(0, 1, 0), 2).every((h) => h.score > 0.99)).toBe(true)
    expect(present(index.get('z'))[1]).toBeCloseTo(1, 2)
  })

  it('keeps its rows as it grows', () => {
    const random = seeded(7)
    const vectors = Array.from({ length: 3000 }, () => {
      const v = Float32Array.from({ length: 20 }, () => random() - 0.5)
      return unit(...v)
    })
    const index = new VectorIndex(20, 4)
    vectors.forEach((v, i) => {
      put(index, `b${i}`, v)
    })
    for (const i of [0, 3, 1500, 2999]) {
      expect(present(index.candidates(present(vectors[i]), 1)[0]).blockId).toBe(`b${i}`)
      const back = present(index.get(`b${i}`))
      for (let k = 0; k < 20; k++) expect(back[k]).toBeCloseTo(present(present(vectors[i])[k]), 2)
    }
  })
})

describe('a search', () => {
  it('ranks as a float search does', () => {
    const D = 384
    const random = seeded(11)
    const vector = () => {
      const v = Float32Array.from({ length: D }, () => random() - 0.5)
      const n = Math.hypot(...v)
      return v.map((x) => x / n)
    }
    const vectors = Array.from({ length: 3000 }, vector)
    const store: VectorStore = openVectorStore(join(dir, 'vectors.db'), { id: 'test-model', dimensions: D })
    try {
      store.put(vectors.map((v, i) => stored(`b${i}`, `h${i}`, v)))
      const index = new VectorIndex(D)
      store.loadInto(index)
      for (let q = 0; q < 30; q++) {
        const query = vector()
        const exact = vectors
          .map((v, i) => ({ id: `b${i}`, score: v.reduce((s, x, k) => s + x * present(query[k]), 0) }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 10)
        // Each rank holds a block whose float score is that rank's: two
        // blocks within float16's rounding of each other may swap.
        const scoreOf = (id: string) => present(vectors[Number(id.slice(1))]).reduce((s, x, k) => s + x * present(query[k]), 0)
        const found = nearest(index, store, query, 10)
        expect(found).toHaveLength(10)
        found.forEach((h, i) => {
          expect(scoreOf(h.blockId)).toBeCloseTo(present(exact[i]).score, 4)
          expect(h.score).toBeCloseTo(present(exact[i]).score, 3)
        })
      }
    } finally {
      store.close()
    }
  })
})
