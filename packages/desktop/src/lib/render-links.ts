// ---------------------------------------------------------------------------
// Inline link rendering helpers (shared by OutlineItem and HoistTitle)
//
// Org links use the form `[[id:UUID][LABEL]]`. LABEL may itself contain
// nested links — this happens when a block whose own content already
// includes a link gets referenced via `[[id:UUID][copied-content]]`. The
// helpers in this module handle that nesting by tracking bracket depth
// rather than relying on a non-greedy regex that breaks on nested `]]`.
// ---------------------------------------------------------------------------

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

import {
  UNTITLED_SEARCH_LABEL,
  UNTITLED_TRAIL_LABEL,
  codeTitle,
  emphasisKey,
  figureKindOf,
  formatOrgFileLink,
  readStyled,
  readWebLinkAt,
  unescapeOrgLabel,
  writeInline,
  type Emphasis,
  type InlinePiece,
  type InlineSegment,
  type OrgCodeMark,
  dateBlockLabel,
} from '@aleph/shared'
import { isLinkifiableTld } from './tlds.js'
import { IS_MAC } from './keys.js'
import { fileNodeOf } from './file-nodes.js'
import { isClipping } from './clipping-ids.js'
import { pdfChipThumb } from './chip-thumbs.js'

/** A URL link's tooltip: a plain click edits it, so say how it opens. */
export const AUTO_LINK_HINT = IS_MAC ? '⌘-click to open' : 'Ctrl-click to open'

// URL detection runs in three branches (tried in regex-alternative order
// — leftmost wins, lastIndex advances past the consumed text):
//   1. Scheme URLs:   `https?://...`
//   2. www-prefixed:  `www.foo.bar/...`  — bare prefix is the signal.
//   3. Bare domains:  `foo.com/...`      — TLD captured generically and
//                                          validated against `tlds.ts`
//                                          so filenames don't false-positive.
//
// `(?<!@)` excludes the right-hand side of an email (`user@foo.com`).
// Trailing sentence punctuation `.,;:!?)]}'"\`` is stripped from the match
// — `see foo.com.` opens `https://foo.com`.
const URL_TAIL = '(?::\\d+)?(?:[/?#][^\\s<>"\'`\\[\\]{}|\\\\^]*)?'
const URL_RE = new RegExp(
  // 1. https?://...
  `\\bhttps?:\\/\\/[^\\s<>"'\`\\[\\]{}|\\\\^]+` +
    '|' +
    // 2. www.<host>...
    `\\bwww\\.[\\w-]+(?:\\.[\\w-]+)+${URL_TAIL}` +
    '|' +
    // 3. <host>.<tld>... — TLD captured as group 1, then validated in JS.
    `(?<!@)\\b(?:[\\w-]+\\.)+([a-z]{2,24})\\b${URL_TAIL}`,
  'gi',
)
const TRAILING_PUNCT_RE = /[.,;:!?)\]}'"`]+$/

/** Trim trailing sentence punctuation that the URL regex greedily captured. */
function trimUrlTail(match: string): string {
  return match.replace(TRAILING_PUNCT_RE, '')
}

/** True if the match is a real URL we should linkify. The regex's
 * bare-domain branch is intentionally permissive (any 2-24 char alpha
 * TLD) — this filter rejects non-TLD captures so `app.py`/`README.md`
 * stay plain text. */
function isValidUrlMatch(match: RegExpExecArray): boolean {
  // Branches 1 & 2 don't populate group 1 — they're always valid URLs.
  const tldFromBareBranch = match[1]
  if (tldFromBareBranch === undefined) return true
  return isLinkifiableTld(tldFromBareBranch)
}

/** Normalize an auto-detected URL into something `open_url` (http(s)-only)
 * can accept. Prepends `https://` when the match lacked a scheme. */
export function normalizeAutoLinkUrl(raw: string): string {
  const trimmed = raw.trim()
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

/**
 * The address `text` is when it is one web address and nothing else, as a
 * click opens it (`https://` added when it has no scheme), or null. A paste
 * of one over selected text links the text to it.
 */
export function asWebAddress(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '' || /\s/u.test(trimmed)) return null
  const segments = splitUrlSegments(trimmed)
  if (segments.length !== 1 || segments[0]!.kind !== 'url' || segments[0]!.value !== trimmed) return null
  return normalizeAutoLinkUrl(trimmed)
}

