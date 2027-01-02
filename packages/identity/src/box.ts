import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  hkdfSync,
  randomBytes,
  type KeyObject,
} from 'node:crypto'
import type { PublicKeyHex } from '@aleph/shared'
import { SEED_BYTES } from './keys.js'
import { isPublicKey } from './shapes.js'

// The sealed box of a shared node (docs/formats/shared-node.md, D25): a content key wrapped for
// one person's or one device's ed25519 key, which the X25519 key that ed25519 key converts to
// opens. A wrap needs nothing but the recipient's public key, so an inviter wraps for a person
// from the key alone, and every computer that holds the person's seed can open it. The same
// AES-256-GCM seal, under a key of its own, carries a shared node's records (sealed-change.ts).
// The same box, under a key derived for it alone (`OWNER_WRAP_INFO`), carries the node's own key
// to its owner's person key and computers (D23), so a box of one kind never opens as the other.
// And under `INBOX_INFO` it carries, to a person's key and computers, the key that what an
// invitation in their inbox says is sealed under (inbox.ts). Under `PERSON_KEY_INFO` it carries
// the person's own seed to a computer they approved, in the approval's file (person-key.ts).

/** The prime of Curve25519's field, 2^255 − 19. */
const P = 2n ** 255n - 19n
/** The constant d of the twisted Edwards curve ed25519 is: −121665 / 121666. */
const D = mod(-121665n * inverse(121666n))
const X25519_PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex')
const X25519_SPKI = Buffer.from('302a300506032b656e032100', 'hex')
/** The bytes of an X25519 key, of an AES-256 key and of GCM's nonce and tag. */
export const BOX_KEY_BYTES = 32
export const NONCE_BYTES = 12
const TAG_BYTES = 16
const WRAP_INFO = Buffer.from('aleph-wrap-v1', 'utf8')
/** The info of the box that holds a node's own key for its owner (D23). */
export const OWNER_WRAP_INFO = Buffer.from('aleph-owner-wrap-v1', 'utf8')
/** The info of the box that holds, for one key of the person an invitation is for, the key the invitation's content is sealed under. */
export const INBOX_INFO = Buffer.from('aleph-inbox-v1', 'utf8')
/** The info of the box that holds the person's seed for a computer they approved (#2262). */
export const PERSON_KEY_INFO = Buffer.from('aleph-person-key-v1', 'utf8')

function mod(value: bigint): bigint {
  const rest = value % P
  return rest < 0n ? rest + P : rest
}

function power(base: bigint, exponent: bigint): bigint {
  let result = 1n
  let square = mod(base)
  for (let e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * square) % P
    square = (square * square) % P
  }
  return result
}

/** The inverse in the field, by Fermat: a^(p−2). */
function inverse(value: bigint): bigint {
  return power(value, P - 2n)
}

/** The number a little-endian run of bytes writes. */
function littleEndian(bytes: Uint8Array): bigint {
  let value = 0n
  for (let i = bytes.length - 1; i >= 0; i--) value = (value << 8n) | BigInt(bytes[i] ?? 0)
  return value
}

/** A number below p as 32 little-endian bytes. */
function bytesOf(value: bigint): Uint8Array {
  const out = new Uint8Array(BOX_KEY_BYTES)
  let rest = value
  for (let i = 0; i < BOX_KEY_BYTES; i++) {
    out[i] = Number(rest & 0xffn)
    rest >>= 8n
  }
  return out
}

/**
 * The X25519 public key an ed25519 public key converts to, as 32 bytes: the Montgomery
 * coordinate u = (1 + y) / (1 − y) mod p of the Edwards point whose y the key writes (RFC 7748,
 * section 4.1). Throws when the text is not 64 lowercase hex characters, when y is not below p,
 * when no point of the curve has that y and sign (RFC 8032, section 5.1.3), and for the point
 * whose y is 1, which has no u. A key made from a seed always converts.
 */
