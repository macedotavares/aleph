// The shape of the note a person's computers leave each other about their inbox
// (`types/inbox-note.ts`; docs/plans/network-1-people.md, section 10), checked
// with no key. The answer is a sentence for every rule a value breaks, naming
// the field, and an empty list when it is well formed. Whose the signature is
// is `@aleph/identity`'s to check.

import { DOMAIN } from './instance-format.js'
import { HEX_64, matches, signedDocumentProblems } from './signed-shape.js'
import { timeOf } from './stamp.js'

/** What is wrong with `value` as a signed note between a person's computers; empty when its shape is one. No signature is checked. */
export function inboxNoteProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'note', what: 'signed note', grant: false }, (body, out) => {
    if (!matches(body['person'], HEX_64)) out.push('note.person is not 64 lowercase hex characters')
    if (!matches(body['domain'], DOMAIN)) out.push('note.domain is not a domain such as aleph.example')
    if (timeOf(body['written_at']) === null) out.push('note.written_at is not a time such as 2026-12-24T11:59:30Z')
  })
}
