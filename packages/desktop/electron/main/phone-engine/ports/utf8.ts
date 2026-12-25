// UTF-8 for the phone's engine, which JavaScriptCore runs with no TextEncoder,
// TextDecoder or Buffer: `globals.ts` and `node-buffer.ts` read and write text
// through here. The rules are the WHATWG Encoding standard's, so the text
// that comes out is the one Node's own decoder gives, byte for byte: an
// invalid sequence reads as one U+FFFD, and a lone surrogate writes as one.

const REPLACEMENT = 0xfffd

/** Code units are turned into a string this many at a time, under any engine's limit on a call's arguments. */
const CHUNK = 8192

/** The code point of `text` at `i`, and how many code units it takes: a lone surrogate reads as U+FFFD. */
function textCodePoint(text: string, i: number): [cp: number, units: number] {
  const cp = text.charCodeAt(i)
  if (cp < 0xd800 || cp > 0xdfff) return [cp, 1]
  const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0
  if (cp <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) return [0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00), 2]
  return [REPLACEMENT, 1]
}

/** The UTF-8 bytes of `text`. */
export function encodeUtf8(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 3)
  let n = 0
  for (let i = 0; i < text.length; ) {
    const [cp, units] = textCodePoint(text, i)
    i += units
    if (cp < 0x80) out[n++] = cp
    else if (cp < 0x800) {
      out[n++] = 0xc0 | (cp >> 6)
      out[n++] = 0x80 | (cp & 0x3f)
    } else if (cp < 0x10000) {
      out[n++] = 0xe0 | (cp >> 12)
      out[n++] = 0x80 | ((cp >> 6) & 0x3f)
      out[n++] = 0x80 | (cp & 0x3f)
    } else {
      out[n++] = 0xf0 | (cp >> 18)
      out[n++] = 0x80 | ((cp >> 12) & 0x3f)
      out[n++] = 0x80 | ((cp >> 6) & 0x3f)
      out[n++] = 0x80 | (cp & 0x3f)
    }
  }
  return out.slice(0, n)
}

/** The continuation bytes a lead byte asks for, its value's bits, and the range its first continuation byte must fall in; null for a byte that starts nothing. */
function leadOf(b: number): { need: number; cp: number; lower: number; upper: number } | null {
  if (b >= 0xc2 && b <= 0xdf) return { need: 1, cp: b & 0x1f, lower: 0x80, upper: 0xbf }
  if (b >= 0xe0 && b <= 0xef) return { need: 2, cp: b & 0x0f, lower: b === 0xe0 ? 0xa0 : 0x80, upper: b === 0xed ? 0x9f : 0xbf }
  if (b >= 0xf0 && b <= 0xf4) return { need: 3, cp: b & 0x07, lower: b === 0xf0 ? 0x90 : 0x80, upper: b === 0xf4 ? 0x8f : 0xbf }
  return null
}

/**
 * The code point that starts at `i`, and where the next one starts; a code
 * point of -1 for a sequence that is not UTF-8, which ends before the byte
 * that broke it, so that byte is read again.
 */
function codePointAt(bytes: Uint8Array, i: number): [cp: number, next: number] {
  const b = bytes[i] ?? 0
  if (b < 0x80) return [b, i + 1]
  const lead = leadOf(b)
  if (lead === null) return [-1, i + 1]
  let cp = lead.cp
  let j = i + 1
  for (let k = 0; k < lead.need; k++) {
    const c = bytes[j]
    if (c === undefined || c < (k === 0 ? lead.lower : 0x80) || c > (k === 0 ? lead.upper : 0xbf)) return [-1, j]
    cp = (cp << 6) | (c & 0x3f)
    j++
  }
  return [cp, j]
}

/** The text of UTF-8 `bytes`; with `fatal`, a sequence that is not UTF-8 throws a TypeError, as TextDecoder's does. */
export function decodeUtf8(bytes: Uint8Array, fatal = false): string {
  const parts: string[] = []
  let units: number[] = []
  for (let i = 0; i < bytes.length; ) {
    const [cp, next] = codePointAt(bytes, i)
    i = next
    if (cp === -1 && fatal) throw new TypeError('The encoded data was not valid for encoding utf-8')
    const c = cp === -1 ? REPLACEMENT : cp
    if (c > 0xffff) units.push(0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 0x3ff))
    else units.push(c)
    if (units.length >= CHUNK) {
      parts.push(String.fromCharCode(...units))
      units = []
    }
  }
  parts.push(String.fromCharCode(...units))
  return parts.join('')
}

/** Whether `bytes` are UTF-8 throughout, as Node's `buffer.isUtf8` answers. */
export function isUtf8(bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; ) {
    const [cp, next] = codePointAt(bytes, i)
    if (cp === -1) return false
    i = next
  }
  return true
}
