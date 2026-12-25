// `node:buffer` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// `Buffer` the engine's files use, which `globals.ts` also installs as the
// global Node gives, and `isUtf8`. A Buffer here is a Uint8Array with the
// methods the engine calls of Node's: made from text in UTF-8, hex, base64
// or Latin-1, joined, compared, read and written as little- or big-endian
// integers, and read back as text. Its subarray and slice are views on the
// same bytes, as Node's are.

import { decodeUtf8, encodeUtf8, isUtf8 as utf8Throughout } from './utf8.js'

type Encoding = 'utf8' | 'utf-8' | 'hex' | 'base64' | 'base64url' | 'ascii' | 'latin1' | 'binary'

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const BASE64_VALUE = new Map(Array.from({ length: BASE64.length }, (_, i) => [BASE64.charAt(i), i]))

function encodingOf(name: string | undefined): Encoding {
  const lower = (name ?? 'utf8').toLowerCase()
  if (['utf8', 'utf-8', 'hex', 'base64', 'base64url', 'ascii', 'latin1', 'binary'].includes(lower)) return lower as Encoding
  throw new TypeError(`Unknown encoding: ${name ?? ''}`)
}

function hexBytes(text: string): Uint8Array {
  const out = new Uint8Array(Math.floor(text.length / 2))
  for (let i = 0; i < out.length; i++) {
    const byte = Number.parseInt(text.slice(i * 2, i * 2 + 2), 16)
    // Node stops at the first pair that is not hex.
    if (Number.isNaN(byte)) return out.slice(0, i)
    out[i] = byte
  }
  return out
}

function base64Bytes(text: string): Uint8Array {
  const clean = text
    .replace(/[^A-Za-z0-9+/\-_]/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let n = 0
  let acc = 0
  let bits = 0
  for (const c of clean) {
    acc = (acc << 6) | (BASE64_VALUE.get(c) ?? 0)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[n++] = (acc >> bits) & 0xff
    }
  }
  return out.slice(0, n)
}

function base64Text(bytes: Uint8Array, url: boolean): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    const triple = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    out += (BASE64[(triple >> 18) & 63] ?? '') + (BASE64[(triple >> 12) & 63] ?? '')
    out += b === undefined ? '=' : (BASE64[(triple >> 6) & 63] ?? '')
    out += c === undefined ? '=' : (BASE64[triple & 63] ?? '')
  }
  return url ? out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : out
}

function latin1Bytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff
  return out
}

function textBytes(text: string, encoding: Encoding): Uint8Array {
  switch (encoding) {
    case 'hex':
      return hexBytes(text)
    case 'base64':
    case 'base64url':
      return base64Bytes(text)
    case 'ascii':
    case 'latin1':
    case 'binary':
      return latin1Bytes(text)
    default:
      return encodeUtf8(text)
  }
}

function bytesText(bytes: Uint8Array, encoding: Encoding): string {
  switch (encoding) {
    case 'hex':
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    case 'base64':
      return base64Text(bytes, false)
    case 'base64url':
      return base64Text(bytes, true)
    case 'ascii':
      return Array.from(bytes, (b) => String.fromCharCode(b & 0x7f)).join('')
    case 'latin1':
    case 'binary':
      return Array.from(bytes, (b) => String.fromCharCode(b)).join('')
    default:
      return decodeUtf8(bytes)
  }
}

class PhoneBuffer extends Uint8Array {
  override toString(encoding?: string, start = 0, end: number = this.length): string {
    return bytesText(this.subarray(start, end), encodingOf(encoding))
  }

  /** A Buffer on the same bytes. */
  override subarray(start?: number, end?: number): PhoneBuffer {
    return viewOf(super.subarray(start, end))
  }

  /** A view on the same bytes, as Node's `slice` is (a Uint8Array's is a copy). */
  override slice(start?: number, end?: number): PhoneBuffer {
    return this.subarray(start, end)
  }

  equals(other: Uint8Array): boolean {
    if (other.length !== this.length) return false
    for (let i = 0; i < this.length; i++) if (other[i] !== this[i]) return false
    return true
  }

  readUInt32LE(offset = 0): number {
    return dataView(this).getUint32(offset, true)
  }

  writeUInt32LE(value: number, offset = 0): number {
    dataView(this).setUint32(offset, value, true)
    return offset + 4
  }

  readBigUInt64LE(offset = 0): bigint {
    return dataView(this).getBigUint64(offset, true)
  }

  readBigUInt64BE(offset = 0): bigint {
    return dataView(this).getBigUint64(offset, false)
  }

  writeBigUInt64LE(value: bigint, offset = 0): number {
    dataView(this).setBigUint64(offset, value, true)
    return offset + 8
  }
}

/** The bytes' memory, to read and write integers in it. */
function dataView(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

/** A Buffer over `bytes`' own memory. */
function viewOf(bytes: Uint8Array): PhoneBuffer {
  // The engine shares no memory between threads, so its bytes are never in a SharedArrayBuffer.
  return new PhoneBuffer(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength)
}

function from(value: string | ArrayBuffer | ArrayLike<number>, encodingOrOffset?: string | number, length?: number): PhoneBuffer {
  if (typeof value === 'string') return viewOf(textBytes(value, encodingOf(typeof encodingOrOffset === 'string' ? encodingOrOffset : undefined)))
  if (value instanceof ArrayBuffer) {
    const offset = typeof encodingOrOffset === 'number' ? encodingOrOffset : 0
    return new PhoneBuffer(value, offset, length ?? value.byteLength - offset)
  }
  return viewOf(Uint8Array.from(value))
}

function alloc(size: number, fill = 0): PhoneBuffer {
  const out = new PhoneBuffer(size)
  if (fill !== 0) out.fill(fill)
  return out
}

function concat(list: readonly Uint8Array[], total?: number): PhoneBuffer {
  const out = new PhoneBuffer(total ?? list.reduce((sum, b) => sum + b.length, 0))
  let at = 0
  for (const b of list) {
    if (at >= out.length) break
    out.set(b.subarray(0, out.length - at), at)
    at += b.length
  }
  return out
}

function isBuffer(value: unknown): value is PhoneBuffer {
  return value instanceof PhoneBuffer
}

function byteLength(value: string | ArrayBufferView | ArrayBuffer, encoding?: string): number {
  if (typeof value === 'string') return textBytes(value, encodingOf(encoding)).length
  return value.byteLength
}

/** Node's `Buffer` as the engine's files use it: the class, for `instanceof`, with Node's ways to make one in place of a Uint8Array's. */
interface BufferClass {
  new (size: number): PhoneBuffer
  readonly prototype: PhoneBuffer
  from: typeof from
  alloc: typeof alloc
  allocUnsafe: typeof alloc
  concat: typeof concat
  isBuffer: typeof isBuffer
  byteLength: typeof byteLength
}

/** Node's `Buffer`, as far as the engine's files use it. */
export const Buffer: BufferClass = Object.assign(PhoneBuffer, { from, alloc, allocUnsafe: alloc, concat, isBuffer, byteLength })

/** Whether `input` is UTF-8 throughout. */
export function isUtf8(input: ArrayBuffer | ArrayBufferView): boolean {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  return utf8Throughout(bytes)
}