/** Return [{ kind: 'text', value } | { kind: 'url', value }] segments of a
 * plain-text string. URLs are not HTML-escaped; callers must escape them. */
export function splitUrlSegments(text: string): Array<{ kind: 'text' | 'url'; value: string }> {
  const out: Array<{ kind: 'text' | 'url'; value: string }> = []
  URL_RE.lastIndex = 0
  let last = 0
  let m: RegExpExecArray | null
  while ((m = URL_RE.exec(text)) !== null) {
    if (!isValidUrlMatch(m)) {
      // Bare-domain branch matched a non-TLD (e.g., `app.py`). Skip the
      // match but only advance by 1 — a real URL might start mid-token.
      if (URL_RE.lastIndex === m.index) URL_RE.lastIndex = m.index + 1
      continue
    }
    const url = trimUrlTail(m[0])
    if (url.length === 0) continue
    const matchEnd = m.index + url.length
    if (m.index > last) out.push({ kind: 'text', value: text.slice(last, m.index) })
    out.push({ kind: 'url', value: url })
    last = matchEnd
    URL_RE.lastIndex = matchEnd
  }
  if (last < text.length) out.push({ kind: 'text', value: text.slice(last) })
  return out
}

/** Render a plain-text string as HTML, wrapping http(s) URLs in
 * `<span class="auto-link">`. Non-URL text is HTML-escaped. */
export function linkifyTextToHtml(text: string): string {
  return splitUrlSegments(text)
    .map((seg) =>
      seg.kind === 'url'
        ? `<span class="auto-link" title="${escapeHtml(AUTO_LINK_HINT)}">${escapeHtml(seg.value)}</span>`
        : escapeHtml(seg.value),
    )
    .join('')
}

/** Whether `text` holds a web link in its Org form: a paste of one lands live. */
export function hasWebLink(text: string): boolean {
  for (let i = text.indexOf('[[http'); i >= 0; i = text.indexOf('[[http', i + 1)) {
    if (readWebLinkAt(text, i) !== null) return true
  }
  return false
}

export function hasLinks(content: string): boolean {
  return content.includes('[[id:') || content.includes('[[file:')
}

interface LinkToken {
  type: 'link'
  id: string
  label: string
  /** The link as written, for a writer that puts it back. */
  raw: string
  em: Emphasis[]
}

/** `[[file:assets/…][label]]` — an attachment (docs/plans/attachments.md). */
interface FileToken {
  type: 'file'
  path: string
  label: string
  raw: string
  em: Emphasis[]
}

/** `[[https://…][label]]`, a web link with a label, or `[[https://…]]`, whose label is its address. */
interface WebToken {
  type: 'web'
  href: string
  label: string
  raw: string
  em: Emphasis[]
}

interface TextToken {
  type: 'text'
  value: string
  em: Emphasis[]
}

/** Inline code (C2, docs/plans/code-and-type.md): `~code~` in the file. */
interface CodeToken {
  type: 'code'
  value: string
  mark: OrgCodeMark
  em: Emphasis[]
}

type Token = LinkToken | FileToken | WebToken | TextToken | CodeToken
type LinkLike = Omit<LinkToken, 'em'> | Omit<FileToken, 'em'> | Omit<WebToken, 'em'>

