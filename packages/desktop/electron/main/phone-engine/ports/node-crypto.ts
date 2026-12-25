// `node:crypto` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// engine's files hash records and ids with SHA-1 and SHA-256, make ids with
// `randomUUID`, and hash a file's blob through `webcrypto.subtle`. The two
// hashes are written here in TypeScript, held to Node's by `ports.test.ts`;
// random bytes come from the host, through the global `crypto` that
// `globals.ts` installs.

import { Buffer } from './node-buffer.js'

type Algorithm = 'sha1' | 'sha256'

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74,
  0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
  0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e,
  0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

const rotl = (x: number, n: number): number => (x << n) | (x >>> (32 - n))
const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n))
const word = (a: Uint32Array, i: number): number => a[i] ?? 0

/** SHA-1's round function and constant for round `t`, summed. */
function sha1F(t: number, b: number, c: number, d: number): number {
  if (t < 20) return ((b & c) | (~b & d)) + 0x5a827999
  if (t < 40) return (b ^ c ^ d) + 0x6ed9eba1
  if (t < 60) return ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc
  return (b ^ c ^ d) + 0xca62c1d6
}

/** SHA-1's compression of one 64-byte block at `at` into `h`. */
function sha1Block(h: Uint32Array, w: Uint32Array, block: DataView, at: number): void {
  for (let t = 0; t < 16; t++) w[t] = block.getUint32(at + t * 4)
  for (let t = 16; t < 80; t++) w[t] = rotl(word(w, t - 3) ^ word(w, t - 8) ^ word(w, t - 14) ^ word(w, t - 16), 1)
  let a = word(h, 0)
  let b = word(h, 1)
  let c = word(h, 2)
  let d = word(h, 3)
  let e = word(h, 4)
  for (let t = 0; t < 80; t++) {
    const next = (rotl(a, 5) + sha1F(t, b, c, d) + e + word(w, t)) | 0
    e = d
    d = c
    c = rotl(b, 30)
    b = a
    a = next
  }
  h[0] = word(h, 0) + a
  h[1] = word(h, 1) + b
  h[2] = word(h, 2) + c
  h[3] = word(h, 3) + d
  h[4] = word(h, 4) + e
}

/** SHA-256's message schedule of one 64-byte block at `at`. */
function sha256Schedule(w: Uint32Array, block: DataView, at: number): void {
  for (let t = 0; t < 16; t++) w[t] = block.getUint32(at + t * 4)
  for (let t = 16; t < 64; t++) {
    const w15 = word(w, t - 15)
    const w2 = word(w, t - 2)
    const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3)
    const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10)
    w[t] = word(w, t - 16) + s0 + word(w, t - 7) + s1
  }
}

/** SHA-256's compression of one 64-byte block at `at` into `h`. */
function sha256Block(h: Uint32Array, w: Uint32Array, block: DataView, at: number): void {
  sha256Schedule(w, block, at)
  let a = word(h, 0)
  let b = word(h, 1)
  let c = word(h, 2)
  let d = word(h, 3)
  let e = word(h, 4)
  let f = word(h, 5)
  let g = word(h, 6)
  let hh = word(h, 7)
  for (let t = 0; t < 64; t++) {
    const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + word(SHA256_K, t) + word(w, t)) | 0
    const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
    hh = g
    g = f
    f = e
    e = (d + t1) | 0
    d = c
    c = b
    b = a
    a = (t1 + t2) | 0
  }
  const v = [a, b, c, d, e, f, g, hh]
  v.forEach((x, i) => {
    h[i] = word(h, i) + x
  })
}

const START: Record<Algorithm, readonly number[]> = {
  sha1: [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0],
  sha256: [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19],
}

/** A running hash, as Node's `createHash` gives one: fed with `update`, read once with `digest`. */
class Hash {
  private readonly h: Uint32Array
  private readonly w: Uint32Array
  private readonly block: (h: Uint32Array, w: Uint32Array, block: DataView, at: number) => void
  /** The bytes of a block not yet whole. */
  private pending = new Uint8Array(64)
  private held = 0
  private length = 0

  constructor(algorithm: Algorithm) {
    this.h = new Uint32Array(START[algorithm])
    this.w = new Uint32Array(algorithm === 'sha1' ? 80 : 64)
    this.block = algorithm === 'sha1' ? sha1Block : sha256Block
  }

  update(data: string | Uint8Array, encoding?: string): this {
    const bytes = typeof data === 'string' ? Buffer.from(data, encoding) : data
    this.length += bytes.length
    let i = 0
    if (this.held > 0) {
      const take = Math.min(64 - this.held, bytes.length)
      this.pending.set(bytes.subarray(0, take), this.held)
      this.held += take
      i = take
      if (this.held < 64) return this
      this.block(this.h, this.w, new DataView(this.pending.buffer), 0)
      this.held = 0
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    for (; i + 64 <= bytes.length; i += 64) this.block(this.h, this.w, view, i)
    this.pending.set(bytes.subarray(i), 0)
    this.held = bytes.length - i
    return this
  }

  digest(): InstanceType<typeof Buffer>
  digest(encoding: string): string
  digest(encoding?: string): InstanceType<typeof Buffer> | string {
    const bits = this.length * 8
    const tail = new Uint8Array(this.held < 56 ? 64 : 128)
    tail.set(this.pending.subarray(0, this.held))
    tail[this.held] = 0x80
    const view = new DataView(tail.buffer)
    view.setUint32(tail.length - 8, Math.floor(bits / 0x100000000))
    view.setUint32(tail.length - 4, bits >>> 0)
    for (let at = 0; at < tail.length; at += 64) this.block(this.h, this.w, view, at)
    const out = Buffer.alloc(this.h.length * 4)
    const outView = new DataView(out.buffer)
    this.h.forEach((word, i) => {
      outView.setUint32(i * 4, word)
    })
    return encoding === undefined ? out : out.toString(encoding)
  }
}

export function createHash(algorithm: string): Hash {
  const name = algorithm.toLowerCase().replace('-', '')
  if (name !== 'sha1' && name !== 'sha256') throw new Error(`not on the phone: crypto.createHash('${algorithm}')`)
  return new Hash(name)
}

function randomBytes(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n))
}

/** A random UUID of version 4, as Node's. */
export function randomUUID(): string {
  const b = randomBytes(16)
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80
  // Dashes after the 8th, 12th, 16th and 20th hex digits.
  return Buffer.from(b)
    .toString('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}

/** The Web Crypto surface the engine's files call: random values, ids and a digest. */
export const webcrypto = {
  getRandomValues: <T extends ArrayBufferView>(array: T): T => globalThis.crypto.getRandomValues(array),
  randomUUID,
  subtle: {
    digest: (algorithm: string, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer> => {
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      return Promise.resolve(new Uint8Array(createHash(algorithm).update(bytes).digest()).buffer)
    },
  },
}
