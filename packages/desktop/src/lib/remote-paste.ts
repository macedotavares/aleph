// A text pasted or typed alone that names another person's node, and the row's
// text once the main process has read it (docs/plans/n5-remote-nodes.md, 4.1):
// a page address or a reference's address lands as a web link, which then
// points at the reference; the typed form lands as words, which then become
// the reference's link. A reference to one of the reader's own live nodes
// becomes an ordinary link to that node (D21). Pure functions, which the
// paste, the `@` list and "Read as a node" share.

import {
  formatOrgLink,
  formatOrgWebLink,
  linkSpans,
  NAME_MOST,
  parsePageAddress,
  parseReferenceAddress,
  parseTypedReference,
  readWebLinkAt,
  referenceAddress,
  remoteText,
  withReferenceAddress,
  type RemoteResolved,
} from '@aleph/shared'

/** What a resolved text gives the row: the reference, the node's name and, for the reader's own node, its block id. */
type Resolved = Pick<Extract<RemoteResolved, { ok: true }>, 'reference' | 'name' | 'own'>

/** Whether `text`, pasted or typed alone, may name another person's node: a page address, a reference's address or the typed form. */
export function mayNameNode(text: string): boolean {
  return parsePageAddress(text) !== null || parseReferenceAddress(text) !== null || parseTypedReference(text) !== null
}

/** Where the `nth` time `text` stands in `content`, counted from 1; -1 when it stands there fewer times. */
function nthIndex(content: string, text: string, nth: number): number {
  let at = -1
  for (let seen = 0; seen < nth; seen++) {
    at = content.indexOf(text, at + 1)
    if (at < 0) return -1
  }
  return at
}

/** `content` with each Org web link to `from` made a link to the reader's own node `id`, labelled `name` when the label was the address itself. */
function withOwnLink(content: string, from: string, id: string, name: string): string {
  let out = ''
  let copied = 0
  for (const [start, end] of linkSpans(content)) {
    const web = content.startsWith('[[', start) ? readWebLinkAt(content, start) : null
    if (web?.href !== from || web.end !== end) continue
    out += content.slice(copied, start) + formatOrgLink(id, web.label === null || web.label === from ? name : web.label)
    copied = end
  }
  return out + content.slice(copied)
}

/**
 * `content` with the pasted or typed `text` made the reference `resolved`
 * names. An address is a web link by now, which points at the reference, its
 * label the node's name when the label was the address itself and kept
 * otherwise (pasted over selected text). The typed form is words by now: its
 * `nth` time in the text (counted from 1) becomes the reference's link,
 * named with the node's name. Content that holds neither comes back as it is.
 */
export function withResolvedText(content: string, text: string, resolved: Resolved, nth = 1): string {
  const name = remoteText(resolved.name, NAME_MOST)
  if (parseTypedReference(text) !== null) {
    const at = nthIndex(content, text, nth)
    if (at < 0) return content
    const link = resolved.own === null ? formatOrgWebLink(referenceAddress(resolved.reference), name) : formatOrgLink(resolved.own, name)
    return content.slice(0, at) + link + content.slice(at + text.length)
  }
  return resolved.own === null ? withReferenceAddress(content, text, resolved.reference, name) : withOwnLink(content, text, resolved.own, name)
}