// Walk content and split into a flat list of top-level tokens. A link's
// label is recursively flattened to plain text — nested inner links lose
// their styling, since the outer link already represents the reference.
// The text around the links is read for inline code and emphasis, the links
// kept whole, as Org reads it (`readStyled`): an emphasis can hold a link
// (E1, docs/plans/inline-emphasis.md).
function tokenize(content: string): Token[] {
  const segments: InlineSegment[] = []
  const links: LinkLike[] = []
  let i = 0
  let textStart = 0
  const pushText = (from: number, to: number) => {
    segments.push({ kind: 'text', text: content.slice(from, to) })
  }

  while (i < content.length) {
    const web = content.startsWith('[[http', i) ? readWebLinkAt(content, i) : null
    if (web !== null) {
      if (textStart < i) pushText(textStart, i)
      const raw = content.slice(i, web.end)
      links[segments.length] = { type: 'web', href: web.href, label: web.label ?? web.href, raw }
      segments.push({ kind: 'atom', text: raw })
      i = web.end
      textStart = i
      continue
    }
    const isId = content.startsWith('[[id:', i)
    const isFile = !isId && content.startsWith('[[file:', i)
    if (!isId && !isFile) {
      i++
      continue
    }
    const headLen = isId ? 5 : 7
    // Find end of the target — the first single `]` after the scheme.
    // Neither a UUID nor an assets path contains `]`, so this is unambiguous.
    const idEnd = content.indexOf(']', i + headLen)
    if (idEnd < 0 || content[idEnd + 1] !== '[') {
      i++
      continue
    }
    // Walk the label, counting nested links so the closing `]]` we accept
    // actually closes the outer link.
    const labelStart = idEnd + 2
    let depth = 1
    let j = labelStart
    while (j < content.length) {
      if (content.startsWith('[[id:', j) || content.startsWith('[[file:', j)) {
        depth++
        j += 5
      } else if (content[j] === ']' && content[j + 1] === ']') {
        if (depth === 1) break
        depth--
        j += 2
      } else {
        j++
      }
    }
    if (j >= content.length) {
      // Unbalanced — give up and treat from `i` as plain text.
      i++
      continue
    }
    if (textStart < i) pushText(textStart, i)
    const target = content.slice(i + headLen, idEnd)
    const rawLabel = content.slice(labelStart, j)
    const label = unescapeOrgLabel(flattenLabel(rawLabel))
    const raw = content.slice(i, j + 2)
    links[segments.length] = isId ? { type: 'link', id: target, label, raw } : { type: 'file', path: target, label, raw }
    segments.push({ kind: 'atom', text: raw })
    i = j + 2
    textStart = i
  }

  if (textStart < content.length) pushText(textStart, content.length)
  return readStyled(segments).map((p): Token => {
    if (p.kind === 'atom') return { ...links[p.index]!, em: p.em }
    if (p.kind === 'code') return { type: 'code', value: p.text, mark: p.mark, em: p.em }
    return { type: 'text', value: p.text, em: p.em }
  })
}

/**
 * What a row's content holds, in order: text, inline code, and links, each
 * with its emphasis (E1), empty for none.
 */
export type LinkPiece =
  | { kind: 'text'; text: string; em: Emphasis[] }
  | { kind: 'code'; text: string; mark: OrgCodeMark; em: Emphasis[] }
  | { kind: 'link'; id: string; label: string; em: Emphasis[] }
  | { kind: 'file'; path: string; label: string; em: Emphasis[] }
  | { kind: 'web'; href: string; label: string; em: Emphasis[] }

/**
 * `content` as pieces, read the one way every renderer reads a row's links:
 * the editor's first paint and its writes, the static renderers, and plain
 * text. A label holding a link reads flattened, so the outer link is the
 * one pill.
 */
export function linkPieces(content: string): LinkPiece[] {
  return tokenize(content).map((t): LinkPiece => {
    if (t.type === 'text') return { kind: 'text', text: t.value, em: t.em }
    if (t.type === 'code') return { kind: 'code', text: t.value, mark: t.mark, em: t.em }
    if (t.type === 'file') return { kind: 'file', path: t.path, label: t.label, em: t.em }
    if (t.type === 'web') return { kind: 'web', href: t.href, label: t.label, em: t.em }
    return { kind: 'link', id: t.id, label: t.label, em: t.em }
  })
}

function flattenLabel(content: string): string {
  // Content with a line break is a code block's (C3): it goes by its first
  // line with text, as written, since code holds no links.
  if (content.includes('\n')) return codeTitle(content)
  return tokenize(content).map((t) => (t.type === 'text' || t.type === 'code' ? t.value : t.label)).join('')
}

/** The pieces a writer needs: text, code, and each link as written, with their emphasis. */
export function contentPieces(content: string): InlinePiece[] {
  return tokenize(content).map((t): InlinePiece =>
    t.type === 'text'
      ? { kind: 'text', text: t.value, em: t.em }
      : t.type === 'code'
        ? { kind: 'code', text: t.value, mark: t.mark, em: t.em }
        : { kind: 'raw', text: t.raw, em: t.em },
  )
}

