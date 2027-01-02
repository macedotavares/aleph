// The people, computers and shared nodes the relay's tests sign with. The parties are those of
// `shared-node-vectors.json`, each seed the SHA-256 of the text the file gives it, so no seed is
// written here; the second node and a fourth person are invented beside them. Every name is invented.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { makeDeviceStatement, publicKeyOf } from '@aleph/identity'
import type { PublicKeyHex, SignerProof } from '@aleph/shared'

const fixture = path.resolve(import.meta.dirname, '../../../shared/fixtures/shared-node-vectors.json')
const { parties } = JSON.parse(readFileSync(fixture, 'utf8')) as { parties: Record<string, { seed_text: string }> }

const seedOf = (text: string): Uint8Array => new Uint8Array(createHash('sha256').update(text, 'utf8').digest())

/** A key that signs: a person's, or a shared node's. */
export interface Key {
  seed: Uint8Array
  key: PublicKeyHex
}
/** A person's computer: its key, and the proof that it signs as that person. */
export interface Device extends Key {
  person: PublicKeyHex
  proof: SignerProof
}

const keyFrom = (text: string): Key => {
  const seed = seedOf(text)
  return { seed, key: publicKeyOf(seed) }
}
const named = (name: string): Key => {
  const text = parties[name]?.seed_text
  if (text === undefined) throw new Error(`shared-node-vectors.json names no party ${name}.`)
  return keyFrom(text)
}
const deviceOf = (name: string, person: Key, own = named(name)): Device => {
  return { ...own, person: person.key, proof: { device: own.key, statement: makeDeviceStatement(person.seed, own.key, Date.parse('2026-12-01T09:00:00Z')) } }
}

export const ana = named('ana')
export const bea = named('bea')
export const cai = named('cai')
export const anaDesktop = deviceOf('ana-desktop', ana)
export const anaLaptop = deviceOf('ana-laptop', ana)
export const beaLaptop = deviceOf('bea-laptop', bea)
export const caiLaptop = deviceOf('cai-laptop', cai)
/** A second computer of Bea's, invented beside the vectors' parties, for what her other computer reads of a node. */
export const beaDesktop = deviceOf('bea-desktop', bea, keyFrom('aleph relay test device 5'))
/** A fourth person, invented beside the vectors' parties, for a room's limit on waiting knocks. */
/** A second computer of Cai's, for a node a link brought to the first. */
export const caiDesktop = deviceOf('cai-desktop', cai, keyFrom('aleph relay test device 6'))
export const dan = keyFrom('aleph relay test person 4')
export const danLaptop = deviceOf('dan-laptop', dan, keyFrom('aleph relay test device 4'))
/** The shared node "Trip plan", whose key names its room. */
export const tripPlan = named('bookshops')
/** A second shared node of Ana's, "Garden", for the limit on rooms. */
export const garden = keyFrom('aleph relay test node 2')
