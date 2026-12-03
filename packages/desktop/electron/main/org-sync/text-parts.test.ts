// A file's text held as its parts (E107, #1304): its chunks are bounded,
// cut no character in two, and encode to the bytes the joined text holds.

import { describe, expect, it } from 'vitest'
import { TextParts, idsIn } from './text-parts.js'

describe('a text held as its parts', () => {
  it('chunks of at most the bound, no surrogate pair cut, that encode to the joined bytes', () => {
    const parts = new TextParts(['ab🗓️cd', '', 'éç👩🏽‍💻x'.repeat(5), 'z'])
    const joined = String(parts)
    expect(parts.length).toBe(joined.length)
    for (const max of [2, 3, 4, 7]) {
      const chunks = [...parts.chunks(max)]
      expect(chunks.join(''), String(max)).toBe(joined)
      for (const chunk of chunks) {
        expect(chunk.length).toBeLessThanOrEqual(max)
        expect(chunk.length).toBeGreaterThan(0)
        expect(/\p{Cs}/u.test(chunk), `a lone surrogate in ${JSON.stringify(chunk)}`).toBe(false)
      }
      expect(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk, 'utf8'))).equals(Buffer.from(joined, 'utf8'))).toBe(true)
    }
  })

  it("reads its headings' ids part by part, as from the joined text", () => {
    const parts = new TextParts([':PROPERTIES:\n:ID: a1\n:END:\n* Page\n', ':PROPERTIES:\n:ID: b2\n:END:\n', '** [[id:c3][a link]]\n'])
    expect([...idsIn(parts)].sort()).toEqual(['a1', 'b2'])
    expect([...idsIn(String(parts))].sort()).toEqual(['a1', 'b2'])
  })
})