/**
 * Two rows' text as one, for a merge or a paste. Plain concatenation can
 * undo a code span at the seam: `~a~` followed by `b` is text in Org, so the
 * pieces are written again together (`writeInline`).
 */
export function joinContent(...contents: string[]): string {
  return writeInline(contents.flatMap(contentPieces))
}

// Typed or pasted text as a row's content lives in @aleph/shared, where a
// paste of rows in the main process reads it too.
export { backtickPieces, textToContent } from '@aleph/shared'

/** The `[[file:…]]` attachments named in `content`, in order. */
export function fileLinksIn(content: string): Array<{ path: string; label: string }> {
  return tokenize(content).flatMap((t) => (t.type === 'file' ? [{ path: t.path, label: t.label }] : []))
}

/**
 * `content` with its first `[[file:PATH][…]]` link removed — the figure's
 * Delete (A2, docs/plans/attachments.md). The bytes stay; only the link
 * goes. Doubled spaces the removal leaves are folded, ends trimmed.
 */
export function removeFileLink(content: string, path: string): string {
  const head = `[[file:${path}][`
  const start = content.indexOf(head)
  if (start < 0) return content
  let depth = 1
  let j = start + head.length
  while (j < content.length) {
    if (content.startsWith('[[id:', j) || content.startsWith('[[file:', j)) {
      depth++
      j += 5
    } else if (content[j] === ']' && content[j + 1] === ']') {
      if (depth === 1) break
      depth--
      j += 2
    } else {
      j++
    }
  }
  if (j >= content.length) return content
  return (content.slice(0, start) + content.slice(j + 2)).replace(/  +/g, ' ').trim()
}

/** If content is exactly one `[[file:…]]` link and nothing else, its path
 * and label. A sole image's figure opens by default under its chip (A2,
 * docs/plans/attachments.md). */
export function parseSoleFileLink(content: string): { path: string; label: string } | null {
  const tokens = tokenize(content.trim())
  if (tokens.length !== 1) return null
  const only = tokens[0]!
  return only.type === 'file' ? { path: only.path, label: only.label } : null
}

/** Replace [[id:uuid][label]] with just the label (plain text, for breadcrumbs etc.). */
export function contentToPlainText(content: string): string {
  return flattenLabel(content)
}

/**
 * The text the editor shows for `content`, character for character: what
 * caret offsets count. Inline code keeps its two hidden backticks
 * (`inlineCodeHtml`), which `contentToPlainText` leaves out.
 */
export function contentToVisibleText(content: string): string {
  return tokenize(content)
    .map((t) => (t.type === 'text' ? t.value : t.type === 'code' ? `\`${t.value}\`` : t.label))
    .join('')
}

/**
 * A block's title as plain text, for surfaces that name a block (crumbs,
 * link labels). A search node or a trail with no title of its own is named
 * by its kind (`untitledLabel`); every other block reads as its content.
 */
export function blockTitleText(block: { content: string; kind?: string | null }): string {
  if (block.kind === 'code') return codeTitle(block.content)
  // A Date value's own block (DT1) reads as the cell shows it.
  const date = dateBlockLabel(block.content)
  if (date !== null) return date
  const text = flattenLabel(block.content)
  const untitled = untitledLabel(block.kind)
  return untitled !== undefined && text.trim() === '' ? untitled : text
}

/** What an empty title reads as for a kind that names itself: a search node's, a trail's. */
export function untitledLabel(kind: string | null | undefined): string | undefined {
  if (kind === 'search') return UNTITLED_SEARCH_LABEL
  if (kind === 'trail') return UNTITLED_TRAIL_LABEL
  return undefined
}

/** If content is exactly one org link and nothing else, return its id and label. */
export function parseSoleLink(content: string): { id: string; label: string } | null {
  const trimmed = content.trim()
  const tokens = tokenize(trimmed)
  if (tokens.length !== 1) return null
  const only = tokens[0]!
  if (only.type !== 'link') return null
  return { id: only.id, label: only.label }
}

/** Replace [[id:uuid][label]] with styled spans. Plain-text segments
 * additionally have http(s) URLs wrapped as `<span class="auto-link">`. */
