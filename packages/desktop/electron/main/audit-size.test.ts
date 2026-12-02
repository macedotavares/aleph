// The audit's count of what an IPC call carries (E105,
// docs/plans/e105-e106-graph-send-and-file-nodes.md): binary by its bytes.

import { describe, expect, it } from 'vitest'
import { size } from './audit-size.js'

describe('size', () => {
  it('counts JSON text by its length', () => {
    expect(size(undefined)).toBe(0)
    expect(size('abc')).toBe(5)
  })

  it('counts a typed array by its bytes', () => {
    expect(size(new Uint8Array(1000))).toBe(1000 + '0'.length)
    expect(size({ n: 1, chunks: [new Uint8Array(1000), new Float32Array(10)] })).toBe(JSON.stringify({ n: 1, chunks: [0, 0] }).length + 1040)
  })

  it('counts a buffer by its bytes, its toJSON aside', () => {
    expect(size(Buffer.alloc(500))).toBe(501)
  })

  it('counts an ArrayBuffer by its bytes', () => {
    expect(size({ b: new ArrayBuffer(64) })).toBe(JSON.stringify({ b: 0 }).length + 64)
  })

  it('counts a value it cannot write as 0', () => {
    const loop: Record<string, unknown> = {}
    loop['self'] = loop
    expect(size(loop)).toBe(0)
  })

  it('counts the Graph’s open at a million by its bytes, about 11.4 MB', () => {
    // The grown million's reply: 15 node chunks of 262,144 bytes and 38 edge
    // chunks of 196,608, with values like a graph's. As JSON text it read
    // 125,332,219 characters in the ledger.
    const fill = (bytes: number) => {
      const a = new Uint8Array(bytes)
      for (let i = 0; i < bytes; i++) a[i] = (i * 37) & 255
      return a
    }
    const nodes = Array.from({ length: 15 }, () => fill(262_144))
    const edges = Array.from({ length: 38 }, () => fill(196_608))
    const counted = size({ nodes, edges })
    expect(counted).toBeGreaterThanOrEqual(11_403_264)
    expect(counted).toBeLessThanOrEqual(11_403_264 + 2_000)
  })
})
