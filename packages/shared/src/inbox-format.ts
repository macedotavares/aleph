// The shape of an invitation left in a person's inbox (`types/inbox.ts`,
// docs/formats/shared-node.md, An invitation in an inbox), checked with no
// key: the signed document an instance keeps, what its sealed box holds once
// the person opened it, and the cleaning of the node's title. Each check
// answers a sentence for every rule a value breaks, naming the field, and an
// empty list when it is well formed. Whose the signature is, and what the box
// holds, are `@aleph/identity`'s to check.

import { DOMAIN, HANDLE_NAME } from './instance-format.js'
import { isRelayUrl } from './shared-node-link.js'
import { deepProblems, HEX_64, ID, isObj, matches, signedDocumentProblems, type Obj } from './signed-shape.js'
import { timeOf } from './stamp.js'
import { INVITATION_BOX_BYTES, INVITATION_RELAY_CHARS, INVITATION_TITLE_CHARS, INVITATION_WRAPS, type InboxInvitationBody } from './types/inbox.js'
import { JOINERS, NOT_SHOWN, WHITE } from './unicode-classes.js'

/** Standard base64 with its padding, as bytes travel. A box is small, so the length of fours is checked beside it. */
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** The box of a wrap, which is 92 bytes: 123 characters of standard base64 and one `=`. */
export const WRAP_BOX = /^[A-Za-z0-9+/]{123}=$/

/**
 * What is wrong with an invitation's `wraps`: a list of at least one `{ to, box }`, each for a
 * key of its own, one of them for the person the invitation is for. Whether a key is a
 * computer of that person's is the sender's to know, and nothing a reader can check.
 */
function wrapProblems(body: Obj, out: string[]): void {
  const wraps = body['wraps']
  if (!Array.isArray(wraps) || wraps.length === 0) {
    out.push('invitation.wraps is not a list of at least one wrap')
    return
  }
  const keys = new Set<unknown>()
  for (const [at, wrap] of (wraps as unknown[]).entries()) {
    const to: unknown = isObj(wrap) ? wrap['to'] : undefined
    if (!matches(to, HEX_64)) out.push(`invitation.wraps[${at}].to is not 64 lowercase hex characters`)
    else if (keys.has(to)) out.push(`invitation.wraps[${at}].to is the key of an earlier wrap`)
    keys.add(to)
    if (!isObj(wrap) || !matches(wrap['box'], WRAP_BOX)) out.push(`invitation.wraps[${at}].box is not base64 of 92 bytes`)
  }
  if (!keys.has(body['to'])) out.push('invitation.wraps holds no wrap for invitation.to')
}

/**
 * What is wrong with `value` as an invitation for an inbox; empty when its shape is one. No
 * signature is checked, and the size of the box and the number of wraps are `invitationFits`'s
 * to judge, since an instance answers them with a reason of their own.
 */
export function inboxInvitationProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'invitation', what: 'invitation', grant: false }, (body, out) => {
    for (const name of ['to', 'from', 'room']) {
      if (!matches(body[name], HEX_64)) out.push(`invitation.${name} is not 64 lowercase hex characters`)
    }
    if (!matches(body['handle'], HANDLE_NAME)) out.push('invitation.handle is not 3 to 32 lowercase letters, digits and single hyphens between them')
    if (!matches(body['domain'], DOMAIN)) out.push('invitation.domain is not a domain such as aleph.example')
    const sealed = body['sealed']
    if (typeof sealed !== 'string' || sealed.length % 4 !== 0 || !BASE64.test(sealed)) out.push('invitation.sealed is not base64 with its padding')
    wrapProblems(body, out)
    if (timeOf(body['sent_at']) === null) out.push('invitation.sent_at is not a time such as 2026-12-23T10:15:00Z')
  })
}

/**
 * Whether an invitation whose shape passed is of a size an inbox takes: its sealed box, in
 * base64 with its padding, is at most `INVITATION_BOX_BYTES` once decoded, and it holds at most
 * `INVITATION_WRAPS` wraps. A wrap's box has one size, which the shape holds it to.
 */
export function invitationFits({ sealed, wraps }: Pick<InboxInvitationBody, 'sealed' | 'wraps'>): boolean {
  const padding = sealed.endsWith('==') ? 2 : sealed.endsWith('=') ? 1 : 0
  return (sealed.length / 4) * 3 - padding <= INVITATION_BOX_BYTES && wraps.length <= INVITATION_WRAPS
}

/**
 * What is wrong with `value` as what an invitation's box holds; empty when its shape is that.
 * The title is held to be text alone: a reader cleans and cuts it (`invitationTitle`) and never
 * refuses an invitation for its length. The card is held to be an object: its own check, its
 * name's 64 characters among its rules, is `@aleph/identity`'s to run.
 */
export function invitationContentProblems(value: unknown): string[] {
  if (!isObj(value)) return ['the invitation’s content is not an object']
  const out: string[] = []
  if (value['v'] !== 1) out.push('v is not 1')
  const relay = value['relay']
  if (typeof relay !== 'string' || relay.length > INVITATION_RELAY_CHARS || !isRelayUrl(relay)) {
    out.push(`relay is not a relay's address the app connects to, of at most ${INVITATION_RELAY_CHARS} characters`)
  }
  if (!matches(value['node'], ID)) out.push("node is not a block's id")
  if (value['role'] !== 'edit' && value['role'] !== 'view') out.push('role is not one of edit, view')
  if (typeof value['title'] !== 'string') out.push('title is not a string')
  if (!isObj(value['card'])) out.push('card is not an object')
  deepProblems(value, '', out, 'the invitation’s content')
  return [...new Set(out)]
}

/** A control or format character, or a line or paragraph separator, that is neither white space nor one of the two joiners. */
const HIDDEN = new RegExp(`(?![${JOINERS}${WHITE}])[${NOT_SHOWN}]`, 'gu')
const WHITE_RUN = new RegExp(`[${WHITE}]+`, 'gu')

/**
 * A node's title as an invitation shows it: plain text on one line, of at most
 * `INVITATION_TITLE_CHARS` code points. The steps run in this order:
 * 1. every control character, format character, line separator and paragraph separator that
 *    isn't white space is taken out, the two joiners kept, which takes out the marks that
 *    reverse the reading direction;
 * 2. each run of white space, line breaks among them, becomes one space;
 * 3. a space at the start and one at the end go;
 * 4. of more than `INVITATION_TITLE_CHARS` code points the first ones stay, a space at their
 *    end goes, and `cut` says there were more.
 * The order matters: a hidden character between two spaces leaves one space. The categories
 * are Unicode 17.0's, as for a name. The sender's Aleph applies it before it seals a title, and
 * the reader's applies it again to whatever the box holds, since a sender can seal anything.
 */
export function invitationTitle(text: string): { title: string; cut: boolean } {
  // Counted in code points, as the rule is written and as a name is: `Array.from` walks a string by code point.
  const clean = Array.from(text.replace(HIDDEN, '').replace(WHITE_RUN, ' ').trim())
  if (clean.length <= INVITATION_TITLE_CHARS) return { title: clean.join(''), cut: false }
  return { title: clean.slice(0, INVITATION_TITLE_CHARS).join('').trimEnd(), cut: true }
}