export function renderLinksHTML(content: string): string {
  return emphasisRuns(tokenize(content), (t) => {
    if (t.type === 'text') return linkifyTextToHtml(t.value)
    if (t.type === 'code') return inlineCodeHtml(t.value, t.mark)
    if (t.type === 'file') return fileChipHtml(t.path, t.label)
    if (t.type === 'web') return webLinkHtml(t.href, t.label, false)
    return linkHtml(t.id, t.label)
  })
}

/** A web link's tooltip: its address, and how it opens. */
export function webLinkHint(href: string): string {
  return `${href}\n${AUTO_LINK_HINT}`
}

/** The zero-width space that ends a web link's label in the editor. */
export const WEB_LINK_END = '\u200b'

/**
 * A web link drawn: its label, in the look of a bare address, its address
 * kept for a ⌘-click. In the editor it is an `<a>`, text the caret moves
 * through, since Chromium keeps typing at either edge of one outside it, as
 * Notion does (your answer, 2026-10-14); a plain click there never follows
 * it. Read-only surfaces draw a span, which a click can't follow.
 */
export function webLinkHtml(href: string, label: string, editor: boolean): string {
  const attrs = `class="web-link" data-href="${escapeHtml(href)}" title="${escapeHtml(webLinkHint(href))}"`
  // In the editor the label ends in a zero-width space (`WEB_LINK_END`), so
  // its end is two places, as the mark after it shows (your answer,
  // 2026-10-17): before the space, typing goes on with the label, since
  // Chromium moves typing out of an `<a>` only at its very end; after it,
  // past the link, typing lands beside. A save drops it.
  return editor
    ? `<a ${attrs} href="${escapeHtml(href)}" draggable="false">${escapeHtml(label)}${WEB_LINK_END}</a>`
    : `<span ${attrs}>${escapeHtml(label)}</span>`
}

/**
 * Inline emphasis drawn (E1, docs/plans/inline-emphasis.md): each run of
 * neighbours with the same styles in one `span.em`, its styles as classes
 * (`em-bold`, `em-italic`, `em-underline`, `em-strike`). No markers: they
 * are the file's.
 */
export function emphasisHtml(em: readonly Emphasis[], inner: string): string {
  if (em.length === 0) return inner
  return `<span class="em ${em.map((e) => `em-${e}`).join(' ')}" data-em="${em.join(' ')}">${inner}</span>`
}

/** `items` drawn by `draw`, neighbours with the same styles in one run. */
export function emphasisRuns<T extends { em: Emphasis[] }>(items: readonly T[], draw: (item: T) => string): string {
  let html = ''
  let k = 0
  while (k < items.length) {
    const key = emphasisKey(items[k]!.em)
    let inner = ''
    let end = k
    while (end < items.length && emphasisKey(items[end]!.em) === key) inner += draw(items[end++]!)
    html += emphasisHtml(items[k]!.em, inner)
    k = end
  }
  return html
}

/**
 * One `[[id:…]]` link as drawn: a pill, or, when it names a file node, that
 * file's chip, carrying the link's id so it is written back as the link
 * (docs/plans/clones-pills-links.md).
 */
export function linkHtml(id: string, label: string): string {
  const node = fileNodeOf(id)
  if (node !== undefined) return fileChipHtml(node.path, node.label, id)
  const clipping = isClipping(id) ? ' data-clipping=""' : ''
  return `<span class="inline-link" contenteditable="false" data-link-id="${escapeHtml(id)}"${clipping}>${escapeHtml(label)}</span>`
}

/**
 * `content` with each mention of a file node read as that node's file link:
 * what a row's figures are drawn from, so a mention of an image shows the
 * image as every other place of it does. Read only: it is never written.
 */
export function withFileNodes(content: string): string {
  if (!content.includes('[[id:')) return content
  let changed = false
  const pieces = contentPieces(content).map((p): InlinePiece => {
    if (p.kind !== 'raw' || !p.text.startsWith('[[id:')) return p
    const node = fileNodeOf(p.text.slice(5, p.text.indexOf(']')))
    if (node === undefined) return p
    changed = true
    return { kind: 'raw', text: formatOrgFileLink(node.path, node.label), em: p.em ?? [] }
  })
  return changed ? writeInline(pieces) : content
}

/**
 * `content` with its first attachment of the file at `path` taken out: a
 * `[[file:…]]` link, or a mention of a file node holding that file. The
 * figure's Delete, on the text as stored.
 */
