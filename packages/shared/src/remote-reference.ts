// A reference to another person's published node (docs/plans/n5-remote-nodes.md):
// the address that names it, the forms a paste or a typed text takes, the link
// that keeps it in a row's text, and the cleaning of every text the author
// wrote before it is shown, kept or written (D24, D33, D36). Pure functions,
// read alike by the main process and the window.

import { DOMAIN, HANDLE_NAME } from './instance-format.js'
import { flattenOrgLabel } from './label-reading.js'
import { inlineFormulaSpans, linkSpans } from './link-spans.js'
import { findCodeSpans, type CodeSpan } from './org-code.js'
import { formatOrgWebLink, readWebLinkAt } from './org-web-link.js'
import { originOf } from './published-address.js'
import { NAME_MOST } from './remote-limits.js'
import { contentToPlainText } from './row-text.js'
import { HEX_64, ID } from './signed-shape.js'
import { LinkScan } from './text-scan.js'
import type { PrimitiveType } from './types/block.js'
import type { PublicKeyHex } from './types/identity.js'
import type { RemoteReference } from './types/remote.js'

// --- addresses ---------------------------------------------------------------

/** The address a reference is written as (D6), which a browser opens. */
export function referenceAddress({ domain, author, id }: RemoteReference): string {
  return `${originOf(domain)}/@${author}/${id}`
}

/** The domain, the name after `@` and the id of an address whose path is `/@<name>/<id>`; null for any other text. */
function addressParts(url: string): { domain: string; name: string; id: string } | null {
  // A URL reader drops line breaks and tabs from a text and trims its ends, so a text holding white space is refused here.
  if (/\s/u.test(url)) return null
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    // why: text that isn't a URL is no address.
    return null
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username !== '' || parsed.password !== '') return null
  const [, at, id, ...more] = parsed.pathname.split('/')
  if (at === undefined || id === undefined || more.length > 0 || !at.startsWith('@') || !ID.test(id) || !DOMAIN.test(parsed.host)) return null
  return { domain: parsed.host, name: at.slice(1), id }
}

/** The reference an address holding an author's key names; null for any other text. The query and the fragment are ignored (D5). */
export function parseReferenceAddress(url: string): RemoteReference | null {
  const parts = addressParts(url)
  return parts !== null && HEX_64.test(parts.name) ? { domain: parts.domain, author: parts.name, id: parts.id } : null
}

/** A page address, `/@<handle>/<id>`; null for any other text. A key is longer than a handle may be, so it is never read as one. */
export function parsePageAddress(url: string): { domain: string; handle: string; id: string } | null {
  const parts = addressParts(url)
  return parts !== null && HANDLE_NAME.test(parts.name) ? { domain: parts.domain, handle: parts.name, id: parts.id } : null
}

const TYPED = /^@([^@/]+)@([^@/]+)\/([^/]+)$/u

/** The typed form, `@<handle>@<domain>/<id>`; null for any other text. */
export function parseTypedReference(text: string): { domain: string; handle: string; id: string } | null {
  const [, handle, domain, id] = TYPED.exec(text) ?? []
  // The domain and the id are checked first, so that no `?` or `#` in either can change what the address below reads as.
  if (handle === undefined || domain === undefined || id === undefined || !DOMAIN.test(domain) || !ID.test(id)) return null
  return parsePageAddress(`${originOf(domain)}/@${handle}/${id}`)
}

/** The reference a row is, when its whole text is one Org web link to a reference's address (D7, D8). */
export function soleReference(content: string): RemoteReference | null {
  // Trimmed, as the app reads any row that is one link.
  const text = content.trim()
  if (!text.startsWith('[[http')) return null
  const web = readWebLinkAt(text, 0)
  return web !== null && web.end === text.length ? parseReferenceAddress(web.href) : null
}

const ROW_ID = /^remote:([^/]+)\/([0-9a-f]{64})\/([^/]+)$/u

/** The id of a row drawn for another person's node, which no block of the reader's has (D22). */
export function remoteRowId({ domain, author, id }: RemoteReference): string {
  return `remote:${domain}/${author}/${id}`
}

