// Inline code in a heading's text (C2, docs/plans/code-and-type.md).
//
// The file holds Org's own markup, `~code~`, or `=verbatim=` when Emacs wrote
// it, so Emacs shows code where Aleph does. A span is found by Org's rule
// (`org-emphasis-regexp-components`, as `uniorg-parse` ports it): a marker
// after whitespace, the start or one of `-('"{`, no whitespace just inside
// either marker, and a closing marker before whitespace, the end or one of
// `-.,:!?;'")}[`, the first one that fits. A zero-width space counts as
// whitespace, as it does in Emacs, which makes it Org's escape: between a
// span and a letter beside it, or just inside a marker that should stay text.
//
// A pair of backticks reads as code too: rows typed before C2 hold them
// literally, and they are how the editor marks code (its hidden marks).
//
// Links are not this module's: callers find them first and hand over the
// stretches between them (`from`, `to`), so code never spans a link. The
// characters around a stretch still count, as Org sees them.

/** Org's two inline code markers. */
export type OrgCodeMark = '~' | '='

/** A stretch of a heading's text, as the editor and the renderers hold it. */
export type InlinePiece =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string; mark: OrgCodeMark }
  /** Written as given and never read for code: a link, in its Org syntax. */
  | { kind: 'raw'; text: string }

/** A span the scanner found; `start` and `end` take in both markers. */
export interface CodeSpan {
  start: number
  end: number
  mark: OrgCodeMark | '`'
}

const ZWSP = '​'
const ZWSP_RE = /​/gu

const isSpace = (c: string | undefined): boolean => c !== undefined && (c === ZWSP || /\s/u.test(c))
// `uniorg-parse`'s components: Org's defaults with the dashes and curly quotes.
const PRE = new Set([...`-–—('’"“”{`])
const POST = new Set([...`-–—.,:!?;'’"“”)}[`])
const isPre = (c: string | undefined): boolean => c === undefined || isSpace(c) || PRE.has(c)
const isPost = (c: string | undefined): boolean => c === undefined || isSpace(c) || POST.has(c)

function orgSpanAt(s: string, i: number, to: number): CodeSpan | null {
  const mark = s[i] as OrgCodeMark
  if (!isPre(s[i - 1]) || i + 1 >= to || isSpace(s[i + 1])) return null
  for (let j = i + 2; j < to; j++) {
    if (s[j] !== mark || isSpace(s[j - 1])) continue
    if (isPost(s[j + 1])) return { start: i, end: j + 1, mark }
  }
  return null
}

function backtickSpanAt(s: string, i: number, to: number): CodeSpan | null {
  const j = s.indexOf('`', i + 1)
  if (j < 0 || j >= to || j === i + 1) return null
  if (isSpace(s[i + 1]) || isSpace(s[j - 1])) return null
  return { start: i, end: j + 1, mark: '`' }
}

/** The code spans in `s` between `from` and `to`, left to right. */
export function findCodeSpans(s: string, from = 0, to = s.length): CodeSpan[] {
  const spans: CodeSpan[] = []
  let i = from
  while (i < to) {
    const c = s[i]
    const span = c === '`' ? backtickSpanAt(s, i, to) : c === '~' || c === '=' ? orgSpanAt(s, i, to) : null
    if (span) {
      spans.push(span)
      i = span.end
    } else {
      i++
    }
  }
  return spans
}

/**
 * The backtick pairs in `s`, Org's markers left as text: how the editor
 * reads what is typed (C2). Typed `~x~` stays text, and the writer escapes
 * it so Emacs reads it as text too.
 */
export function findBacktickSpans(s: string): CodeSpan[] {
  const spans: CodeSpan[] = []
  let i = 0
  while (i < s.length) {
    const span = s[i] === '`' ? backtickSpanAt(s, i, s.length) : null
    if (span) {
      spans.push(span)
      i = span.end
    } else {
      i++
    }
  }
  return spans
}

/**
 * The stretch of `s` between `from` and `to` as text and code, as the
 * editor shows it. The zero-width spaces are the writer's escapes, and go.
 */
export function readInline(s: string, from = 0, to = s.length): Array<Exclude<InlinePiece, { kind: 'raw' }>> {
  const out: Array<Exclude<InlinePiece, { kind: 'raw' }>> = []
  const text = (a: number, b: number) => {
    const t = s.slice(a, b).replace(ZWSP_RE, '')
    if (t !== '') out.push({ kind: 'text', text: t })
  }
  let at = from
  for (const span of findCodeSpans(s, from, to)) {
    text(at, span.start)
    const body = s.slice(span.start + 1, span.end - 1).replace(ZWSP_RE, '')
    out.push({ kind: 'code', text: body, mark: span.mark === '=' ? '=' : '~' })
    at = span.end
  }
  text(at, to)
  return out
}

