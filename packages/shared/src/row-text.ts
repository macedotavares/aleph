// A row's text, read: its links, and the text and inline code around them,
// each with its emphasis (E1, docs/plans/inline-emphasis.md). One reader for
// every surface: the renderer draws and edits a row from it, and the desktop
// reads each row with it for the phone's snapshot (M2,
// docs/plans/m2-snapshot-and-captures.md), so the phone never reads Org.
//
// Org links use the form `[[id:UUID][LABEL]]`. LABEL may itself contain
// nested links — this happens when a block whose own content already
// includes a link gets referenced via `[[id:UUID][copied-content]]`. The
// reader counts bracket depth to find where each link ends: a non-greedy
// regex breaks on the nested `]]`.

import { codeTitle } from './code-block.js'
import { dateBlockLabel } from './date-value.js'
import { splitFormula } from './formula/parse.js'
import { ZWSP_RE, type Emphasis, type InlinePiece, type OrgCodeMark } from './org-code.js'
import { readStyled, type InlineSegment } from './org-inline.js'
import { closingOfLabel, unescapeOrgLabel } from './org-label.js'
import { readWebLinkAt } from './org-web-link.js'
import { CODE_KIND, FORMULA_KIND } from './types/block.js'
import { UNTITLED_SEARCH_LABEL } from './types/search.js'
import { present } from './present'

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
    // Walk the label, counting nested links, so the closing `]]` taken is
    // the outer link's.
    const labelStart = idEnd + 2
    const j = closingOfLabel(content, labelStart)
    if (j < 0) {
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
    if (p.kind === 'atom') return { ...present(links[p.index]), em: p.em }
    if (p.kind === 'code') return { type: 'code', value: p.text, mark: p.mark, em: p.em }
    return { type: 'text', value: p.text, em: p.em }
  })
}

function flattenLabel(content: string): string {
  // Content with a line break is a code block's (C3): it goes by its first
  // line with text, as written, since code holds no links.
  if (content.includes('\n')) return codeTitle(content)
  return tokenize(content).map((t) => (t.type === 'text' || t.type === 'code' ? t.value : t.label)).join('')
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
 * the editor's first paint and its writes, the static renderers, plain
 * text, and the phone's snapshot. A label holding a link reads flattened, so
 * the outer link is the one pill.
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

/** Replace [[id:uuid][label]] with just the label (plain text, for breadcrumbs etc.). */
export function contentToPlainText(content: string): string {
  return flattenLabel(content)
}

/**
 * The label a node goes by, the one rule for every place that names one
 * (FX2, docs/plans/fx2-formula-rows.md 2.1): a code block by its first line
 * with text (`codeTitle`); a formula by its name, `Rent` for `Rent =800`, or
 * by its text after the `=` when it has none, `SUM(12;12)` for `=SUM(12;12)`
 * (backlog #1509: a link labelled `=SUM(12;12)` read `==SUM(12;12)` in a
 * formula); anything else by its text. `plain` turns a text into the
 * caller's plain form, each caller keeping its own.
 */
export function labelOf(content: string, kind: string | null | undefined, plain: (text: string) => string): string {
  if (kind === CODE_KIND) return codeTitle(content)
  if (kind === FORMULA_KIND) {
    const split = splitFormula(content)
    if (split?.name !== undefined && split.name !== null) return plain(split.name)
    // The stored form's escape after the `=` is no part of the label.
    const body = split === null ? '' : content.slice(split.bodyFrom).replace(ZWSP_RE, '').trimStart()
    if (body !== '') return plain(body)
  }
  return plain(content)
}

/**
 * A block's title as plain text, for surfaces that name a block (crumbs,
 * link labels). A search node with no title of its own is named by its kind
 * (`untitledLabel`); every other block reads as its label (`labelOf`).
 */
export function blockTitleText(block: { content: string; kind?: string | null }): string {
  return labelOf(block.content, block.kind, (content) => {
    // A Date value's own block (DT1) reads as the cell shows it.
    const date = dateBlockLabel(content)
    if (date !== null) return date
    const text = flattenLabel(content)
    const untitled = untitledLabel(block.kind)
    return untitled !== undefined && text.trim() === '' ? untitled : text
  })
}

/** What an empty title reads as for a kind that names itself: a search node's. */
export function untitledLabel(kind: string | null | undefined): string | undefined {
  if (kind === 'search') return UNTITLED_SEARCH_LABEL
  return undefined
}
