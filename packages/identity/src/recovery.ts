import { createHash, randomInt } from 'node:crypto'
import { RECOVERY_WORD_COUNT } from '@aleph/shared'
import { SEED_BYTES } from './keys.js'
import { RECOVERY_WORDS } from './recovery-words.js'

/** Why a typed sheet did not give a seed. `word` is the 1-based place of the word that failed. */
export interface SeedFailure {
  reason: 'word-count' | 'unknown-word' | 'checksum'
  word?: number
  text?: string
}

const BITS_PER_WORD = 11
const CHECKSUM_BITS = (SEED_BYTES * 8) / 32
const INDEX_OF = new Map(RECOVERY_WORDS.map((word, index) => [word, index]))
const INDEX_BY_PREFIX = new Map(RECOVERY_WORDS.map((word, index) => [word.slice(0, 4), index]))

function wordAt(index: number): string {
  const word = RECOVERY_WORDS[index]
  if (word === undefined) throw new Error(`No word is at place ${index}.`)
  return word
}

function checksumByte(seed: Uint8Array): number {
  return createHash('sha256').update(seed).digest().readUInt8(0)
}

/**
 * The 24 words of a 32-byte seed, as BIP-39 encodes 256 bits of entropy: the seed's bits
 * followed by the first 8 bits of its SHA-256, cut into 11-bit numbers that each pick a word.
 */
export function wordsOf(seed: Uint8Array): string[] {
  if (seed.length !== SEED_BYTES) throw new Error(`A seed is ${SEED_BYTES} bytes, not ${seed.length}.`)
  let bits = ''
  for (const byte of [...seed, checksumByte(seed)]) bits += byte.toString(2).padStart(8, '0')
  const words: string[] = []
  for (let i = 0; i < RECOVERY_WORD_COUNT; i++) {
    words.push(wordAt(parseInt(bits.slice(i * BITS_PER_WORD, (i + 1) * BITS_PER_WORD), 2)))
  }
  return words
}

/** The pieces of typed text that can be words: list numbers ("7.", "08)", "9:") are dropped. */
function tokensOf(text: string): string[] {
  const tokens: string[] = []
  for (const raw of text
    .normalize('NFKC')
    .toLowerCase()
    .split(/[\s,;]+/)) {
    const token = raw.replace(/^\d+[.):-]*/, '')
    if (token !== '') tokens.push(token)
  }
  return tokens
}

/** The list place of a typed token: the whole word, or its first four letters or more. */
function placeOf(token: string): number | undefined {
  const whole = INDEX_OF.get(token)
  if (whole !== undefined) return whole
  if (token.length < 4) return undefined
  const index = INDEX_BY_PREFIX.get(token.slice(0, 4))
  return index !== undefined && wordAt(index).startsWith(token) ? index : undefined
}

/**
 * The seed that typed words stand for, or the reason they do not. Capitals, commas, list
 * numbers and a word cut to its first four letters or more are accepted. The checks run in
 * order: the count of words, then each word, then BIP-39's checksum.
 */
export function seedOf(text: string): Uint8Array | SeedFailure {
  const tokens = tokensOf(text)
  if (tokens.length !== RECOVERY_WORD_COUNT) return { reason: 'word-count' }
  let bits = ''
  for (const [place, token] of tokens.entries()) {
    const index = placeOf(token)
    if (index === undefined) return { reason: 'unknown-word', word: place + 1, text: token }
    bits += index.toString(2).padStart(BITS_PER_WORD, '0')
  }
  const entropyBits = bits.length - CHECKSUM_BITS
  const seed = new Uint8Array(SEED_BYTES)
  for (let i = 0; i < SEED_BYTES; i++) seed[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2)
  if (checksumByte(seed) !== parseInt(bits.slice(entropyBits), 2)) return { reason: 'checksum' }
  return seed
}

/** `count` words drawn at random from the list, each with equal odds (`randomInt` is unbiased). */
export function randomWords(count: number): string[] {
  const words: string[] = []
  for (let i = 0; i < count; i++) words.push(wordAt(randomInt(RECOVERY_WORDS.length)))
  return words
}
