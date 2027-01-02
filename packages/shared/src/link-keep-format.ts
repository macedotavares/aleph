// The shape of a write of a node's link to an instance (`types/link-keep.ts`), checked with no key.
// The two documents beside it are a room's own, which `@aleph/identity` holds to their form as it
// checks their signatures, so here each is only an object.

import { DOMAIN } from './instance-format.js'
import { HEX_64, isObj, matches, signedDocumentProblems } from './signed-shape.js'

/** What is wrong with `value` as a write of a link; empty when its shape is one. No signature is checked. */
export function linkKeepProblems(value: unknown): string[] {
  const out = signedDocumentProblems(value, { member: 'keep', what: 'write of a link', grant: false }, (body, problems) => {
    if (!matches(body['domain'], DOMAIN)) problems.push('keep.domain is not a domain such as aleph.example')
    for (const name of ['person', 'room', 'answer']) {
      if (!matches(body[name], HEX_64)) problems.push(`keep.${name} is not 64 lowercase hex characters`)
    }
    if (typeof body['node'] !== 'string' || body['node'] === '') problems.push('keep.node is not an id')
  })
  if (!isObj(value)) return out
  for (const name of ['open', 'answer']) {
    if (!isObj(value[name])) out.push(`${name} is not an object`)
  }
  const sealed = value['sealed']
  if (sealed !== undefined && typeof sealed !== 'string') out.push('sealed is not a string')
  return out
}
