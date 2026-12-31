// The shape of the instance's four signed documents (`types/instance.ts`): a
// request to unpublish, a release record, a claim of a name and a request to
// leave, and of a statement that arrives by itself, checked with no key. Each function answers a sentence for every rule a value breaks, naming the
// field, and an empty list when it is well formed. Whose a signature is, and what
// a statement or a grant holds, are `@aleph/identity`'s to check. A field this
// version does not know is let through, since a later version may mean something
// by it. The walk over numbers and text covers the whole value, so a document that
// passes has a canonical form as it travels, which is how an instance stores it.

import { HEX_64, ID, idSentence, isObj, matches, signedDocumentProblems, statementShapeProblems, type Obj } from './signed-shape.js'
import { timeOf } from './stamp.js'

/** A name on an instance: 3 to 32 lowercase letters, digits and hyphens, with a letter or digit at each end and no two hyphens in a row. */
export const HANDLE_NAME = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){1,30}[a-z0-9]$/
/** An instance's domain: a host as a URL holds it, in lower case, with its port when the port isn't the scheme's own. */
export const DOMAIN = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?(?::[0-9]{1,5})?$/

function authorProblems(body: Obj, member: string, out: string[]): void {
  if (!matches(body['author'], HEX_64)) out.push(`${member}.author is not 64 lowercase hex characters`)
}

function timeProblems(body: Obj, member: string, name: string, out: string[]): void {
  if (timeOf(body[name]) === null) out.push(`${member}.${name} is not a time such as 2026-12-23T10:15:00Z`)
}

function domainProblems(value: unknown, at: string, out: string[]): void {
  if (!matches(value, DOMAIN)) out.push(`${at} is not a domain such as aleph.example`)
}

/**
 * What is wrong with `value` as a statement that arrives by itself, such as a device statement
 * or a removal; empty when its shape is one. No signature is checked, and its purpose is only
 * held to be text. The whole value is walked, so a statement that passes has a canonical form
 * as it travels and holds nothing a reader would lose.
 */
export function statementProblems(value: unknown): string[] {
  if (!isObj(value)) return ['the statement is not an object']
  const out: string[] = []
  statementShapeProblems(value, '', out)
  return out
}

/** What is wrong with `value` as a signed request to unpublish; empty when its shape is one. No signature is checked. */
export function tombstoneProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'tombstone', what: 'signed request to unpublish', grant: true }, (body, out) => {
    if (!matches(body['id'], ID)) out.push(idSentence(body['id'], 'tombstone.id', 'is not 1 to 128 characters from 0-9 A-Z a-z . _ : -'))
    authorProblems(body, 'tombstone', out)
    timeProblems(body, 'tombstone', 'unpublished_at', out)
  })
}

/** What is wrong with `value` as a signed release record; empty when its shape is one. No signature is checked. */
export function nodeReleaseProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'record', what: 'signed release record', grant: true }, (body, out) => {
    if (!matches(body['id'], ID)) out.push(idSentence(body['id'], 'record.id', 'is not 1 to 128 characters from 0-9 A-Z a-z . _ : -'))
    authorProblems(body, 'record', out)
    // The walk over the whole value has held every number to an integer from 0 to 2^53 - 1.
    if (typeof body['number'] !== 'number' || body['number'] < 1) out.push('record.number is not a whole number from 1')
    timeProblems(body, 'record', 'released_at', out)
    if (body['announced_at'] === undefined) return
    timeProblems(body, 'record', 'announced_at', out)
    const [announced, released] = [timeOf(body['announced_at']), timeOf(body['released_at'])]
    if (announced !== null && released !== null && announced > released) out.push('record.announced_at is later than record.released_at')
  })
}

/** What is wrong with `value` as a signed claim of a name; empty when its shape is one. No signature is checked. */
export function handleClaimProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'claim', what: 'signed claim of a name', grant: true }, (body, out) => {
    if (!matches(body['name'], HANDLE_NAME)) out.push('claim.name is not 3 to 32 lowercase letters, digits and single hyphens between them')
    domainProblems(body['domain'], 'claim.domain', out)
    authorProblems(body, 'claim', out)
    timeProblems(body, 'claim', 'claimed_at', out)
  })
}

/** What is wrong with `value` as a signed request to leave; empty when its shape is one. No signature is checked, and a grant beside it is not read. */
export function handleReleaseProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'release', what: 'signed request to leave', grant: false }, (body, out) => {
    domainProblems(body['domain'], 'release.domain', out)
    authorProblems(body, 'release', out)
    timeProblems(body, 'release', 'released_at', out)
    // An absent `moved_to` says the author named no new place; a null one says nothing the format knows.
    if (body['moved_to'] !== undefined) domainProblems(body['moved_to'], 'release.moved_to', out)
  })
}
