// A message longer than a frame goes as parts and comes back whole
// (`relay-parts.ts`), and a part that fits no message is refused.

import { describe, expect, it } from 'vitest'
import { relayClientMessageProblems, relayServerMessageProblems } from './relay-format.js'
import { RELAY_FRAME_BYTES, RelayParts, relayFrames, relayMessageBound } from './relay-parts.js'
import type { RelayPart } from './types/relay.js'

const sizeOf = (text: string): number => new TextEncoder().encode(text).length
const partsOf = (text: string): RelayPart[] => relayFrames(text).map((frame) => JSON.parse(frame) as RelayPart)

/** Every part taken in order, and what the last one gave. */
function taken(parts: RelayPart[], into = new RelayParts()) {
  let last: ReturnType<RelayParts['take']> = 'more'
  for (const part of parts) last = into.take(part, 1e9)
  return last
}

describe('the frames of a message', () => {
  it('leaves a message that fits one frame as it is', () => {
    const text = 'a'.repeat(RELAY_FRAME_BYTES)
    expect(relayFrames(text)).toEqual([text])
  })

  it.each([
    ['base64', 'A'.repeat(3 * RELAY_FRAME_BYTES)],
    // Characters that grow when they are written inside a JSON string, or take several bytes.
    ['quotes and backslashes', '"\\'.repeat(RELAY_FRAME_BYTES)],
    ['letters of two and four bytes', 'çé🌍'.repeat(RELAY_FRAME_BYTES / 4)],
  ])('cuts a longer message of %s into parts of at most a frame, which make it again', (_name, text) => {
    const frames = relayFrames(text)
    expect(frames.length).toBeGreaterThan(1)
    expect(Math.max(...frames.map(sizeOf))).toBeLessThanOrEqual(RELAY_FRAME_BYTES)
    const parts = partsOf(text)
    for (const part of parts) {
      expect(relayClientMessageProblems(part)).toEqual([])
      expect(relayServerMessageProblems(part)).toEqual([])
    }
    expect(taken(parts)).toEqual({ whole: text })
  })

  it('refuses a part out of turn and a message past its bound, and starts over at a part 0', () => {
    const [first, second, third] = partsOf('A'.repeat(2.5 * RELAY_FRAME_BYTES)) as [RelayPart, RelayPart, RelayPart]
    const parts = new RelayParts()
    expect(parts.take(second, 1e9)).toBe('broken')
    expect(parts.take(first, 1e9)).toBe('more')
    expect(parts.take(third, 1e9)).toBe('broken')
    expect(parts.take(second, 1e9)).toBe('broken')
    expect(parts.take(first, 100)).toBe('too-long')
    // Cut off midway and thrown away: the same message from its start is whole.
    parts.take(first, 1e9)
    parts.clear()
    expect(taken([first, second, third], parts)).toEqual({ whole: 'A'.repeat(2.5 * RELAY_FRAME_BYTES) })
  })

  it('bounds a message by the largest checkpoint a relay takes', () => {
    expect(relayMessageBound(3 * 1024)).toBe(4 * 1024 + 64 * 1024)
  })
})
