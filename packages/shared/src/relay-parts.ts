// The frames of the line to a relay (docs/formats/shared-node.md, The line to a
// relay). Neither end sends a frame of more than 256 KiB: a longer message
// goes as parts, and the other end puts them back together before it reads
// them. So a `ping` or a `pong` never waits behind more than one, and a line
// of about 85 kbit/s or more brings a frame within the heartbeat's 25 s. Parts
// wrap the message's text, so nothing sealed or signed changes.

import type { RelayPart } from './types/relay.js'

/** The most bytes of UTF-8 one frame holds. */
export const RELAY_FRAME_BYTES = 262_144
/** The frame's bytes that a part's own fields take, with numbers far past any a message needs. */
const FIELDS = '{"type":"part","n":999999,"of":999999,"data":}'.length
/** What a message's text may add to its largest sealed bytes: base64's third, and the envelope around them. */
const ENVELOPE_ROOM = 64 * 1024

/** The most characters a message may hold on a relay whose largest checkpoint is `checkpoint` sealed bytes. */
export const relayMessageBound = (checkpoint: number): number => Math.ceil((checkpoint * 4) / 3) + ENVELOPE_ROOM

const bytesOf = (text: string): number => new TextEncoder().encode(text).length

/** Whether a cut at `at` would leave half of a surrogate pair on each side. */
const splitsPair = (text: string, at: number): boolean => {
  const code = text.charCodeAt(at - 1)
  return code >= 0xd800 && code <= 0xdbff && at < text.length
}

/** Where the part that starts at `from` ends: as far as its text, written in a JSON string, fits a frame. */
function cutAfter(text: string, from: number): number {
  const room = RELAY_FRAME_BYTES - FIELDS
  let end = Math.min(text.length, from + room)
  for (;;) {
    if (splitsPair(text, end)) end -= 1
    const size = bytesOf(JSON.stringify(text.slice(from, end)))
    if (size <= room) return end
    end = from + Math.floor(((end - from) * room) / size)
  }
}

/** The frames a message's `text` goes as: itself when it fits one, else its parts in order. */
export function relayFrames(text: string): string[] {
  // A character takes at most three bytes, so most messages are known to fit without being counted.
  if (text.length * 3 <= RELAY_FRAME_BYTES || bytesOf(text) <= RELAY_FRAME_BYTES) return [text]
  const slices: string[] = []
  for (let from = 0; from < text.length; ) {
    const end = cutAfter(text, from)
    slices.push(text.slice(from, end))
    from = end
  }
  return slices.map((data, n) => JSON.stringify({ type: 'part', n, of: slices.length, data } satisfies RelayPart))
}

/** What a part brought: the whole message, more to come, or a part that fits no message being put together. */
export type PartTaken = { whole: string } | 'more' | 'broken' | 'too-long'

/** The one message whose parts are arriving on a line. */
export class RelayParts {
  private held: string[] = []
  private of = 0
  private length = 0

  /** Takes the next part. A part numbered 0 starts a message, and whatever was held goes. `most` bounds the whole. */
  take({ n, of, data }: RelayPart, most: number): PartTaken {
    if (n === 0) {
      this.clear()
      this.of = of
    }
    if (n !== this.held.length || of !== this.of) {
      this.clear()
      return 'broken'
    }
    this.length += data.length
    if (this.length > most) {
      this.clear()
      return 'too-long'
    }
    this.held.push(data)
    if (this.held.length < of) return 'more'
    const whole = this.held.join('')
    this.clear()
    return { whole }
  }

  /** Throws away what was held of a message cut off midway. */
  clear(): void {
    this.held = []
    this.of = 0
    this.length = 0
  }
}
