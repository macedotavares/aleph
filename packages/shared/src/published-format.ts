// The shape of what is published (docs/formats/signed-block.md): a block's
// body, a signed block and a change's envelope, checked with no key. Each
// function answers a sentence for every rule a value breaks, naming the
// field, and an empty list when it is well formed. Whose a signature is, and
// what a statement or a grant holds, are `@aleph/identity`'s to check. A
// field this version does not know is let through, since the signature covers
// it and a later version may mean something by it.

import { timeOf } from './stamp.js'
import { BLOCK_VERSION } from './types/published.js'

const ID = /^[0-9A-Za-z._:-]{1,128}$/
/** A public key, and a SHA-256 digest: each is 64 lowercase hex characters. */
const HEX_64 = /^[0-9a-f]{64}$/
const SIGNATURE = /^[0-9a-f]{128}$/
/** A block's kind, and a field value's type. */
const WORD = /^[a-z][a-z0-9-]{0,31}$/
const ROOM = /^[A-Za-z0-9-]{1,80}$/
const TIMES = ['created_at', 'updated_at', 'published_at'] as const

type Obj = Record<string, unknown>

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const matches = (x: unknown, rule: RegExp): x is string => typeof x === 'string' && rule.test(x)

/** What `value` holds one level down, each with its path. A hole in a list counts as a member. */
function membersOf(value: unknown, at: string): Array<[unknown, string]> {
  if (Array.isArray(value)) return Array.from(value.entries(), ([i, item]): [unknown, string] => [item, `${at}[${i}]`])
  if (!isObj(value)) return []
  return Object.entries(value).map(([name, member]) => [member, at === '' ? name : `${at}.${name}`])
}

/**
 * Every number inside `value`, however deep, is an integer from 0 to 2^53 - 1,
 * so no two implementations can write one differently. It walks with a list of
 * its own, so that a value nested thousands deep does not overflow the stack.
 * A value built in memory can also hold itself, which no JSON text can: the
 * walk would never end, so it stops with one problem at the first member that
 * leads back to an object it is still inside of. The same object met on two
 * separate branches leads back to nothing and passes.
 */
function numberProblems(value: Obj, at: string, out: string[]): void {
  const inside = new Set<unknown>()
  // A null path closes its object: it is popped once all that the object holds has been walked.
  const left: Array<[unknown, string | null]> = [[value, at]]
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    const [x, where] = next
    if (where === null) inside.delete(x)
    else if (typeof x === 'number') {
      if (!Number.isSafeInteger(x) || x < 0) out.push(`${where} is not an integer from 0 to ${Number.MAX_SAFE_INTEGER}`)
    } else if (inside.has(x)) {
      out.push(`${where} refers to itself`)
      return
    } else if (typeof x === 'object' && x !== null) {
      inside.add(x)
      left.push([x, null])
      for (const member of membersOf(x, where)) left.push(member)
    }
  }
}

/** The list at `at` when it is one that holds something, else its problem and no items. */
function filledList(value: unknown, at: string, out: string[]): unknown[] {
  if (!Array.isArray(value)) out.push(`${at} is not a list`)
  else if (value.length === 0) out.push(`${at} is an empty list, which is left out instead`)
  else return value as unknown[]
  return []
}

function childrenProblems(children: unknown, at: string, out: string[]): void {
  const seen = new Set<unknown>()
  for (const [i, id] of filledList(children, at, out).entries()) {
    if (!matches(id, ID)) out.push(`${at}[${i}] is not an id`)
    else if (seen.has(id)) out.push(`${at}[${i}] is a child listed twice`)
    seen.add(id)
  }
}

function valueProblems(value: unknown, at: string, out: string[]): void {
  if (!isObj(value)) {
    out.push(`${at} is not an object`)
    return
  }
  if (!matches(value['type'], WORD)) out.push(`${at}.type is not a lowercase word of at most 32 characters`)
  if (typeof value['raw'] !== 'string') out.push(`${at}.raw is not a string`)
  if (value['refBlockId'] !== undefined && !matches(value['refBlockId'], ID)) out.push(`${at}.refBlockId is not an id`)
}