/** The beginning of every id `remoteRowId` makes. */
const REMOTE_ROW = 'remote:'

/** Whether `id` is of another person's node: one of its rows, or a tag or a property it names. No block of the reader's has it. */
export const isRemoteRowId = (id: string): boolean => id.startsWith(REMOTE_ROW)

/** The id of what an author's nodes name and isn't a node: a tag, or a property of one type, told by its name. No published id holds a `~`. */
export const remoteNamedId = ({ domain, author }: Pick<RemoteReference, 'domain' | 'author'>, kind: 'property' | 'tag', name: string): string =>
  `remote:${domain}/${author}/~${kind}:${encodeURIComponent(name)}`

const NAMED_ID = /^remote:([^/]+)\/([0-9a-f]{64})\/~/u
const PROPERTY_ID = /\/~property:(free|number|date|boolean)%3A/u

/** The author whose nodes name what `remoteNamedId` made `id` for; null for any other id. */
export function parseRemoteNamedId(id: string): Pick<RemoteReference, 'domain' | 'author'> | null {
  const [, domain, author] = NAMED_ID.exec(id) ?? []
  return domain === undefined || author === undefined || !DOMAIN.test(domain) ? null : { domain, author }
}

/** The type of the property an author's nodes name, by the id `remoteNamedId` made for it; null for any other id. */
export function remotePropertyType(id: string): PrimitiveType | null {
  return isRemoteRowId(id) ? ((PROPERTY_ID.exec(id)?.[1] as PrimitiveType | undefined) ?? null) : null
}

/** The id of a part of another person's row that has none of its author's: the words its list ends with (`end`), or its nth value. */
export const remotePartId = (rowId: string, part: 'end' | number): string => `${rowId}.~${String(part)}`

const PART = /\.~[^/]*$/u

/** The row whose part `id` is (`remotePartId`), and any other id as it is. */
export const remotePartOf = (id: string): string => (isRemoteRowId(id) ? id.replace(PART, '') : id)

const PROPERTIES = '/~properties'

/** The list of the properties that the node holding the row `rowId` names, as the reader's own are listed under Properties. */
export const remotePropertiesId = (rowId: string): string => `${rowId}${PROPERTIES}`

/** The row whose node's properties the list `id` holds; null for any other id. */
export const remotePropertiesOf = (id: string): string | null => (isRemoteRowId(id) && id.endsWith(PROPERTIES) ? id.slice(0, -PROPERTIES.length) : null)

/**
 * The first id of another person's node among a call's arguments, one of a
 * list and a read of a list's rows included; null for a call about the
 * reader's own graph. Only what starts as such an id is taken as one, and a
 * text a call carries (`content`, `note`, `text`, `query`, `value`, `label`) never is.
 */
export function remoteIdIn(args: Readonly<Record<string, unknown>> | undefined): string | null {
  for (const [key, value] of Object.entries(args ?? {})) {
    if (TEXTS.has(key)) continue
    const found: unknown = Array.isArray(value) ? value.find((one: unknown) => idOf(one) !== null) : value
    const id = idOf(found)
    if (id !== null) return id
  }
  return null
}

const TEXTS: ReadonlySet<string> = new Set(['content', 'note', 'text', 'query', 'value', 'label'])

/** `value` as an id of another person's node, or the one it names: the parent of a list to read, or a row to copy. */
function idOf(value: unknown): string | null {
  const { parentId, blockId } = typeof value === 'object' && value !== null ? (value as { parentId?: unknown; blockId?: unknown }) : { parentId: value }
  const id = parentId ?? blockId
  return typeof id === 'string' && isRemoteRowId(id) ? id : null
}

/** The reference `remoteRowId` was given; null for any other id. */
export function parseRemoteRowId(rowId: string): RemoteReference | null {
  const [, domain, author, id] = ROW_ID.exec(rowId) ?? []
  if (domain === undefined || author === undefined || id === undefined || !DOMAIN.test(domain) || !ID.test(id)) return null
  return { domain, author, id }
}

// --- the link in a row's text ------------------------------------------------

