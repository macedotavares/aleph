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

import { UNTITLED_SEARCH_LABEL, isImageFileName, unescapeOrgLabel } from '@aleph/shared'
import { isLinkifiableTld } from './tlds.js'
import { IS_MAC } from './keys.js'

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

export function hasLinks(content: string): boolean {
  return content.includes('[[id:') || content.includes('[[file:')
}

interface LinkToken {
  type: 'link'
  id: string
  label: string
}

/** `[[file:assets/…][label]]` — an attachment (docs/plans/attachments.md). */
interface FileToken {
  type: 'file'
  path: string
  label: string
}

interface TextToken {
  type: 'text'
  value: string
}

type Token = LinkToken | FileToken | TextToken

// Walk content and split into a flat list of top-level tokens. A link's
// label is recursively flattened to plain text — nested inner links lose
// their styling, since the outer link already represents the reference.
function tokenize(content: string): Token[] {
  const out: Token[] = []
  let i = 0
  let textStart = 0

  while (i < content.length) {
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
    if (textStart < i) out.push({ type: 'text', value: content.slice(textStart, i) })
    const target = content.slice(i + headLen, idEnd)
    const rawLabel = content.slice(labelStart, j)
    const label = unescapeOrgLabel(flattenLabel(rawLabel))
    out.push(isId ? { type: 'link', id: target, label } : { type: 'file', path: target, label })
    i = j + 2
    textStart = i
  }

  if (textStart < content.length) out.push({ type: 'text', value: content.slice(textStart) })
  return out
}

function flattenLabel(content: string): string {
  return tokenize(content).map((t) => (t.type === 'text' ? t.value : t.label)).join('')
}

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
 * A block's title as plain text, for surfaces that name a block (crumbs,
 * link labels). A search node with no title of its own is named
 * `UNTITLED_SEARCH_LABEL`; every other block reads as its content.
 */
export function blockTitleText(block: { content: string; kind?: string | null }): string {
  const text = flattenLabel(block.content)
  return block.kind === 'search' && text.trim() === '' ? UNTITLED_SEARCH_LABEL : text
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
  return tokenize(content)
    .map((t) => {
      if (t.type === 'text') return linkifyTextToHtml(t.value)
      if (t.type === 'file') return fileChipHtml(t.path, t.label)
      return `<span class="inline-link" contenteditable="false" data-link-id="${escapeHtml(t.id)}">${escapeHtml(t.label)}</span>`
    })
    .join('')
}

/** The URL an attachment's bytes are served at (electron/main/index.ts:
 * the `aleph-asset:` handler, scoped to the open workspace's `assets/`). */
export function assetUrl(relPath: string): string {
  return `aleph-asset://workspace/${relPath.split('/').map(encodeURIComponent).join('/')}`
}

/** An attachment drawn in text: a chip with the file's name, and a small
 * thumbnail when it is an image (docs/plans/attachments.md). Atomic in the
 * editor, as a pill is. */
export function fileChipHtml(path: string, label: string): string {
  const thumb = isImageFileName(path)
    ? `<img class="file-chip-thumb" src="${escapeHtml(assetUrl(path))}" alt="" draggable="false">`
    : ''
  return `<span class="file-chip" contenteditable="false" data-file-path="${escapeHtml(path)}">${thumb}<span class="file-chip-label">${escapeHtml(label)}</span></span>`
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