function propertyProblems(property: unknown, at: string, out: string[]): void {
  if (!isObj(property)) {
    out.push(`${at} is not an object`)
    return
  }
  if (typeof property['name'] !== 'string' || property['name'] === '') out.push(`${at}.name is not a name`)
  for (const [i, value] of filledList(property['values'], `${at}.values`, out).entries()) valueProblems(value, `${at}.values[${i}]`, out)
}

/** A block's body, its fields named after `prefix` (empty, or `block.` inside a signed block). */
function bodyProblems(block: Obj, prefix: string, out: string[]): void {
  if (block['v'] !== BLOCK_VERSION) out.push(`${prefix}v is not ${BLOCK_VERSION}`)
  if (!matches(block['id'], ID)) out.push(`${prefix}id is not 1 to 128 characters from 0-9 A-Z a-z . _ : -`)
  if (!matches(block['author'], HEX_64)) out.push(`${prefix}author is not 64 lowercase hex characters`)
  if (typeof block['content'] !== 'string') out.push(`${prefix}content is not a string`)
  if (block['kind'] !== undefined && !matches(block['kind'], WORD)) out.push(`${prefix}kind is not a lowercase word of at most 32 characters`)
  if (block['children'] !== undefined) childrenProblems(block['children'], `${prefix}children`, out)
  if (block['properties'] !== undefined) {
    const at = `${prefix}properties`
    for (const [i, property] of filledList(block['properties'], at, out).entries()) propertyProblems(property, `${at}[${i}]`, out)
  }
  for (const name of TIMES) {
    if (timeOf(block[name]) === null) out.push(`${prefix}${name} is not a time such as 2026-12-23T10:15:00Z`)
  }
  numberProblems(block, prefix.replace(/\.$/, ''), out)
}

/** What travels beside every signed body: a signature, and the proof of the device that made it. */
function proofProblems(value: Obj, out: string[]): void {
  if (!matches(value['sig'], SIGNATURE)) out.push('sig is not 128 lowercase hex characters')
  const signer = value['signer']
  if (!isObj(signer)) {
    out.push('signer is not an object')
    return
  }
  if (!matches(signer['device'], HEX_64)) out.push('signer.device is not 64 lowercase hex characters')
  if (!isObj(signer['statement'])) out.push('signer.statement is not an object')
}

/** What is wrong with `value` as a published block's body; empty when it is one. */
export function publishedBlockProblems(value: unknown): string[] {
  if (!isObj(value)) return ['the block is not an object']
  const out: string[] = []
  bodyProblems(value, '', out)
  return out
}

/** What is wrong with `value` as a signed block; empty when its shape is one. No signature is checked. */
export function signedBlockProblems(value: unknown): string[] {
  if (!isObj(value)) return ['the signed block is not an object']
  const out: string[] = []
  const block = value['block']
  if (isObj(block)) bodyProblems(block, 'block.', out)
  else out.push('block is not an object')
  proofProblems(value, out)
  if (value['grant'] !== undefined && !isObj(value['grant'])) out.push('grant is not an object')
  return out
}

/** What is wrong with `value` as a change's signed envelope; empty when its shape is one. No signature is checked. */
export function signedChangeProblems(value: unknown): string[] {
  if (!isObj(value)) return ['the signed change is not an object']
  const out: string[] = []
  const change = value['change']
  if (isObj(change)) {
    // A change carries the format's one version, as a block does.
    if (change['v'] !== BLOCK_VERSION) out.push(`change.v is not ${BLOCK_VERSION}`)
    if (!matches(change['room'], ROOM)) out.push('change.room is not 1 to 80 letters, digits and hyphens')
    if (!matches(change['author'], HEX_64)) out.push('change.author is not 64 lowercase hex characters')
    if (!matches(change['digest'], HEX_64)) out.push('change.digest is not 64 lowercase hex characters')
    numberProblems(change, 'change', out)
  } else out.push('change is not an object')
  proofProblems(value, out)
  return out
}