export function removeAttachmentLink(content: string, path: string): string {
  if (content.includes(`[[file:${path}][`)) return removeFileLink(content, path)
  const pieces = contentPieces(content)
  const at = pieces.findIndex(
    (p) => p.kind === 'raw' && p.text.startsWith('[[id:') && fileNodeOf(p.text.slice(5, p.text.indexOf(']')))?.path === path,
  )
  if (at < 0) return content
  return writeInline(pieces.filter((_, i) => i !== at)).replace(/  +/g, ' ').trim()
}

/**
 * Inline code drawn in text (C2, docs/plans/code-and-type.md): the code
 * between two backticks, hidden. The backticks are real characters, drawn
 * transparent and narrowed to the code's side padding (`.code-mark`), so a
 * caret stops inside and outside each edge, and a copy holds them.
 * `data-mark` keeps Org's `=verbatim=` for the writer.
 */
export function inlineCodeHtml(text: string, mark: OrgCodeMark): string {
  const attr = mark === '=' ? ' data-mark="="' : ''
  return `<code class="inline-code"${attr}><span class="code-mark">\`</span>${escapeHtml(text)}<span class="code-mark">\`</span></code>`
}

/** The URL an attachment's bytes are served at (electron/main/index.ts:
 * the `aleph-asset:` handler, scoped to the open workspace's `assets/`). */
export function assetUrl(relPath: string): string {
  return `aleph-asset://workspace/${relPath.split('/').map(encodeURIComponent).join('/')}`
}

/**
 * What a chip starts with (TASKS.md, Outliner, your answers of 2026-10-18):
 * an image's own picture; a PDF's first page, its mark until that is drawn
 * (`lib/chip-thumbs.ts`); a video's first frame with a play mark on it; and
 * for audio and every other file, a solid mark of its kind in the
 * thumbnail's place. None holds text, so the chip's text stays its label.
 */
function chipLead(path: string): string {
  const url = escapeHtml(assetUrl(path))
  switch (figureKindOf(path)) {
    case 'image':
      return `<img class="file-chip-thumb" src="${url}" alt="" draggable="false">`
    case 'pdf': {
      const page = pdfChipThumb(path, assetUrl(path))
      const style = page === null ? '' : ` style="background-image: url(&quot;${page}&quot;)"`
      return `<span class="file-chip-thumb file-chip-thumb--pdf" data-thumb-for="${escapeHtml(path)}"${style}></span>`
    }
    case 'video':
      // `#t=` shows that frame where the video would show a black one.
      return `<span class="file-chip-thumb file-chip-thumb--video"><video src="${url}#t=0.1" muted preload="metadata" tabindex="-1"></video></span>`
    case 'audio':
      return '<span class="file-chip-mark file-chip-mark--audio"></span>'
    default:
      return '<span class="file-chip-mark file-chip-mark--file"></span>'
  }
}

/** An attachment drawn in text: a chip with the file's name, and a small
 * thumbnail when it is an image (docs/plans/attachments.md). Atomic in the
 * editor, as a pill is. */
export function fileChipHtml(path: string, label: string, linkId?: string): string {
  const thumb = chipLead(path)
  // A mention of a file node is the node's chip, and keeps the link's id.
  const link = linkId === undefined ? '' : ` data-link-id="${escapeHtml(linkId)}"`
  return `<span class="file-chip" contenteditable="false" data-file-path="${escapeHtml(path)}"${link}>${thumb}<span class="file-chip-label">${escapeHtml(label)}</span></span>`
}

/**
 * The content a wrapper block gets when the user types a character on a pill.
 *
 * Typing beside a clone pill reifies it into a wrapper block whose content is
 * the link plus the typed character, with a space between them so the
 * character visually detaches from the pill. The user deletes that space in
 * the rare case they do not want it.
 *
 * The two reify paths differ in what they rebind — an outline row retargets
 * its placement, a property value rebinds its ref — and they agreed on this
 * shape through a pair of comments pointing at each other ("matching the
 * property-value reify" / "mirrors the outline-row path"). One definition,
 * so the space cannot drift on one side only.
 */
export function reifiedPillContent(
  char: string,
  link: string,
  side: 'left' | 'right',
): string {
  return side === 'left' ? `${char} ${link}` : `${link} ${char}`
}
