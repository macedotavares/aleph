// Bytes as the formats write them, with what every browser has.

/** Bytes over a buffer of their own, which the browser's cryptography asks for. */
export type Bytes = Uint8Array<ArrayBuffer>

/** The bytes of a text that a shape check has found to be hex. */
export const fromHex = (hex: string): Bytes => Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16))

export const toHex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')

/** The bytes of a base64 text, or null for text that is none. */
export function fromBase64(text: string): Bytes | null {
  try {
    return Uint8Array.from(atob(text), (character) => character.charCodeAt(0))
  } catch {
    // why: the text comes from an instance, and one that is no base64 is a refusal like any other.
    return null
  }
}

/** `stream`'s bytes as one piece, or null once they pass `most`. */
async function gathered(stream: ReadableStream<Uint8Array>, most: number): Promise<Bytes | null> {
  const pieces: Uint8Array[] = []
  let length = 0
  const reader = stream.getReader()
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    length += next.value.length
    if (length > most) {
      await reader.cancel()
      return null
    }
    pieces.push(next.value)
  }
  const whole = new Uint8Array(length)
  let at = 0
  for (const piece of pieces) {
    whole.set(piece, at)
    at += piece.length
  }
  return whole
}

/** What gzip's `packed` holds, or null where it holds more than `most` bytes. Rejects for bytes that are no gzip. */
export const unpacked = (packed: Bytes, most: number): Promise<Bytes | null> =>
  gathered(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')), most)