export function boxKeyOf(publicKey: PublicKeyHex): Uint8Array {
  if (!isPublicKey(publicKey)) throw new Error('A public key is 64 lowercase hex characters.')
  const bytes = Buffer.from(publicKey, 'hex')
  const sign = (bytes[31] ?? 0) >> 7
  bytes[31] = (bytes[31] ?? 0) & 0x7f
  const y = littleEndian(bytes)
  if (y >= P) throw new Error('This public key is no point of ed25519.')
  const ySquared = (y * y) % P
  const xSquared = mod((ySquared - 1n) * inverse(mod(D * ySquared + 1n)))
  // Euler's criterion: x² has a square root when its (p−1)/2 power is 1, or when it is 0 and the sign bit is clear.
  const onCurve = xSquared === 0n ? sign === 0 : power(xSquared, (P - 1n) / 2n) === 1n
  if (!onCurve || y === 1n) throw new Error('This public key is no point of ed25519.')
  return bytesOf(mod((1n + y) * inverse(mod(1n - y))))
}

/**
 * The X25519 secret of an ed25519 seed: the first 32 bytes of the seed's SHA-512, clamped as
 * RFC 7748 clamps a scalar (the lowest three bits and the highest bit cleared, the second
 * highest set). It is the scalar the seed's ed25519 key is made from, so the X25519 public key
 * of this secret is `boxKeyOf` of the seed's public key.
 */
export function boxSeedOf(seed: Uint8Array): Uint8Array {
  const given: unknown = seed
  if (!(given instanceof Uint8Array) || given.length !== SEED_BYTES) throw new Error(`A seed is ${SEED_BYTES} bytes.`)
  const scalar = new Uint8Array(createHash('sha512').update(given).digest().subarray(0, BOX_KEY_BYTES))
  scalar[0] = (scalar[0] ?? 0) & 248
  scalar[31] = ((scalar[31] ?? 0) & 127) | 64
  return scalar
}

function privateBoxKey(secret: Uint8Array): KeyObject {
  const der = Buffer.concat([X25519_PKCS8, secret])
  try {
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })
  } finally {
    der.fill(0)
  }
}

function publicBoxKey(key: Uint8Array): KeyObject {
  return createPublicKey({ key: Buffer.concat([X25519_SPKI, key]), format: 'der', type: 'spki' })
}

/** The X25519 public key of an X25519 secret, as 32 bytes. */
function publicOfSecret(secret: Uint8Array): Uint8Array {
  return new Uint8Array(createPublicKey(privateBoxKey(secret)).export({ format: 'der', type: 'spki' }).subarray(X25519_SPKI.length))
}

/**
 * `bytes` sealed with AES-256-GCM under `key` and `nonce`: the nonce, the ciphertext and the
 * 16-byte tag, joined in that order. A key is never used twice with one nonce: a wrap's key is
 * used once, and a record's nonce is random under a key of the sending device's own.
 */
export function sealWith(key: Uint8Array, nonce: Uint8Array, bytes: Uint8Array): Uint8Array {
  if (key.length !== BOX_KEY_BYTES || nonce.length !== NONCE_BYTES) throw new Error('A seal takes a key of 32 bytes and a nonce of 12.')
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  return new Uint8Array(Buffer.concat([nonce, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]))
}

/** The bytes `sealWith` sealed under `key`, or null when the seal is too short or its tag fails. Never throws. */
export function openWith(key: Uint8Array, sealed: unknown): Uint8Array | null {
  if (!(sealed instanceof Uint8Array) || sealed.length < NONCE_BYTES + TAG_BYTES || key.length !== BOX_KEY_BYTES) return null
  const nonce = sealed.subarray(0, NONCE_BYTES)
  const tag = sealed.subarray(sealed.length - TAG_BYTES)
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce)
    decipher.setAuthTag(tag)
    return new Uint8Array(Buffer.concat([decipher.update(sealed.subarray(NONCE_BYTES, sealed.length - TAG_BYTES)), decipher.final()]))
  } catch {
    // why: a tag that fails is the answer for a wrong key or a changed byte, and both arrive from anyone.
    return null
  }
}