/** The stretch as plain text: code as its text, with no markers. */
export function plainInline(s: string, from = 0, to = s.length): string {
  return readInline(s, from, to).map((p) => p.text).join('')
}

/**
 * A code span's text, with Org's escapes where the text would end it early
 * or read as a link. A marker that closes is one after a non-space and
 * before a closing character; a zero-width space before it is a space, so
 * it can't. That space can make the marker before it close (`b~~[`), so the
 * check runs again until the span ends where it should.
 */
function escapeBody(body: string, mark: OrgCodeMark): string {
  let b = body.replaceAll('[[', `[${ZWSP}[`)
  for (let guard = b.length; guard > 0; guard--) {
    const s = mark + b + mark
    let early = -1
    for (let j = 2; j < s.length - 1; j++) {
      if (s[j] === mark && !isSpace(s[j - 1]) && isPost(s[j + 1])) {
        early = j
        break
      }
    }
    if (early < 0) break
    b = b.slice(0, early - 1) + ZWSP + b.slice(early - 1)
  }
  return b
}

/** Spaces at a code span's edges can't be written in Org: they go outside it. */
function normalize(pieces: readonly InlinePiece[]): InlinePiece[] {
  const out: InlinePiece[] = []
  const pushText = (t: string) => {
    if (t === '') return
    const last = out[out.length - 1]
    if (last?.kind === 'text') last.text += t
    else out.push({ kind: 'text', text: t })
  }
  for (const p of pieces) {
    if (p.kind === 'raw') {
      if (p.text !== '') out.push({ ...p })
      continue
    }
    const t = p.text.replace(ZWSP_RE, '')
    if (p.kind === 'text') {
      pushText(t)
      continue
    }
    const lead = /^\s*/u.exec(t)![0]
    const body = t.slice(lead.length).replace(/\s+$/u, '')
    pushText(lead)
    if (body !== '') out.push({ kind: 'code', text: body, mark: p.mark })
    pushText(t.slice(lead.length + body.length))
  }
  return out
}

const firstChar = (p: InlinePiece | undefined): string | undefined =>
  p === undefined ? undefined : p.kind === 'code' ? p.mark : p.text[0]

/**
 * A heading's text from its pieces: code as `~code~` (or `=code=`), links
 * as given, and a zero-width space wherever Org's rule would read the text
 * otherwise. The result is checked with the scanner and escaped until it
 * reads back as the pieces.
 */
export function writeInline(pieces: readonly InlinePiece[]): string {
  const norm = normalize(pieces)
  let out = ''
  // Where each piece landed, kept in step with the escapes the check adds.
  const codes: Array<{ start: number; end: number }> = []
  const raws: Array<{ start: number; end: number }> = []
  norm.forEach((p, k) => {
    if (p.kind !== 'code') {
      const start = out.length
      out += p.text
      if (p.kind === 'raw') raws.push({ start, end: out.length })
      return
    }
    if (!isPre(out[out.length - 1])) out += ZWSP
    const start = out.length
    out += p.mark + escapeBody(p.text, p.mark) + p.mark
    codes.push({ start, end: out.length })
    if (!isPost(firstChar(norm[k + 1]))) out += ZWSP
  })

  // Text that reads as code where none was meant: a zero-width space just
  // inside its first marker, and read again. Each pass removes one span.
  const shift = (at: number) => {
    for (const r of [...codes, ...raws]) {
      if (r.start >= at) r.start++
      if (r.end >= at) r.end++
    }
  }
  for (let guard = out.length + 1; guard > 0; guard--) {
    let stray: CodeSpan | null = null
    let gapStart = 0
    for (const gapEnd of [...raws.map((r) => r.start), out.length]) {
      for (const span of findCodeSpans(out, gapStart, gapEnd)) {
        if (!codes.some((c) => c.start === span.start)) {
          stray = span
          break
        }
      }
      if (stray) break
      gapStart = raws.find((r) => r.start === gapEnd)?.end ?? gapEnd
    }
    if (!stray) break
    out = out.slice(0, stray.start + 1) + ZWSP + out.slice(stray.start + 1)
    shift(stray.start + 1)
  }
  return out
}

/** `text` with its backtick pairs as code: the editor's rule for what is typed. */
export function backtickPieces(text: string): InlinePiece[] {
  const out: InlinePiece[] = []
  let at = 0
  for (const span of findBacktickSpans(text)) {
    if (span.start > at) out.push({ kind: 'text', text: text.slice(at, span.start) })
    out.push({ kind: 'code', text: text.slice(span.start + 1, span.end - 1), mark: '~' })
    at = span.end
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) })
  return out
}

/**
 * Typed or pasted text as a row's content: backticks around a word make it
 * code, as they do as you type (C2); anything that reads as Org's code
 * markup stays text.
 */
export function textToContent(text: string): string {
  return writeInline(backtickPieces(text))
}