/** The web link a span of `linkSpans` is: an Org link, or an address typed bare outside code; null for a link of another kind. */
function webLinkOf(content: string, [start, end]: [number, number], code: readonly CodeSpan[]): { href: string; label: string | null } | null {
  if (content.startsWith('[[', start)) return readWebLinkAt(content, start)
  if (code.some((span) => start >= span.start && start < span.end)) return null
  const written = content.slice(start, end)
  return { href: /^www\./iu.test(written) ? `https://${written}` : written, label: null }
}

/**
 * `content` with each web link that `change` answers for written as it answers:
 * the Org links, and the addresses typed bare, which draw as links too. A link
 * inside a formula or inside another link's label is left as it is.
 */
export function withWebLinks(content: string, change: (href: string, label: string | null) => string | null): string {
  const formulas = inlineFormulaSpans(content)
  const code = findCodeSpans(content)
  let out = ''
  let copied = 0
  for (const [start, end] of linkSpans(content)) {
    if (formulas.some(([from, to]) => start >= from && start < to)) continue
    const link = webLinkOf(content, [start, end], code)
    const written = link === null ? null : change(link.href, link.label)
    if (written === null) continue
    out += content.slice(copied, start) + written
    copied = end
  }
  return out + content.slice(copied)
}

/** `content` with each web link to `from` pointing at the reference, labelled `name` when the label was the address itself. */
export function withReferenceAddress(content: string, from: string, reference: RemoteReference, name: string): string {
  const address = referenceAddress(reference)
  const named = remoteText(name, NAME_MOST)
  return withWebLinks(content, (href, label) => (href === from ? formatOrgWebLink(address, label === null || label === href ? named : label) : null))
}

/** `content` with the name of each link to `reference` replaced by `name`, for Update name. */
export function withReferenceName(content: string, reference: RemoteReference, name: string): string {
  const named = remoteText(name, NAME_MOST)
  return withWebLinks(content, (href) => {
    const to = parseReferenceAddress(href)
    const same = to !== null && to.domain === reference.domain && to.author === reference.author && to.id === reference.id
    return same ? formatOrgWebLink(href, named) : null
  })
}

/**
 * The references a row's text links to, each once, in the order first written,
 * so the row can ask for each one's head (docs/plans/n5-remote-nodes.md, 4.6).
 * A text with no `/@` in it answers none at once, which is all a row with no
 * reference pays.
 */
export function referencesIn(content: string): RemoteReference[] {
  if (!content.includes('/@')) return []
  const found = new Map<string, RemoteReference>()
  withWebLinks(content, (href) => {
    const reference = parseReferenceAddress(href)
    if (reference !== null && !found.has(remoteRowId(reference))) found.set(remoteRowId(reference), reference)
    return null
  })
  return [...found.values()]
}

// --- the author's text -------------------------------------------------------

/** Line breaks and tabs, each of which becomes a space, so the words on either side stay apart. */
const LINE_BREAKS = /\r\n|[\n\t\v\f\r\u0085\u2028\u2029]/gu
/** Control characters, and the characters that turn the reading direction over (U+202A to U+202E, U+2066 to U+2069). */
const HIDDEN = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu

/** `text` on one line, with nothing in it that hides or reorders what is read. */
const oneLine = (text: string): string => text.replace(LINE_BREAKS, ' ').replace(HIDDEN, '')

/** `text`'s first `most` characters, counted in code points, and how many it gave. It reads no further than that. */
function firstChars(text: string, most: number): { kept: string; chars: number } {
  let chars = 0
  let end = 0
  for (const point of text) {
    if (chars === most) break
    chars++
    end += point.length
  }
  return { kept: text.slice(0, end), chars }
}

/** `text` cut to `most` characters, with `…` after a cut. */
function cutTo(text: string, most: number): string {
  const { kept } = firstChars(text, most)
  return kept.length < text.length ? `${kept}…` : text
}

/** A text of another person's as one line of at most `most` characters, and `…` when it held more. */
export function remoteText(text: string, most: number): string {
  return cutTo(oneLine(text), most)
}

/** A node's name: the plain words of its text, on one line of at most `NAME_MOST` characters. */
export function remoteName(content: string): string {
  // Cleaned first: a text with a line break reads as a code block's, whose links stay as written.
  return cutTo(contentToPlainText(oneLine(content)).trim(), NAME_MOST)
}

