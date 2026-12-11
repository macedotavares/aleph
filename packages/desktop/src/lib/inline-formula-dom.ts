// A formula in a sentence, in a row's editor (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.20 and 2.25): a chip that holds the formula and never its value.
//
//   <span class="inline-formula" contenteditable="false" data-formula-key="…"
//       data-formula-state="value" data-formula-value="1 240"
//   ><span class="formula-mark" contenteditable="false">{=</span
//   ><span class="formula-body">…text and link pills, in the shown form…</span
//   ><span class="formula-mark" contenteditable="false">}</span></span>
//
// Closed, it is an island, as a pill is, and its value is drawn by CSS from
// `data-formula-value` (outliner.css), so the editor's text, and every caret
// offset, counts the formula whole. A body that is empty, or that starts or
// ends with a pill, holds a zero-width space at that edge, so a caret is
// always anchored in a text node once it opens (step 9).
//
// The editor's own builders draw the body's pills (`appendPiece`, `pieceHtml`):
// this module imports neither `editor-dom.ts` nor `render-links.ts`, which import it.

import {
  errorDetail,
  formatOrgFileLink,
  formatOrgLink,
  formatOrgWebLink,
  formulaShown,
  inlineCellKey,
  linkEndAt,
  linkPieces,
  parseFormula,
  readInlineFormulaAt,
  type Emphasis,
  type KeptFormula,
  type LinkPiece,
} from '@aleph/shared'
import { keptInlineBody, shownInlineBody, workspaceFormulaOptions } from './formula-text.js'

const ZWSP = '\u200B'
const ZWSP_RE = /\u200B/gu
/** The chip's class, which the editor's walks look for. */
export const FORMULA_CHIP_CLASS = 'inline-formula'
/** What a pending value says to a screen reader, as a formula row's does. */
const PENDING_NAME = 'Calculating…'

/** A piece a chip's body draws: text, or one link whole. */
export type BodyPiece = Extract<LinkPiece, { kind: 'text' | 'link' | 'file' | 'web' }>

/** A chip read whole, as the editor's read keeps it: its body in the stored form, its text as counted. */
export interface FormulaReadPiece {
  kind: 'formula'
  body: string
  /** The chip's text, its marks and edge spaces included: what caret offsets count. */
  label: string
  node: HTMLElement
  em: Emphasis[]
}

/** A stored body as its chip draws it: at the workspace's marks, its text as typed and each link whole. */
function formulaBodyPieces(stored: string): BodyPiece[] {
  const shown = shownInlineBody(stored)
  const out: BodyPiece[] = []
  let at = 0
  for (let i = shown.indexOf('[['); i >= 0; ) {
    const end = linkEndAt(shown, i)
    const [link, ...more] = end === null ? [] : linkPieces(shown.slice(i, end), { formulas: false })
    if (end === null || link === undefined || link.kind === 'text' || link.kind === 'code' || link.kind === 'formula' || more.length > 0) {
      i = shown.indexOf('[[', i + 1)
      continue
    }
    if (i > at) out.push({ kind: 'text', text: shown.slice(at, i), em: [] })
    out.push(link)
    at = end
    i = shown.indexOf('[[', end)
  }
  if (at < shown.length) out.push({ kind: 'text', text: shown.slice(at), em: [] })
  return out
}

/** Whether the body holds a zero-width space at its start and at its end (2.20): beside a link, or alone when empty. */
function edges(pieces: readonly BodyPiece[]): { lead: boolean; trail: boolean } {
  const first = pieces[0]
  const last = pieces[pieces.length - 1]
  if (first === undefined || last === undefined) return { lead: true, trail: false }
  return { lead: first.kind !== 'text', trail: last.kind !== 'text' }
}

/** A body piece's text in the editor: a link's label. */
const bodyPieceText = (p: BodyPiece): string => (p.kind === 'text' ? p.text : p.label)

/** The text a chip holds, character for character (`contentToVisibleText`): its marks, its edge spaces, its body with links by label. */
export function formulaChipText(stored: string): string {
  const pieces = formulaBodyPieces(stored)
  const { lead, trail } = edges(pieces)
  return `{=${lead ? ZWSP : ''}${pieces.map(bodyPieceText).join('')}${trail ? ZWSP : ''}}`
}

