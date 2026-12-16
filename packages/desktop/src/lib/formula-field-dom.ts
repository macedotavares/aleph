// A formula's references to properties drawn as chips (backlog #1562,
// docs/plans/formula-field-chips.md D2): the text and the file keep
// `[@[[id:…][Price]]]`, and the window draws it as one chip, its brackets
// hidden in it.
//
//   <span class="formula-field" contenteditable="false" data-field-of="list"
//     data-field-own
//   ><span class="formula-field-of">…the list's pill, the word, or the
//     ANCESTOR call with its tag's pill…</span
//   ><span class="formula-field-mark">[</span
//   >…the property's pill…<span class="formula-field-mark">]</span></span>
//
// The brackets stay in the DOM as hidden text (`font-size: 0`, outliner.css),
// so the editor's text, every caret offset and the save read the reference
// as it is spelled. A reference to this node's property has no owner part:
// its first mark holds `[@`, or `THIS[` as typed. `data-field-of` names the
// owner (`this`, `children`, `above`, `parent`, `ancestor`, `list`), and
// `data-field-own` marks a reference to one node's own property (#1576), so
// a mark for either form is one CSS rule. The chips come from the
// text's spelling (`formulaFieldRefs`), never from a parse, so a formula
// being typed keeps them.
//
// This module imports neither `editor-dom.ts`, `render-links.ts` nor
// `inline-formula-dom.ts`: the editor's own builders draw the pills.

import {
  formatOrgFileLink,
  formatOrgLink,
  formatOrgWebLink,
  formulaFieldRefs,
  typedPieces,
  type FieldRef,
  type FieldRefOwner,
  type TypedPiece,
} from '@aleph/shared'
import { workspaceFormulaOptions } from './formula-text.js'

const ZWSP_RE = /\u200B/gu

/** The chip's class, which the editor's walks look for. */
export const FIELD_CHIP_CLASS = 'formula-field'
/** Set on an editor whose text is a formula's though no `.is-formula` holds it: a formula's page title. */
export const FORMULA_TEXT_ATTR = 'data-formula-text'

/** A piece a formula's text draws: text, or one link whole. */
export type BodyPiece = TypedPiece
type LinkPiece = Extract<BodyPiece, { kind: 'link' }>
/** A piece of an ANCESTOR call's owner: its text, or its tag's link. */
type OwnerPiece = Extract<BodyPiece, { kind: 'text' | 'link' }>

/** A reference to a property, drawn as one chip. */
export interface FieldPart {
  kind: 'field'
  of: FieldRefOwner
  /** Whether it reads one node's own property (`[@`, THIS's), #1576. */
  own: boolean
  /** The list's link, the word as typed (CHILDREN, ABOVE, PARENT), the ANCESTOR call's pieces, or null for this node's. */
  owner: LinkPiece | string | readonly OwnerPiece[] | null
  /** The hidden text before the property: `[` after an owner, `[@` or `THIS[` as typed for this node's. */
  lead: string
  field: LinkPiece
}

/** An ANCESTOR call's pieces, its text and its tag's link; null when another kind of link stands in it. */
function callOf(text: string): OwnerPiece[] | null {
  const pieces = typedPieces(text)
  return pieces.every((p): p is OwnerPiece => p.kind === 'text' || p.kind === 'link') ? pieces : null
}

/** `text` when it is one link to a node, as its piece; null otherwise. */
function linkOf(text: string): LinkPiece | null {
  const [only, ...more] = typedPieces(text)
  return only?.kind === 'link' && more.length === 0 ? only : null
}

/** The part `ref` draws as, or null when its links don't read as links to nodes (it stays text and pills). */
function fieldPartOf(shown: string, ref: FieldRef): FieldPart | null {
  const field = linkOf(shown.slice(ref.field[0], ref.field[1]))
  if (field === null) return null
  const lead = shown.slice(ref.of === 'this' ? ref.from : ref.open[0], ref.open[1])
  if (ref.of === 'this') return { kind: 'field', of: 'this', own: true, owner: null, lead, field }
  if (ref.owner === null) return null
  const ownerText = shown.slice(ref.owner[0], ref.owner[1])
  const owner = ref.of === 'list' ? linkOf(ownerText) : ref.of === 'ancestor' ? callOf(ownerText) : ownerText
  return owner === null ? null : { kind: 'field', of: ref.of, own: ref.own, owner, lead, field }
}

/**
 * A formula's shown text as the window draws it (D4): text as typed, each
 * link whole, and each reference to a property from `from` one part. No
 * emphasis, inline code or address is read in it.
 */
export function formulaTextParts(shown: string, from: number): Array<BodyPiece | FieldPart> {
  const out: Array<BodyPiece | FieldPart> = []
  let at = 0
  for (const ref of formulaFieldRefs(shown, from, workspaceFormulaOptions())) {
    const part = fieldPartOf(shown, ref)
    if (part === null) continue
    if (ref.from > at) out.push(...typedPieces(shown.slice(at, ref.from)))
    out.push(part)
    at = ref.to
  }
  if (at < shown.length) out.push(...typedPieces(shown.slice(at)))
  return out
}

