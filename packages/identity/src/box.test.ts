import { createPrivateKey, createPublicKey } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { boxKeyOf, boxSeedOf, openWith, openWrap, sealWith, wrapFor, wrapWith } from './box.js'
import { newSeed, publicKeyOf } from './keys.js'
import { keys, seeds } from './vector-parties.js'

// The sealed box of D25, held by its rules: the conversion agrees with OpenSSL's own X25519 key of
// the seed's scalar, a box opens with the seed it was made for and with no other, and a changed
// byte opens nothing. The vectors hold the same against the committed file.

/** The X25519 public key of a scalar, by OpenSSL alone. */
function x25519PublicOf(scalar: Uint8Array): string {
  const der = Buffer.concat([Buffer.from('302e020100300506032b656e04220420', 'hex'), scalar])
  return createPublicKey(createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }))
    .export({ format: 'der', type: 'spki' })
    .subarray(12)
    .toString('hex')
}

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex')
const content = new Uint8Array(32).map((_, i) => i + 1)

describe('boxKeyOf and boxSeedOf', () => {
  it('agree with OpenSSL for every party of the vectors and for 50 new seeds', () => {
    const pairs: Array<[Uint8Array, string]> = Object.values(seeds).map((seed) => [seed, publicKeyOf(seed)])
    for (let i = 0; i < 50; i++) {
      const seed = newSeed()
      pairs.push([seed, publicKeyOf(seed)])
    }
    for (const [seed, publicKey] of pairs) expect(hex(boxKeyOf(publicKey))).toBe(x25519PublicOf(boxSeedOf(seed)))
  })

  it('clamp the scalar as RFC 7748 asks', () => {
    const scalar = boxSeedOf(seeds.bea)
    expect((scalar[0] ?? 0) & 7).toBe(0)
    expect((scalar[31] ?? 0) & 0xc0).toBe(0x40)
  })

  it.each([
    ['upper case', keys.bea.toUpperCase(), 'A public key is 64 lowercase hex characters.'],
    ['a short text', 'ab', 'A public key is 64 lowercase hex characters.'],
    ['y not below p', `${'ff'.repeat(31)}7f`, 'This public key is no point of ed25519.'],
    ['the point whose y is 1', `01${'00'.repeat(31)}`, 'This public key is no point of ed25519.'],
    ['a y with no point on the curve', `02${'00'.repeat(31)}`, 'This public key is no point of ed25519.'],
  ])('refuse %s', (_name, publicKey, message) => {
    expect(() => boxKeyOf(publicKey)).toThrow(message)
  })

  it('refuse a seed that isn’t 32 bytes', () => {
    expect(() => boxSeedOf(new Uint8Array(31))).toThrow('A seed is 32 bytes.')
  })
})

describe('wrapFor and openWrap', () => {
  it('open with the seed the box was made for, and give back the bytes', () => {
    const box = wrapFor(keys.bea, content)
    expect(box.length).toBe(32 + 12 + content.length + 16)
    expect(openWrap(seeds.bea, box)).toEqual(content)
  })

  it('make a new box each time, from a new one-time key and nonce', () => {
    expect(hex(wrapFor(keys.bea, content))).not.toBe(hex(wrapFor(keys.bea, content)))
  })

  it('make the same box from the same one-time key and nonce', () => {
    const oneTime = new Uint8Array(32).fill(7)
    const nonce = new Uint8Array(12).fill(9)
    expect(hex(wrapWith(keys.bea, content, oneTime, nonce))).toBe(hex(wrapWith(keys.bea, content, oneTime, nonce)))
  })

  it('open nothing with another seed: a wrong key', () => {
    const box = wrapFor(keys.bea, content)
    expect(openWrap(seeds.cai, box)).toBeNull()
    expect(openWrap(seeds['bea-laptop'], box)).toBeNull()
  })

  it('open nothing when one byte of the box changed, wherever it is', () => {
    const box = wrapFor(keys.bea, content)
    for (const at of [0, 31, 32, 43, 44, box.length - 1]) {
      const changed = Uint8Array.from(box)
      changed[at] = (changed[at] ?? 0) ^ 1
      expect(openWrap(seeds.bea, changed), `byte ${at}`).toBeNull()
    }
  })

  it.each([
    ['a short box', new Uint8Array(20)],
    ['a box of zeros', new Uint8Array(80)],
    ['a string', 'box'],
    ['null', null],
  ])('answer null for %s and never throw', (_name, box) => {
    expect(openWrap(seeds.bea, box)).toBeNull()
  })
})

describe('sealWith and openWith', () => {
  it('open what was sealed, and nothing under another key or with a changed byte', () => {
    const key = new Uint8Array(32).fill(1)
    const sealed = sealWith(key, new Uint8Array(12), content)
    expect(openWith(key, sealed)).toEqual(content)
    expect(openWith(new Uint8Array(32).fill(2), sealed)).toBeNull()
    const changed = Uint8Array.from(sealed)
    changed[15] = (changed[15] ?? 0) ^ 1
    expect(openWith(key, changed)).toBeNull()
  })

  it('refuse a key or a nonce of another length', () => {
    expect(() => sealWith(new Uint8Array(16), new Uint8Array(12), content)).toThrow('A seal takes a key of 32 bytes and a nonce of 12.')
    expect(() => sealWith(new Uint8Array(32), new Uint8Array(8), content)).toThrow('A seal takes a key of 32 bytes and a nonce of 12.')
  })
})