/** The key of one wrap: HKDF-SHA256 of the X25519 secret both sides share, salted with the one-time key and the recipient's key, for `info` (`aleph-wrap-v1` unless given). */
function wrapKey(shared: Uint8Array, oneTime: Uint8Array, recipient: Uint8Array, info: Uint8Array): Uint8Array {
  return new Uint8Array(hkdfSync('sha256', shared, Buffer.concat([oneTime, recipient]), info, BOX_KEY_BYTES))
}

/**
 * `wrapFor` with its one-time secret and its nonce given, for the vectors, whose bytes must come
 * out the same at every run. Exported from no index: everything else calls `wrapFor`.
 */
export function wrapWith(publicKey: PublicKeyHex, bytes: Uint8Array, oneTimeSecret: Uint8Array, nonce: Uint8Array, info: Uint8Array = WRAP_INFO): Uint8Array {
  const recipient = boxKeyOf(publicKey)
  const oneTime = publicOfSecret(oneTimeSecret)
  let shared: Uint8Array
  try {
    shared = new Uint8Array(diffieHellman({ privateKey: privateBoxKey(oneTimeSecret), publicKey: publicBoxKey(recipient) }))
  } catch {
    // why: OpenSSL refuses a shared secret of all zeros, which only a point of small order gives, and no seed's key converts to one.
    throw new Error('No wrap can be made for this public key.')
  }
  const key = wrapKey(shared, oneTime, recipient, info)
  shared.fill(0)
  try {
    return new Uint8Array(Buffer.concat([oneTime, sealWith(key, nonce, bytes)]))
  } finally {
    key.fill(0)
  }
}

/**
 * `bytes` wrapped for the ed25519 key `publicKey` (D25): a one-time X25519 key pair, the X25519
 * secret it shares with the key `publicKey` converts to, HKDF-SHA256 of that secret salted with
 * both public keys, and AES-256-GCM under the result with a random nonce. The box is the
 * one-time public key (32 bytes), the nonce (12), the ciphertext and the tag (16). `info` is
 * the HKDF's info, `aleph-wrap-v1` unless given: a box made for one info opens for no other.
 */
export function wrapFor(publicKey: PublicKeyHex, bytes: Uint8Array, info: Uint8Array = WRAP_INFO): Uint8Array {
  const oneTimeSecret = new Uint8Array(randomBytes(BOX_KEY_BYTES))
  try {
    return wrapWith(publicKey, bytes, oneTimeSecret, new Uint8Array(randomBytes(NONCE_BYTES)), info)
  } finally {
    oneTimeSecret.fill(0)
  }
}

/**
 * The bytes a box made by `wrapFor` holds, opened with the ed25519 seed whose public key it was
 * made for, or null when the box is too short, was made for another key or another `info`, or
 * has a byte changed. Never throws for any `box`, because a wrap arrives from anyone.
 */
export function openWrap(seed: Uint8Array, box: unknown, info: Uint8Array = WRAP_INFO): Uint8Array | null {
  if (!(box instanceof Uint8Array) || box.length < BOX_KEY_BYTES + NONCE_BYTES + TAG_BYTES) return null
  const secret = boxSeedOf(seed)
  try {
    const oneTime = box.subarray(0, BOX_KEY_BYTES)
    const shared = new Uint8Array(diffieHellman({ privateKey: privateBoxKey(secret), publicKey: publicBoxKey(oneTime) }))
    const key = wrapKey(shared, oneTime, publicOfSecret(secret), info)
    shared.fill(0)
    const opened = openWith(key, box.subarray(BOX_KEY_BYTES))
    key.fill(0)
    return opened
  } catch {
    // why: a one-time key of small order makes OpenSSL refuse the shared secret, and the box arrives from anyone.
    return null
  } finally {
    secret.fill(0)
  }
}