/** The references in `shown` from `from` that draw as chips, each as its text spells it: what `fieldChipSignatures` reads back from a scope drawn from it. */
export function fieldRefTexts(shown: string, from: number): string[] {
  return formulaFieldRefs(shown, from, workspaceFormulaOptions())
    .filter((ref) => fieldPartOf(shown, ref) !== null)
    .map((ref) => shown.slice(ref.from, ref.to))
}

/** The owner's text in the chip: the list's label, or the word. */
/** A piece's text as the editor counts it: a link its label. */
const pieceText = (p: OwnerPiece): string => (p.kind === 'link' ? p.label : p.text)

const ownerText = (part: FieldPart): string => {
  const owner = part.owner
  if (owner === null) return ''
  if (typeof owner === 'string') return owner
  return isPieces(owner) ? owner.map(pieceText).join('') : owner.label
}

function isPieces(owner: LinkPiece | readonly OwnerPiece[]): owner is readonly OwnerPiece[] {
  return Array.isArray(owner)
}

/** The chip's text, character for character: what caret offsets count. */
export function fieldPartText(part: FieldPart): string {
  return `${ownerText(part)}${part.lead}${part.field.label}]`
}

const markHtml = (text: string): string => `<span class="formula-field-mark">${text}</span>`

/** Text in an ANCESTOR call's owner, escaped for HTML: a count's digits and marks hold no markup, but a stray `<` may stand there. */
const escapeText = (text: string): string => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;')

/**
 * The chip as HTML, for a first paint; `pieceHtml` draws its links. The
 * words and marks are a formula's words and brackets: letters, digits,
 * `_`, `.`, `[`, `@` and `]`, which need no escape.
 */
export function fieldChipHtml(part: FieldPart, pieceHtml: (p: LinkPiece) => string): string {
  const inner = (owner: NonNullable<FieldPart['owner']>): string => {
    if (typeof owner === 'string') return owner
    return isPieces(owner) ? owner.map((p) => (p.kind === 'link' ? pieceHtml(p) : escapeText(p.text))).join('') : pieceHtml(owner)
  }
  const owner = part.owner === null ? '' : `<span class="formula-field-of">${inner(part.owner)}</span>`
  const own = part.own ? ' data-field-own=""' : ''
  return `<span class="${FIELD_CHIP_CLASS}" contenteditable="false" data-field-of="${part.of}"${own}>${owner}${markHtml(part.lead)}${pieceHtml(part.field)}${markHtml(']')}</span>`
}

function markNode(text: string): HTMLSpanElement {
  const mark = document.createElement('span')
  mark.className = 'formula-field-mark'
  mark.textContent = text
  return mark
}

/** Append the chip `fieldChipHtml` writes to `parent`, its links drawn by `appendPiece`; the chip back. */
export function appendFieldChip(parent: Node, part: FieldPart, appendPiece: (host: Node, p: LinkPiece) => void): HTMLElement {
  const chip = document.createElement('span')
  chip.className = FIELD_CHIP_CLASS
  chip.setAttribute('contenteditable', 'false')
  chip.setAttribute('data-field-of', part.of)
  if (part.own) chip.setAttribute('data-field-own', '')
  if (part.owner !== null) {
    const owner = document.createElement('span')
    owner.className = 'formula-field-of'
    if (typeof part.owner === 'string') owner.textContent = part.owner
    else if (isPieces(part.owner)) for (const p of part.owner) appendOwnerPiece(owner, p, appendPiece)
    else appendPiece(owner, part.owner)
    chip.appendChild(owner)
  }
  chip.appendChild(markNode(part.lead))
  appendPiece(chip, part.field)
  chip.appendChild(markNode(']'))
  parent.appendChild(chip)
  return chip
}

/** One piece of an ANCESTOR call's owner: its text as text, its tag's link as a pill. */
function appendOwnerPiece(owner: HTMLElement, p: OwnerPiece, appendPiece: (host: Node, p: LinkPiece) => void): void {
  if (p.kind === 'link') appendPiece(owner, p)
  else owner.appendChild(document.createTextNode(p.text))
}

/** Whether `node` is a reference's chip. */
export function isFieldChip(node: Node): boolean {
  return node instanceof HTMLElement && node.classList.contains(FIELD_CHIP_CLASS)
}

/** Whether the editor `el` holds a formula's text: a formula row's, or a formula's page title. */
export function holdsFormulaText(el: Element): boolean {
  return el.closest('.is-formula') !== null || el.hasAttribute(FORMULA_TEXT_ATTR)
}

/** The text of `node`'s children, each link written as the file writes it, zero-width spaces dropped. */
export function writtenText(node: Node): string {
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

/** The references the chips directly in `scope` hold, in order, each as its text spells it. */
export function fieldChipSignatures(scope: Element): string[] {
  return Array.from(scope.querySelectorAll(`:scope > .${FIELD_CHIP_CLASS}`), writtenText)
}
