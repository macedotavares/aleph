import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WRAP_BOX, type PublicKeyHex } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { wrapFor } from './box.js'
import { publicKeyOf } from './keys.js'
import { openPersonKey, sealPersonKey, sealPersonKeyWith } from './person-key.js'

// The box that hands a person's key to a computer they approved (#2262): it opens with that
// computer's seed alone, to a seed whose public key is the person, and to nothing else. Every
// seed here is the SHA-256 of a fixed text, as in the committed vectors.

interface KeyVector {
  one_time: string
  nonce: string
  box: string
}
const fixture = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../shared/fixtures/identity-vectors.json'), 'utf8')) as {
  documents: { person: { seed: string; public: PublicKeyHex }; device: { seed: string; public: PublicKeyHex }; key: KeyVector }
}
const { documents } = fixture

const seedOfText = (text: string): Uint8Array => new Uint8Array(createHash('sha256').update(text, 'utf8').digest())
const equalBytes = (a: Uint8Array | null, b: Uint8Array): boolean => a !== null && Buffer.from(a).equals(Buffer.from(b))

const person = seedOfText('aleph test person 1')
const otherPerson = seedOfText('aleph test person 2')
const device = seedOfText('aleph test device 1')
const otherDevice = seedOfText('aleph test device 2')
const PERSON: PublicKeyHex = publicKeyOf(person)
const DEVICE: PublicKeyHex = publicKeyOf(device)

describe('the person key sealed for a device', () => {
  it('opens with that device’s seed to the person’s seed, as base64 of 92 bytes', () => {
    const box = sealPersonKey(person, DEVICE)
    expect(box).toMatch(WRAP_BOX)
    expect(Buffer.from(box, 'base64')).toHaveLength(92)
    expect(equalBytes(openPersonKey(box, device, PERSON), person)).toBe(true)
  })

  it('opens to nothing with another device’s seed', () => {
    expect(openPersonKey(sealPersonKey(person, DEVICE), otherDevice, PERSON)).toBeNull()
  })

  it('opens to nothing when the box was made for another info', () => {
    const box = Buffer.from(wrapFor(DEVICE, person)).toString('base64')
    expect(box).toMatch(WRAP_BOX)
    expect(openPersonKey(box, device, PERSON)).toBeNull()
  })

  it('opens to nothing when the box holds another person’s seed', () => {
    expect(openPersonKey(sealPersonKey(otherPerson, DEVICE), device, PERSON)).toBeNull()
  })

  it('opens to nothing for 92 random bytes', () => {
    expect(openPersonKey(randomBytes(92).toString('base64'), device, PERSON)).toBeNull()
  })

  it.each([
    ['no value', undefined],
    ['null', null],
    ['a number', 92],
    ['the bytes themselves', new Uint8Array(92)],
    ['an object', { box: 'x' }],
    ['base64 of 91 bytes', Buffer.alloc(91).toString('base64')],
    ['an empty string', ''],
  ])('answers null and never throws for %s', (_, value) => {
    expect(openPersonKey(value, device, PERSON)).toBeNull()
  })
})

describe('the vector', () => {
  it('seals documents.person’s seed for documents.device’s key to documents.key.box, and opens it', () => {
    expect(Buffer.from(person).toString('hex')).toBe(documents.person.seed)
    expect(DEVICE).toBe(documents.device.public)
    expect(documents.key.one_time).toBe('4b'.repeat(32))
    expect(documents.key.nonce).toBe('4e'.repeat(12))
    const box = sealPersonKeyWith(person, DEVICE, {
      oneTime: new Uint8Array(Buffer.from(documents.key.one_time, 'hex')),
      nonce: new Uint8Array(Buffer.from(documents.key.nonce, 'hex')),
    })
    expect(box).toBe(documents.key.box)
    const opened = openPersonKey(documents.key.box, new Uint8Array(Buffer.from(documents.device.seed, 'hex')), documents.person.public)
    expect(equalBytes(opened, person)).toBe(true)
  })
})