/** The chip as HTML, closed and unpainted, for a first paint; `pieceHtml` draws a body piece, its text escaped. */
export function formulaChipHtml(stored: string, pieceHtml: (p: BodyPiece) => string): string {
  const pieces = formulaBodyPieces(stored)
  const { lead, trail } = edges(pieces)
  const body = `${lead ? ZWSP : ''}${pieces.map(pieceHtml).join('')}${trail ? ZWSP : ''}`
  return `<span class="${FORMULA_CHIP_CLASS}" contenteditable="false"><span class="formula-mark" contenteditable="false">{=</span><span class="formula-body">${body}</span><span class="formula-mark" contenteditable="false">}</span></span>`
}

/** A mark, closed to typing even in an open chip: a key typed at the body's start went into `{=` (Chromium puts it in the text node before). */
function markNode(text: string): HTMLSpanElement {
  const mark = document.createElement('span')
  mark.className = 'formula-mark'
  mark.setAttribute('contenteditable', 'false')
  mark.textContent = text
  return mark
}

/** Append the chip `formulaChipHtml` writes to `parent`, its body's links drawn by `appendPiece`; the chip back. */
export function appendFormulaChip(parent: Node, stored: string, appendPiece: (host: Node, p: BodyPiece) => void): HTMLElement {
  const pieces = formulaBodyPieces(stored)
  const { lead, trail } = edges(pieces)
  const chip = document.createElement('span')
  chip.className = FORMULA_CHIP_CLASS
  chip.setAttribute('contenteditable', 'false')
  const body = document.createElement('span')
  body.className = 'formula-body'
  if (lead) body.append(ZWSP)
  for (const p of pieces) {
    if (p.kind === 'text') body.append(p.text)
    else appendPiece(body, p)
  }
  if (trail) body.append(ZWSP)
  chip.append(markNode('{='), body, markNode('}'))
  parent.appendChild(chip)
  return chip
}

/** Whether `node` is a chip's mark holding exactly `text`. */
function isMark(node: Node | undefined, text: string): boolean {
  return node instanceof HTMLElement && node.classList.contains('formula-mark') && node.textContent === text
}

/** Whether `chip` stands whole: its two marks, as written, around its body. A chip with a mark cut is its text again (2.22). */
export function marksWhole(chip: HTMLElement): boolean {
  const [open, body, close, ...more] = Array.from(chip.childNodes)
  return more.length === 0 && isMark(open, '{=') && isMark(close, '}') && body instanceof HTMLElement && body.classList.contains('formula-body')
}

/** The text of `node`'s children, each link written as the file writes it, zero-width spaces dropped. */
function writtenText(node: Node): string {
  let out = ''
  for (const child of Array.from(node.childNodes)) {
    if (!(child instanceof HTMLElement)) {
      out += (child.textContent ?? '').replace(ZWSP_RE, '')
      continue
    }
    const label = child.textContent.replace(ZWSP_RE, '')
    const { linkId, filePath, href } = child.dataset
    if (linkId !== undefined) out += formatOrgLink(linkId, label)
    else if (filePath !== undefined) out += formatOrgFileLink(filePath, label)
    else if (href !== undefined && child.classList.contains('web-link')) out += formatOrgWebLink(href, label)
    else out += writtenText(child)
  }
  return out
}

/**
 * The chip read whole: one formula piece, its body turned to the stored form;
 * null when its marks are broken, or when `{=` + that body + `}` no longer
 * scans as one whole formula (a string left open). The editor then reads its
 * text and its links where they stand, as text of the row.
 */
export function readFormulaChip(chip: HTMLElement, em: Emphasis[]): FormulaReadPiece | null {
  const body = chip.childNodes[1]
  if (!marksWhole(chip) || body === undefined) return null
  const stored = keptInlineBody(writtenText(body))
  const whole = `{=${stored}}`
  if (readInlineFormulaAt(whole, 0)?.end !== whole.length) return null
  return { kind: 'formula', body: stored, label: chip.textContent, node: chip, em }
}