/** A stretch of another person's text made safe: words, or one web link, which a cut never goes into. */
interface Part {
  text: string
  link: boolean
}

/** A link as found in a text, of any kind: a web link's address, or another link's target as written. */
type Found = { end: number; label: string | null } & ({ href: string } | { target: string })

/** The Org link that starts at `i`; null when none does. */
function orgLinkAt(text: string, i: number, scan: LinkScan): Found | null {
  const web = readWebLinkAt(text, i, scan)
  if (web !== null) return { end: web.end, href: web.href, label: web.label }
  const close = scan.bracket(i + 2)
  const inner = scan.next('[', i + 2)
  if (close <= i + 2 || (inner >= 0 && inner < close)) return null
  const target = text.slice(i + 2, close)
  if (text[close + 1] === ']') return { end: close + 2, target, label: null }
  if (text[close + 1] !== '[') return null
  const labelEnd = scan.labelClose(close + 2)
  return labelEnd < 0 ? null : { end: labelEnd + 2, target, label: text.slice(close + 2, labelEnd) }
}

/** `text` with a word joiner inside each `{=`, so that no formula starts in it. */
const noFormula = (text: string): string => text.replaceAll('{=', '{\u2060=')

/** Words that stay words: no formula starts in them, and each `[[` is broken with a zero-width space, so no link does. */
const inert = (text: string): string => noFormula(text).replace(/\[(?=\[)/gu, '[\u200B')

/** A link as another person's text may draw it (D24, D36): a web link or a link to the author's own node, else its words. */
function safeLink(found: Found, domain: string, author: PublicKeyHex): Part {
  if ('href' in found) return { text: formatOrgWebLink(found.href, noFormula(found.label ?? '')), link: true }
  const words = found.label === null ? found.target : flattenOrgLabel(found.label)
  const id = found.target.startsWith('id:') ? found.target.slice(3) : ''
  if (!ID.test(id)) return { text: words, link: false }
  const label = found.label === null ? '' : noFormula(words)
  return { text: formatOrgWebLink(referenceAddress({ domain, author, id }), label), link: true }
}

/** `text` read link by link, as its stretches of words and the links it may keep. */
function safeParts(text: string, domain: string, author: PublicKeyHex): Part[] {
  const scan = new LinkScan(text)
  const parts: Part[] = []
  // The words since the last link that stays, made inert together, so that two stretches can't join into a link or a formula.
  let words = ''
  const endWords = () => {
    if (words !== '') parts.push({ text: inert(words), link: false })
    words = ''
  }
  let at = 0
  for (let i = text.indexOf('[['); i >= 0; ) {
    const found = orgLinkAt(text, i, scan)
    if (found === null) {
      i = text.indexOf('[[', i + 1)
      continue
    }
    words += text.slice(at, i)
    const part = safeLink(found, domain, author)
    if (part.link) {
      endWords()
      parts.push(part)
    } else words += part.text
    at = found.end
    i = text.indexOf('[[', at)
  }
  words += text.slice(at)
  endWords()
  return parts
}

/** `parts` joined and cut to `most` characters. A link goes whole or not at all. */
function cutParts(parts: readonly Part[], most: number): { content: string; cut?: true } {
  let content = ''
  let left = most
  for (const part of parts) {
    const { kept, chars } = firstChars(part.text, left)
    if (kept.length < part.text.length) return { content: `${content}${part.link ? '' : kept}…`, cut: true }
    content += part.text
    left -= chars
  }
  return { content }
}

/**
 * Another person's inline text made safe to draw, on one line of at most `most`
 * characters: a link to the author's own node becomes a reference to it, a web
 * link stays, every other link becomes its words, and no formula starts. `cut`
 * is set when the text held more.
 */
export function remoteContent(content: string, domain: string, author: PublicKeyHex, most: number): { content: string; cut?: true } {
  // Cleaned before its links are read, so that no character taken out afterwards can make a new one.
  return cutParts(safeParts(oneLine(content), domain, author), most)
}
