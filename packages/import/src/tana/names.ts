// A node's name, from Tana's two forms (a list of parts, or a text with its
// own markup) to the pieces Aleph writes.

import {
  MONTH_NAMES,
  dayBlockId,
  dayString,
  formatOrgLink,
  formatOrgWebLink,
  formatDayLabel,
  formatTimeOfDay,
  present,
  writeInline,
  type DateTime,
  type Emphasis,
  type InlinePiece,
} from '@aleph/shared'
import { readTanaDate, type TanaDate } from './dates.js'
import type { TifFormat, TifNamePart, TifNode } from './format.js'

/** A name read: its words, and the nodes, pages and dates in it. */
export type NamePiece =
  | { kind: 'text'; text: string; em: Emphasis[] }
  | { kind: 'code'; text: string; em: Emphasis[] }
  | { kind: 'web'; href: string; label: string; em: Emphasis[] }
  | { kind: 'node'; ref: string; alias: string | null; em: Emphasis[] }
  | { kind: 'date'; text: string; em: Emphasis[] }

const EMPHASIS: Record<Exclude<TifFormat, 'code'>, Emphasis> = {
  bold: 'bold',
  italic: 'italic',
  underline: 'underline',
  strikethrough: 'strike',
  highlight: 'highlight',
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }

/** Text as an export stores it, its HTML entities read once. */
export function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,4}));/giu, (whole, dec?: string, hex?: string, named?: string) => {
    if (named !== undefined) return ENTITIES[named.toLowerCase()] ?? whole
    const code = dec !== undefined ? Number(dec) : parseInt(hex ?? '', 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}

function fromPart(part: TifNamePart): NamePiece | null {
  const formats = part.formats ?? []
  const em = formats.flatMap((f) => (f === 'code' ? [] : [EMPHASIS[f]])).filter((e) => (e as Emphasis | undefined) !== undefined)
  switch (part.type) {
    case 'node':
      return { kind: 'node', ref: part.nodeId ?? '', alias: null, em }
    case 'date':
      return { kind: 'date', text: part.date ?? '', em }
    case 'user':
      return { kind: 'text', text: part.user ?? '', em }
    case 'link':
      return webPiece(part.url ?? '', decodeEntities(part.text ?? ''), em)
    default: {
      const text = decodeEntities(part.text ?? '')
      return text === '' ? null : { kind: formats.includes('code') ? 'code' : 'text', text, em }
    }
  }
}

/** A link Aleph opens, or the words with their address when it opens none of that kind. */
export function webPiece(href: string, label: string, em: Emphasis[]): NamePiece {
  if (/^https?:\/\//iu.test(href)) return { kind: 'web', href, label, em }
  const address = href.replace(/^mailto:/iu, '')
  return { kind: 'text', text: label === '' || label === address ? address : `${label} (${address})`, em }
}

// --- the text form --------------------------------------------------------------

const MARKS: ReadonlyArray<readonly [string, Emphasis]> = [
  ['**', 'bold'],
  ['__', 'italic'],
  ['~~', 'strike'],
  ['^^', 'highlight'],
]

/** What isn't words, at the place asked. */
const TOKENS: ReadonlyArray<readonly [RegExp, (m: RegExpExecArray, em: Emphasis[]) => NamePiece]> = [
  [/`([^`]+)`/uy, (m, em) => ({ kind: 'code', text: present(m[1]), em })],
  [/\[\[date:([^\]]+)\]\]/uy, (m, em) => ({ kind: 'date', text: present(m[1]), em })],
  [/\[\[([^[\]]+)\]\]/uy, (m, em) => ({ kind: 'node', ref: present(m[1]), alias: null, em })],
  [/\[([^[\]]+)\]\(\[\[date:([^\]]+)\]\]\)/uy, (m, em) => ({ kind: 'date', text: present(m[2]), em })],
  [/\[([^[\]]+)\]\(\[\[([^[\]]+)\]\]\)/uy, (m, em) => ({ kind: 'node', ref: present(m[2]), alias: present(m[1]), em })],
  [/\[([^[\]]+)\]\(((?:https?:\/\/|mailto:)(?:[^\s()]|\([^\s()]*\))+)\)/iuy, (m, em) => webPiece(present(m[2]), present(m[1]), em)],
]

function tokenAt(text: string, at: number, em: Emphasis[]): { piece: NamePiece; end: number } | null {
  for (const [shape, read] of TOKENS) {
    shape.lastIndex = at
    const m = shape.exec(text)
    if (m !== null) return { piece: read(m, em), end: shape.lastIndex }
  }
  return null
}

/** A name in Tana's own markup. A mark that never closes is the characters typed. */
export function readMarkup(text: string): NamePiece[] {
  const out: NamePiece[] = []
  const open: Emphasis[] = []
  let words = ''
  const flush = (): void => {
    if (words !== '') out.push({ kind: 'text', text: words, em: [...open] })
    words = ''
  }
  let at = 0
  while (at < text.length) {
    const token = tokenAt(text, at, [...open])
    if (token !== null) {
      flush()
      out.push(token.piece)
      at = token.end
      continue
    }
    const mark = MARKS.find(([m]) => text.startsWith(m, at))
    if (mark !== undefined && (open.includes(mark[1]) || text.includes(mark[0], at + 3))) {
      flush()
      if (open.includes(mark[1])) open.splice(open.indexOf(mark[1]), 1)
      else open.push(mark[1])
      at += 2
      continue
    }
    words += text.charAt(at)
    at++
  }
  flush()
  return out
}

/** A node's name in pieces, from whichever form it has. */
export function namePieces(node: TifNode): NamePiece[] {
  if (node.nameParts !== undefined) return node.nameParts.map(fromPart).filter((p) => p !== null)
  return node.name === undefined ? [] : readMarkup(node.name)
}

// --- writing them ---------------------------------------------------------------

/** What a name's links ask of the import they are in. */
export interface NameLinks {
  zone: string
  /** The node a name mentions: its words, and its id where the export holds it. */
  mention: (ref: string) => { id?: string; label: string }
  /** A day a text links has to stand in the Calendar. */
  linkDay: (iso: string) => void
}

/** Words on one line, as a row holds them. */
export const oneLine = (text: string): string => text.replace(/\s*[\r\n\u2028\u2029]+\s*/gu, ' ')

const dayLabel = (at: DateTime): string => formatDayLabel(at.d, present(MONTH_NAMES[at.m - 1]), at.y)

function clock(at: DateTime): string {
  return at.time === null ? '' : ` ${formatTimeOfDay(at.time)}`
}

/** A whole week, month or year in words, which no day of the Calendar stands for. */
export function periodWords(date: TanaDate): string {
  const { start } = date.value
  if (date.period === 'year') return String(start.y)
  if (date.period === 'month') return `${present(MONTH_NAMES[start.m - 1])} ${String(start.y)}`
  return `Week of ${dayLabel(start)}`
}

/** A date in a text: a link to its day, with the time beside it. */
function datePieces(text: string, em: Emphasis[], links: NameLinks): InlinePiece[] {
  const date = readTanaDate(text, links.zone)
  if (date === null) return [{ kind: 'text', text, em }]
  if (date.period !== 'day') return [{ kind: 'text', text: periodWords(date), em }]
  const day = (at: DateTime): InlinePiece => {
    links.linkDay(dayString(at))
    return { kind: 'raw', text: formatOrgLink(dayBlockId(at.y, at.m, at.d), dayLabel(at)), em }
  }
  const { start, end } = date.value
  const out: InlinePiece[] = [day(start)]
  if (start.time !== null) out.push({ kind: 'text', text: clock(start), em })
  if (end !== null) {
    out.push({ kind: 'text', text: ' to ', em })
    if (dayString(end) !== dayString(start)) out.push(day(end))
    if (end.time !== null) out.push({ kind: 'text', text: clock(end).trimStart(), em })
  }
  return out
}

function orgPieces(piece: NamePiece, links: NameLinks): InlinePiece[] {
  switch (piece.kind) {
    case 'text':
      return [{ kind: 'text', text: oneLine(piece.text), em: piece.em }]
    case 'code':
      return [{ kind: 'code', text: oneLine(piece.text), mark: '~', em: piece.em }]
    case 'web':
      return [{ kind: 'raw', text: writeWeb(piece.href, oneLine(piece.label)), em: piece.em }]
    case 'date':
      return datePieces(piece.text, piece.em, links)
    case 'node': {
      const node = links.mention(piece.ref)
      if (node.id === undefined) return [{ kind: 'text', text: piece.alias ?? node.label, em: piece.em }]
      return [{ kind: 'raw', text: formatOrgLink(node.id, piece.alias ?? node.label), em: piece.em }]
    }
  }
}

/** A link in a row's text, its address alone where it has no words of its own. */
export function writeWeb(href: string, label: string): string {
  return label === '' || label === href ? `[[${href.replace(/[[\]\\]/gu, encodeURIComponent)}]]` : formatOrgWebLink(href, label)
}

/** A name as a row's text holds it. */
export function orgText(pieces: readonly NamePiece[], links: NameLinks): string {
  return writeInline(pieces.flatMap((p) => orgPieces(p, links))).trim()
}

/** A name in plain words: what a link to it is labelled with, and what a note about it says. */
export function plainText(pieces: readonly NamePiece[], links: Pick<NameLinks, 'zone' | 'mention'>): string {
  const words = pieces.map((p) => {
    if (p.kind === 'text' || p.kind === 'code') return p.text
    if (p.kind === 'web') return p.label === '' ? p.href : p.label
    if (p.kind === 'node') return p.alias ?? links.mention(p.ref).label
    const date = readTanaDate(p.text, links.zone)
    if (date === null) return p.text
    return date.period === 'day' ? dayLabel(date.value.start) : periodWords(date)
  })
  return oneLine(words.join('')).trim()
}
