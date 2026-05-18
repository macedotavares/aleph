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

// http(s) URLs in plain text. Word-boundary on the left; on the right we
// stop at whitespace and the brackets/quotes that would never legitimately
// appear inside a URL. Trailing sentence punctuation (.,;:!?) is trimmed
// after the match — `see https://example.com.` should not include the
// period in the link.
const URL_RE = /\bhttps?:\/\/[^\s<>"'`\[\]{}|\\^]+/g
const TRAILING_PUNCT_RE = /[.,;:!?)\]}'"`]+$/

/** Trim trailing sentence punctuation that the URL regex greedily captured. */
function trimUrlTail(match: string): string {
  return match.replace(TRAILING_PUNCT_RE, '')
}

/** Return [{ kind: 'text', value } | { kind: 'url', value }] segments of a
 * plain-text string. URLs are not HTML-escaped; callers must escape them. */
export function splitUrlSegments(text: string): Array<{ kind: 'text' | 'url'; value: string }> {
  const out: Array<{ kind: 'text' | 'url'; value: string }> = []
  URL_RE.lastIndex = 0
  let last = 0
  let m: RegExpExecArray | null
  while ((m = URL_RE.exec(text)) !== null) {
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
        ? `<span class="auto-link">${escapeHtml(seg.value)}</span>`
        : escapeHtml(seg.value),
    )
    .join('')
}

export function hasLinks(content: string): boolean {
  return content.includes('[[id:')
}

interface LinkToken {
  type: 'link'
  id: string
  label: string
}

interface TextToken {
  type: 'text'
  value: string
}

type Token = LinkToken | TextToken

// Walk content and split into a flat list of top-level tokens. A link's
// label is recursively flattened to plain text — nested inner links lose
// their styling, since the outer link already represents the reference.
function tokenize(content: string): Token[] {
  const out: Token[] = []
  let i = 0
  let textStart = 0

  while (i < content.length) {
    if (!content.startsWith('[[id:', i)) {
      i++
      continue
    }
    // Find end of UUID — the first single `]` after `[[id:`. UUIDs cannot
    // contain `]`, so this is unambiguous.
    const idEnd = content.indexOf(']', i + 5)
    if (idEnd < 0 || content[idEnd + 1] !== '[') {
      i++
      continue
    }
    // Walk the label, counting nested `[[id:...]]` so the closing `]]`
    // we accept actually closes the outer link.
    const labelStart = idEnd + 2
    let depth = 1
    let j = labelStart
    while (j < content.length) {
      if (content.startsWith('[[id:', j)) {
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
    const id = content.slice(i + 5, idEnd)
    const rawLabel = content.slice(labelStart, j)
    out.push({ type: 'link', id, label: flattenLabel(rawLabel) })
    i = j + 2
    textStart = i
  }

  if (textStart < content.length) out.push({ type: 'text', value: content.slice(textStart) })
  return out
}

function flattenLabel(content: string): string {
  return tokenize(content).map((t) => (t.type === 'text' ? t.value : t.label)).join('')
}

/** Replace [[id:uuid][label]] with just the label (plain text, for breadcrumbs etc.). */
export function contentToPlainText(content: string): string {
  return flattenLabel(content)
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
    .map((t) =>
      t.type === 'text'
        ? linkifyTextToHtml(t.value)
        : `<span class="inline-link" contenteditable="false" data-link-id="${escapeHtml(t.id)}">${escapeHtml(t.label)}</span>`,
    )
    .join('')
}
