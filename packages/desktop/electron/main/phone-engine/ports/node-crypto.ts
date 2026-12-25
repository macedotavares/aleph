// `node:crypto` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// engine's files hash records and ids with SHA-1 and SHA-256, make ids with
// `randomUUID`, and hash a file's blob through `webcrypto.subtle`. The host
// computes each digest (`__host.digest`, CryptoKit on the phone): a hash
// keeps what it is fed and crosses once, at `digest`. Random bytes come from
// the host too, through the global `crypto` that `globals.ts` installs.

import { hostGlobal } from './host.js'
import type { DigestAlgorithm } from './host-interface.js'
import { Buffer } from './node-buffer.js'

type Bytes = InstanceType<typeof Buffer>

/** The error Node throws for a hash fed or read after its digest. */
function finalized(): Error {
  return Object.assign(new Error('Digest already called'), { code: 'ERR_CRYPTO_HASH_FINALIZED' })
}

/** The bytes a view covers, as a Uint8Array on the same memory. */
function bytesOf(data: ArrayBufferView | ArrayBuffer): Uint8Array {
  if (data instanceof Uint8Array) return data
  return data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
}

/** A running hash, as Node's `createHash` gives one: fed with `update`, read once with `digest`. */
class Hash {
  private parts: Uint8Array[] = []
  private done = false

  constructor(private readonly algorithm: DigestAlgorithm) {}

  update(data: string | ArrayBufferView, encoding?: string): this {
    if (this.done) throw finalized()
    this.parts.push(typeof data === 'string' ? Buffer.from(data, encoding) : bytesOf(data))
    return this
  }

  digest(): Bytes
  digest(encoding: string): string
  digest(encoding?: string): Bytes | string {
    if (this.done) throw finalized()
    this.done = true
    const [first] = this.parts
    const whole = this.parts.length === 1 && first !== undefined ? first : Buffer.concat(this.parts)
    this.parts = []
    const out = hostGlobal('__host').digest(this.algorithm, whole)
    const bytes = Buffer.from(out.buffer as ArrayBuffer, out.byteOffset, out.byteLength)
    return encoding === undefined ? bytes : bytes.toString(encoding)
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
    digest: (algorithm: string | { name: string }, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer> => {
      try {
        const bytes = createHash(typeof algorithm === 'string' ? algorithm : algorithm.name)
          .update(bytesOf(data))
          .digest()
        return Promise.resolve(new Uint8Array(bytes).buffer)
      } catch (err) {
        // why: Web Crypto's calls fail by rejecting.
        return Promise.reject(err)
      }
    },
  },
}