/** The key of the cell `chip`'s formula has in `blockId`'s text (FX5 2.12); null when it reads as no formula. */
export function chipKey(blockId: string, chip: HTMLElement): string | null {
  const read = readFormulaChip(chip, [])
  return read === null ? null : inlineCellKey(blockId, read.body)
}

/** Set `name` on `el` to `value`, or take it away for null, touching the DOM only when it changes. */
function setAttr(el: HTMLElement, name: string, value: string | null): void {
  if (el.getAttribute(name) === value) return
  if (value === null) el.removeAttribute(name)
  else el.setAttribute(name, value)
}

/** What a chip shows for `kept` (2.25): its state, the text drawn in its place, an error's words, and its name to a screen reader. */
function paintOf(stored: string, kept: KeptFormula | undefined): { state: string; value: string | null; words: string | null; name: string | null } {
  if (kept === undefined || 'pending' in kept) return { state: 'pending', value: '…', words: null, name: PENDING_NAME }
  const options = workspaceFormulaOptions()
  const text = `=${shownInlineBody(stored)}`
  const shown = formulaShown(kept.value, options, errorDetail(text, parseFormula(text, options)))
  if (shown.error !== undefined) return { state: 'error', value: shown.error.code, words: shown.error.words, name: `${shown.error.code} ${shown.error.words}` }
  // An empty result shows the formula's text, faint, as a surface with no painter does.
  if (shown.text === '') return { state: 'empty', value: null, words: null, name: null }
  return { state: 'value', value: shown.text, words: null, name: shown.text }
}

/**
 * Paint `chip` with its cell's key and `kept`, its value (2.25): the value in
 * its place, `…` while pending, an error's token; nothing drawn in its place
 * for an empty result, which leaves the formula's text showing, faint. A chip
 * that reads as no formula (a string left open) has its paint taken away. The
 * closing mark holds the value too: an open chip draws it there, after `}`,
 * and its error's words after that (outliner.css).
 */
export function paintChip(chip: HTMLElement, key: string | null, kept: KeptFormula | undefined): void {
  const read = readFormulaChip(chip, [])
  const paint = read === null || key === null ? { state: null, value: null, words: null, name: null } : paintOf(read.body, kept)
  setAttr(chip, 'data-formula-key', read === null ? null : key)
  setAttr(chip, 'data-formula-state', paint.state)
  setAttr(chip, 'data-formula-value', paint.value)
  setAttr(chip, 'data-formula-words', paint.words)
  setAttr(chip, 'role', paint.name === null ? null : 'img')
  setAttr(chip, 'aria-label', paint.name)
  if (chip.lastElementChild instanceof HTMLElement) setAttr(chip.lastElementChild, 'data-formula-value', paint.value)
}

/** Each whole chip in `holder`, a copy of a selection, as the plain text another app takes (2.23): its value or its error's token, its formula while it has neither. */
export function chipsAsValues(holder: HTMLElement): void {
  for (const chip of holder.querySelectorAll<HTMLElement>(`.${FORMULA_CHIP_CLASS}`)) {
    const state = chip.getAttribute('data-formula-state')
    const value = chip.getAttribute('data-formula-value')
    if ((state === 'value' || state === 'error') && value !== null && marksWhole(chip)) chip.replaceWith(value)
  }
}

/** Set on a page's title that holds no chip: a formula's, a tag's name (FX5 2.7, step 11). */
export const NO_INLINE_FORMULAS = 'data-no-inline-formulas'

/**
 * Whether the editor `el` draws a `{=…}` as a chip (FX5 2.7): every row's
 * editor but a formula row's, whose braces are its formula's own, and every
 * page's title but a formula's and a tag's (`NO_INLINE_FORMULAS`). A code
 * block's editor holds no chip either (`isCodeEditor`, before this).
 */
export function takesInlineFormulas(el: Element): boolean {
  return el.closest(`.is-formula, [${NO_INLINE_FORMULAS}]`) === null
}
