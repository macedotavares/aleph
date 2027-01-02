// The shape of the two requests a computer signs about an inbox
// (`types/inbox-requests.ts`; docs/formats/instance-api.md, The two requests):
// one to read an inbox and one to delete an invitation from it, checked with no
// key. Each function answers a sentence for every rule a value breaks, naming
// the field, and an empty list when it is well formed. Whose the signature is
// stays `@aleph/identity`'s to check.

import { DOMAIN } from './instance-format.js'
import { HEX_64, matches, signedDocumentProblems, type Obj } from './signed-shape.js'
import { timeOf } from './stamp.js'

/** What every request names: the instance, whose inbox it is about or who asks, when it was signed and its nonce. */
export function askedProblems(body: Obj, member: string, out: string[]): void {
  if (!matches(body['domain'], DOMAIN)) out.push(`${member}.domain is not a domain such as aleph.example`)
  if (!matches(body['person'], HEX_64)) out.push(`${member}.person is not 64 lowercase hex characters`)
  if (timeOf(body['asked_at']) === null) out.push(`${member}.asked_at is not a time such as 2026-12-23T10:15:00Z`)
  if (!matches(body['nonce'], HEX_64)) out.push(`${member}.nonce is not 64 lowercase hex characters`)
}

/** What is wrong with `value` as a signed request to read an inbox; empty when its shape is one. No signature is checked. */
export function inboxReadProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'read', what: 'signed request to read an inbox', grant: false }, (body, out) => {
    askedProblems(body, 'read', out)
  })
}

/** What is wrong with `value` as a signed request to delete an invitation; empty when its shape is one. No signature is checked. */
export function inboxDeleteProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'delete', what: 'signed request to delete an invitation', grant: false }, (body, out) => {
    askedProblems(body, 'delete', out)
    for (const name of ['from', 'room']) {
      if (!matches(body[name], HEX_64)) out.push(`delete.${name} is not 64 lowercase hex characters`)
    }
    if (timeOf(body['sent_at']) === null) out.push('delete.sent_at is not a time such as 2026-12-23T10:15:00Z')
  })
}
