// The shape of the note a person's computers leave each other about their inbox
// (`types/inbox-note.ts`; docs/plans/network-1-people.md, section 10), checked
// with no key. The answer is a sentence for every rule a value breaks, naming
// the field, and an empty list when it is well formed. Whose the signature is,
// and whether a passed key opens anything, are `@aleph/identity`'s to check.

import { WRAP_BOX } from './inbox-format.js'
import { DOMAIN } from './instance-format.js'
import { HEX_64, isObj, matches, signedDocumentProblems, type Obj } from './signed-shape.js'
import { timeOf } from './stamp.js'
import { MOST_NOTE_KEYS, MOST_NOTE_YES } from './types/inbox-note.js'

/** The body's list `name`, or null with its sentence said: for what is no list, and for one of more than `most`, whose entries aren't read. */
function listOf(body: Obj, name: string, most: number, out: string[]): unknown[] | null {
  const list = body[name]
  if (Array.isArray(list) && list.length <= most) return list as unknown[]
  out.push(`note.${name} is not a list of at most ${most}`)
  return null
}

/** What is wrong with one passed key. `earlier` holds the ones before it, each as one text. */
function keyProblems(key: unknown, at: string, earlier: Set<string>, out: string[]): void {
  if (!isObj(key)) {
    out.push(`${at} is not an object`)
    return
  }
  const { of, to, box } = key
  if (!matches(of, HEX_64)) out.push(`${at}.of is not 64 lowercase hex characters`)
  if (!matches(to, HEX_64)) out.push(`${at}.to is not 64 lowercase hex characters`)
  if (!matches(box, WRAP_BOX)) out.push(`${at}.box is not base64 of 92 bytes`)
  const whole = JSON.stringify([of, to, box])
  if (earlier.has(whole)) out.push(`${at} is an earlier key again`)
  earlier.add(whole)
}

/** What is wrong with `value` as a signed note between a person's computers; empty when its shape is one. No signature is checked. */
export function inboxNoteProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'note', what: 'signed note', grant: false }, (body, out) => {
    if (!matches(body['person'], HEX_64)) out.push('note.person is not 64 lowercase hex characters')
    if (!matches(body['domain'], DOMAIN)) out.push('note.domain is not a domain such as aleph.example')
    if (timeOf(body['written_at']) === null) out.push('note.written_at is not a time such as 2026-12-24T11:59:30Z')
    const passed = new Set<string>()
    for (const [at, key] of (listOf(body, 'keys', MOST_NOTE_KEYS, out) ?? []).entries()) keyProblems(key, `note.keys[${at}]`, passed, out)
    const said = new Set<unknown>()
    for (const [at, yes] of (listOf(body, 'yes', MOST_NOTE_YES, out) ?? []).entries()) {
      if (!matches(yes, HEX_64)) out.push(`note.yes[${at}] is not 64 lowercase hex characters`)
      else if (said.has(yes)) out.push(`note.yes[${at}] is an earlier yes again`)
      said.add(yes)
    }
  })
}
