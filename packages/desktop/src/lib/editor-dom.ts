// ---------------------------------------------------------------------------
// Editor DOM <-> canonical content round-trip.
//
// The block editor keeps inline links as atomic "pill" spans while the user
// edits. The canonical on-disk representation is `[[id:uuid][label]]`. These
// helpers serialize the DOM back to that syntax and parse it the other way.
//
// Plain-text segments also get http(s) URLs wrapped in
// `<span class="auto-link">`, a web link's pill (below) whose text is the
// address as written, which a save writes back as that text.
//
// Inline code (C2, docs/plans/code-and-type.md) is `<code class="inline-code">`
// holding a hidden backtick, the code, and a second hidden backtick
// (`inlineCodeHtml`). Unlike a pill, it is edited in place. The browser
// scrambles its structure when a key lands beside a mark, so the DOM is read
// in text order (`readEditor`), which a save and the repair after an input
// (`repairInlineCode`) share.
//
// Inline emphasis (E1, docs/plans/inline-emphasis.md) is a `span.em` per run
// of neighbours with the same styles, holding text, code and pills, its
// styles in `data-em`. No markers in the editor: they are the file's. The
// same read takes the runs back, and the repair puts them in shape.
//
// A web link with a label (`[[https://…][label]]`) is a `<span
// class="web-link">`, a pill as a link to a node is (docs/plans/web-link-pill.md):
// atomic, its label set in Edit link's panel, its address in `data-href`.
// ---------------------------------------------------------------------------

import {
  EMPHASES,
  emphasisClosedAt,
  emphasisKey,
  emphasisMark,
  findBacktickSpans,
  formatOrgFileLink,
  formatOrgLink,
  formatOrgWebLink,
  settleHighlight,
  sortEmphasis,
  writeInline,
  type Emphasis,
  type InlinePiece,
  type OrgCodeMark,
} from '@aleph/shared'
import { autoLinkHtml, backtickPieces, emphasisRuns, fileChipHtml, inlineCodeHtml, linkHtml, linkPieces, linkifyTextToHtml, splitUrlSegments, webLinkHtml, type LinkPiece } from './render-links.js'
import { fileNodeOf } from './file-nodes.js'
import { isClipping } from './clipping-ids.js'

// Zero-width space. Appended after a trailing pill so the browser has a
// text node to anchor the caret against — without it, moving the cursor
// past the last pill renders the caret at the container edge. Stripped
// out of canonical content by serializeEditorDOM.
const ZWSP = '\u200B'
const ZWSP_RE = /\u200B/g

/** Append `pieces` to `parent` as the editor's nodes: text (URLs linked), code, pills and chips.
 * `id:` links draw as pills, `file:` links as attachment chips
 * (docs/plans/attachments.md), both atomic, both round-tripped by
 * `serializeEditorDOM`. */
function appendPieces(parent: Node, pieces: readonly LinkPiece[]): void {
  let k = 0
  while (k < pieces.length) {
    const em = pieces[k]!.em
    const key = emphasisKey(em)
    const host = em.length === 0 ? parent : parent.appendChild(buildEmphasis(em))
    for (; k < pieces.length && emphasisKey(pieces[k]!.em) === key; k++) {
      const p = pieces[k]!
      if (p.kind === 'text') appendLinkifiedText(host, p.text)
      else if (p.kind === 'code') host.appendChild(buildInlineCode(p.text, p.mark))
      else if (p.kind === 'file') host.appendChild(buildFileChip(p.path, p.label))
      else if (p.kind === 'web') host.appendChild(buildWebLink(p.href, p.label))
      else host.appendChild(buildPill(p.id, p.label))
    }
  }
}

/** A run of emphasis (E1), its styles as classes and in `data-em`. */
function buildEmphasis(em: readonly Emphasis[]): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = emphasisClass(em)
  span.dataset['em'] = em.join(' ')
  return span
}

function emphasisClass(em: readonly Emphasis[]): string {
  return ['em', ...em.map((e) => `em-${e}`)].join(' ')
}

function isEmphasis(node: Node): boolean {
  return node instanceof HTMLElement && node.classList.contains('em') && node.dataset['em'] !== undefined
}

/** The styles a run's `data-em` names, in order. */
function emphasisOf(el: HTMLElement): Emphasis[] {
  const names = (el.dataset['em'] ?? '').split(' ')
  return sortEmphasis(EMPHASES.filter((e) => names.includes(e)))
}

/** Walk a Node tree and emit the canonical content string. Pills
 * (span.inline-link) round-trip to `[[id:uuid][label]]`, inline code to
 * `~code~` (`writeInline`). A code block's editor holds its code as typed
 * (`readCode`). */
export function serializeEditorDOM(root: Node): string {
  if (isCodeEditor(root)) return readCode(root)
  return writeInline(readEditor(root).pieces.map(toInlinePiece))
}

/** Build the HTML string that `setEditorContent` would write to the DOM.
 * Used as `dangerouslySetInnerHTML` on contentEditable mounts so the row
 * paints with text + pills in the very first frame, instead of painting
 * an empty editor and filling content from a post-mount `useEffect` —
 * the latter is what produced the visible "bullets first, content
 * after" lag on large outlines like Library. The structure must match
 * `setEditorContent` exactly so serialize/round-trip stays identical. */
export function renderEditorHtml(content: string, opts: { code?: boolean } = {}): string {
  if (opts.code) return codeHtml(content)
  const pieces = linkPieces(content)
  const html = emphasisRuns(pieces, (p) => {
    if (p.kind === 'text') return linkifyTextToHtml(p.text)
    if (p.kind === 'code') return inlineCodeHtml(p.text, p.mark)
    if (p.kind === 'file') return fileChipHtml(p.path, p.label)
    if (p.kind === 'web') return webLinkHtml(p.href, p.label)
    return linkHtml(p.id, p.label)
  })
  // Mirror ensureTrailingTextNode: ZWSP only when the last child is a
  // pill, never when the editor is empty.
  const last = pieces[pieces.length - 1]
  const lastWasPill = last !== undefined && (last.kind === 'link' || last.kind === 'file') && last.em.length === 0
  return lastWasPill ? html + ZWSP : html
}

function escapeText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeAttr(s: string): string {
  return escapeText(s).replace(/"/g, '&quot;')
}

/** Replace `el`'s children with the nodes `content` draws as: text, code, pills, chips. */
export function setEditorContent(el: HTMLElement, content: string): void {
  if (isCodeEditor(el)) {
    setCode(el, content)
    return
  }
  while (el.firstChild) el.removeChild(el.firstChild)
  appendPieces(el, linkPieces(content))
  ensureTrailingTextNode(el)
}

/** Append `text` to `parent` as a mix of text nodes and `.auto-link`
 * pills, one per address in it. */
function appendLinkifiedText(parent: Node, text: string): void {
  for (const seg of splitUrlSegments(text)) {
    if (seg.kind === 'url') {
      parent.appendChild(buildAutoLink(seg.value))
    } else if (seg.value.length > 0) {
      parent.appendChild(document.createTextNode(seg.value))
    }
  }
}

function buildAutoLink(url: string): HTMLElement {
  const holder = document.createElement('div')
  holder.innerHTML = autoLinkHtml(url)
  return holder.firstChild as HTMLElement
}

function isAutoLink(node: Node): boolean {
  return node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).classList.contains('auto-link')
}

/** A web link, built from the same HTML as its first paint. */
function buildWebLink(href: string, label: string): HTMLElement {
  const holder = document.createElement('div')
  holder.innerHTML = webLinkHtml(href, label)
  return holder.firstChild as HTMLElement
}

export function isWebLink(node: Node | null): boolean {
  return node instanceof HTMLElement && node.classList.contains('web-link') && node.dataset['href'] !== undefined
}

/** A web link's pill: one with a label, or an address written bare. */
export function isWebPill(node: Node | null): boolean {
  return node instanceof HTMLElement && (node.classList.contains('web-link') || node.classList.contains('auto-link')) && node.dataset['href'] !== undefined
}

/**
 * A collapsed `range` inside an atom (a pill, a chip, a web link), moved
 * beside it: at its start, before it; anywhere else, after it. The browser
 * keeps the caret out of them; a range set by code may still land inside.
 */
function outsideIsland(range: Range, root: HTMLElement): void {
  const island = atomicIslandAround(range.startContainer, root)
  if (island === null) return
  const lead = document.createRange()
  lead.selectNodeContents(island)
  lead.setEnd(range.startContainer, range.startOffset)
  if (lead.toString().replace(ZWSP_RE, '') === '') range.setStartBefore(island)
  else range.setStartAfter(island)
  range.collapse(true)
}

type Segment = { kind: 'text' | 'url'; value: string }

/** Adjacent text segments as one, empty ones dropped. An empty link stays,
 * so a span the browser emptied is noticed and removed. */
function mergeText(segments: Segment[]): Segment[] {
  const out: Segment[] = []
  for (const seg of segments) {
    if (seg.kind === 'text' && seg.value === '') continue
    const last = out[out.length - 1]
    if (seg.kind === 'text' && last?.kind === 'text') last.value += seg.value
    else out.push({ ...seg })
  }
  return out
}

/**
 * Bring the `.auto-link` spans in line with the text, after an edit the
 * browser made itself: typing, a paste, a deletion. `setEditorContent`
 * wraps URLs when it writes a row, and typed text never passes through it,
 * so a typed URL stayed plain until the row was drawn again.
 *
 * `typingAt` is the caret's visible offset while the user types. The word
 * it sits in is still being typed, so a URL there stays plain until a
 * space, Enter or leaving the row ends the word; without that, `https://www.`
 * would flash in and out of a link at every dot. Null links every URL.
 *
 * Only text nodes and `.auto-link` spans are touched, and only a run that
 * differs from what its text asks for. Pills are left alone, and the text
 * never changes, so neither does the content. Returns whether the DOM
 * changed; the caller puts the caret back.
 */
export function syncAutoLinks(el: HTMLElement, typingAt: number | null): boolean {
  let changed = false
  let offset = 0
  let run: ChildNode[] = []
  let runStart = 0
  const flush = () => {
    if (run.length > 0 && syncRun(run, typingAt === null ? null : typingAt - runStart)) changed = true
    run = []
  }
  // A run of emphasis (E1) holds runs of its own.
  const visit = (parent: Node) => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE || isAutoLink(node)) {
        if (run.length === 0) runStart = offset
        run.push(node)
        offset += (node.textContent ?? '').length
      } else if (isEmphasis(node)) {
        flush()
        visit(node)
        flush()
      } else {
        flush()
        offset += (node.textContent ?? '').length
      }
    }
  }
  visit(el)
  flush()
  return changed
}

/** One run of text nodes and links between pills; `caret` is run-relative. */
function syncRun(run: ChildNode[], caret: number | null): boolean {
  const text = run.map(n => n.textContent ?? '').join('')
  // The word under the caret: from the whitespace before it to the one after.
  let wordStart = -1
  let wordEnd = -1
  if (caret !== null && caret >= 0 && caret <= text.length) {
    wordStart = caret
    while (wordStart > 0 && !/\s/.test(text[wordStart - 1]!)) wordStart--
    wordEnd = caret
    while (wordEnd < text.length && !/\s/.test(text[wordEnd]!)) wordEnd++
  }
  let at = 0
  const want = mergeText(splitUrlSegments(text).map(seg => {
    const start = at
    at += seg.value.length
    const typing = seg.kind === 'url' && start < wordEnd && at > wordStart
    return typing ? { kind: 'text' as const, value: seg.value } : seg
  }))
  const have = mergeText(run.map(n => ({
    kind: isAutoLink(n) ? 'url' as const : 'text' as const,
    value: n.textContent ?? '',
  })))
  if (want.length === have.length && want.every((w, i) => w.kind === have[i]!.kind && w.value === have[i]!.value)) {
    return false
  }
  const parent = run[0]!.parentNode!
  const before = run[run.length - 1]!.nextSibling
  for (const n of run) n.remove()
  for (const seg of want) {
    parent.insertBefore(seg.kind === 'url' ? buildAutoLink(seg.value) : document.createTextNode(seg.value), before)
  }
  return true
}

/**
 * `syncAutoLinks` after an input, with the caret kept where it was.
 * Skipped mid-composition, where the IME owns the text node (a dead key's
 * accent waiting for its letter). `wrapAll` links the URL under the caret
 * too, for a paste, which arrives whole.
 */
export function linkifyAfterInput(el: HTMLElement, opts: { event?: Event; wrapAll?: boolean } = {}): void {
  if ((opts.event as InputEvent | undefined)?.isComposing) return
  const caret = getCursorOffsetWithin(el)
  const changed = syncAutoLinks(el, opts.wrapAll ? null : caret ?? null)
  if (changed && caret !== undefined) setCursorAt(el, caret)
}

/** If the last child is a pill, append a zero-width-space text node so
 * the caret has somewhere to land past it. No-op when the last child is
 * anything else, AND no-op when the element is empty — letting the
 * browser handle a truly empty contenteditable avoids a leading-ZWSP
 * trap where the user's first typed character ends up appended to the
 * ZWSP node ("​N"), which then mis-hit-tests so that clicking the
 * char lands the caret at offset 1 (between ZWSP and the char) and the
 * cursor renders visually on top of the character. */
export function ensureTrailingTextNode(el: HTMLElement): void {
  const last = el.lastChild
  // Only an atomic pill traps the caret. Any other element keeps its own
  // caret positions — and the `<br>` Chrome leaves in an emptied editor
  // must stay alone: a ZWSP after it opens a second, invisible line.
  if (!(last instanceof HTMLElement) || last.contentEditable !== 'false') return
  el.appendChild(document.createTextNode(ZWSP))
}

function buildPill(id: string, label: string): HTMLSpanElement {
  // A mention of a file node is its chip (docs/plans/clones-pills-links.md).
  const node = fileNodeOf(id)
  if (node !== undefined) return buildFileChip(node.path, node.label, id)
  const span = document.createElement('span')
  span.className = 'inline-link'
  span.dataset.linkId = id
  // A link to a clipping ends in a quote mark (outliner.css).
  if (isClipping(id)) span.dataset.clipping = ''
  span.contentEditable = 'false'
  span.textContent = label
  return span
}

/** An attachment chip, atomic like a pill. Built from the same HTML as
 * `fileChipHtml` so the first paint and the imperative write agree. */
function buildFileChip(path: string, label: string, linkId?: string): HTMLSpanElement {
  const holder = document.createElement('div')
  holder.innerHTML = fileChipHtml(path, label, linkId)
  return holder.firstChild as HTMLSpanElement
}

/** Range of the current selection, if it lives inside `el`. Returns `null`
 * when there is no selection or it is outside `el`. `start` and `end` are
 * raw text offsets compatible with `setCursorAt` / `deleteVisibleRange` /
 * `getCursorOffset` (i.e. they include any ZWSP padding the editor
 * inserts). `label` is the visible selected text with ZWSPs stripped. */
export function getSelectionRange(
  el: HTMLElement,
): { start: number; end: number; label: string } | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return null
  const startRange = document.createRange()
  startRange.selectNodeContents(el)
  startRange.setEnd(range.startContainer, range.startOffset)
  const start = startRange.toString().length
  const endRange = document.createRange()
  endRange.selectNodeContents(el)
  endRange.setEnd(range.endContainer, range.endOffset)
  const end = endRange.toString().length
  const label = range.toString().replace(ZWSP_RE, '')
  return { start, end, label }
}

/** Character offset of the selection start within `el`'s visible text. */
export function getCursorOffset(el: HTMLElement): number {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return el.textContent?.length ?? 0
  const range = sel.getRangeAt(0)
  const preRange = document.createRange()
  preRange.selectNodeContents(el)
  preRange.setEnd(range.startContainer, range.startOffset)
  return preRange.toString().length
}

/**
 * The offsets in `el`'s visible text where an element child (a pill, a
 * link) ends. A word starts there too: a `#` typed right after a pill opens
 * the tag menu, though the pill's label precedes it in the text
 * (`findTriggerQuery`).
 */
export function elementEndOffsets(el: HTMLElement): Set<number> {
  const out = new Set<number>()
  let offset = 0
  // A run of emphasis is text: what is inside it counts (E1).
  for (const node of inlineNodes(el)) {
    offset += node.textContent?.length ?? 0
    if (node.nodeType === Node.ELEMENT_NODE) out.add(offset)
  }
  return out
}

/** `getCursorOffset`, when the selection is inside `el`; undefined otherwise. */
export function getCursorOffsetWithin(el: HTMLElement): number | undefined {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return undefined
  return getCursorOffset(el)
}

/** Client rect of the character position at `offset` in `el`'s visible
 * text. Offsets are the same ones `setCursorAt` / `deleteVisibleRange` take,
 * so a trigger index recorded by the editor (e.g. where an `@` was typed)
 * maps straight to a rect an autocomplete popup can anchor itself to.
 * Returns null when the offset can't be located or reports an empty box. */
export function getVisibleOffsetRect(el: HTMLElement, offset: number): DOMRect | null {
  try {
    const pos = locateVisibleOffset(el, offset)
    const range = document.createRange()
    range.setStart(pos.node, pos.offset)
    range.collapse(true)
    const rect = range.getBoundingClientRect()
    return rect.width || rect.height ? rect : null
  } catch {
    // why: offset out of range after a concurrent edit — caller falls back.
    return null
  }
}

/** Place the cursor at `offset` characters into `el`'s visible text.
 * When the offset lands inside a pill (atomic), snaps to just after it. */
export function setCursorAt(el: HTMLElement, offset: number): void {
  const sel = window.getSelection()
  if (!sel) return
  const pos = locateVisibleOffset(el, offset)
  const range = document.createRange()
  range.setStart(pos.node, pos.offset)
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
}

/**
 * A row whose text is one link, still being typed in (design-system D133):
 * the width of the whitespace before and after its link, which the link's
 * margins give back (`--sole-link-lead`, `--sole-link-trail`, outliner.css),
 * so the link stands where the pill row's text will and the tags after it
 * stay put as a space is typed, deleted or trimmed when the row is left.
 * With no link, the widths go.
 */
export function measureSoleLinkRoom(el: HTMLElement, link: Element | null): void {
  if (link === null || !el.contains(link)) {
    el.style.removeProperty('--sole-link-lead')
    el.style.removeProperty('--sole-link-trail')
    return
  }
  const width = (range: Range) => [...range.getClientRects()].reduce((sum, r) => sum + r.width, 0)
  const lead = document.createRange()
  lead.setStart(el, 0)
  lead.setEndBefore(link)
  const trail = document.createRange()
  trail.setStartAfter(link)
  trail.setEnd(el, el.childNodes.length)
  el.style.setProperty('--sole-link-lead', `${width(lead)}px`)
  el.style.setProperty('--sole-link-trail', `${width(trail)}px`)
}

/** Place the cursor at the very end of `el`'s contents. Robust against
 * trailing ZWSP nodes and pill atoms — unlike `setCursorAt(el, length)`,
 * which has to walk visible-character offsets and can land off-by-one
 * when the offset boundary falls inside an atomic pill. */
export function setCursorAtEnd(el: HTMLElement): void {
  // In code, the end is the text's: past the `<br>` a key would start a node of its own.
  if (isCodeEditor(el)) {
    normalizeCode(el)
    const length = el.firstChild?.textContent?.length ?? 0
    setCodeSelection(el, length)
    return
  }
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  sel.removeAllRanges()
  sel.addRange(range)
}

/** Select the whole of `el`'s contents, pills and chips included, as Cmd+A
 * in the editor does. A triple-click asks Chromium for the paragraph, and
 * the paragraph stops at an atomic pill (or collapses before one), so the
 * row selects itself (your report, 2026-10-10). */
export function selectAllContents(el: HTMLElement): void {
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  range.selectNodeContents(el)
  sel.removeAllRanges()
  sel.addRange(range)
}

/** Delete the visible-text range [from, to) from `el`, preserving pills
 * outside that range. */
export function deleteVisibleRange(el: HTMLElement, from: number, to: number): void {
  if (from >= to) return
  const start = locateVisibleOffset(el, from)
  const end = locateVisibleOffset(el, to)
  const range = document.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  range.deleteContents()
}

/**
 * Delete a typed `#query` once its tag is applied: the visible range from the
 * `#` at `from` to `to`, and the space before the `#` when that space would
 * be left dangling: at the start or the end of the text, or beside another
 * space. "Ana Costa #pessoa" leaves "Ana Costa", where it used to leave "Ana
 * Costa " and write `Ana Costa   :pessoa:`; "a #t b" leaves "a b"; "a  #tb"
 * leaves "a b". Returns the offset the caret belongs at.
 *
 * Offsets are visible ones, as for `deleteVisibleRange`: a pill counts as its
 * label, which is what the editor's `textContent` reads.
 */
/**
 * A caret left in an empty text node right after an atomic piece (a pill, a
 * web link) is drawn at the line's start: the node has no box. Give it the
 * zero-width space a caret beside a pill lands in, and put the caret after
 * it, so it shows right of the piece and ← and → step from there (your Inbox,
 * 2026-11-22: a tag taken right of a web link left the caret at the row's start).
 */
export function holdCaretBesideIsland(el: HTMLElement): void {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return
  const node = sel.focusNode
  if (!(node instanceof Text) || node.parentNode !== el || node.data !== '') return
  const before = node.previousSibling
  if (!(before instanceof HTMLElement) || before.contentEditable !== 'false') return
  node.data = ZWSP
  sel.collapse(node, 1)
}

export function deleteTagQuery(el: HTMLElement, from: number, to: number): number {
  const text = el.textContent ?? ''
  const space = (c: string | undefined) => c !== undefined && /\s/.test(c)
  const after = text[to]
  const dangling =
    space(text[from - 1]) && (from === 1 || after === undefined || space(after) || space(text[from - 2]))
  const start = dangling ? from - 1 : from
  deleteVisibleRange(el, start, to)
  return start
}

/** Insert a pill at the current selection. If `replaceFromOffset` is given,
 * deletes the visible range from there to the cursor first. Cursor lands
 * just after the pill. */
export function insertPillAtCursor(
  el: HTMLElement,
  id: string,
  label: string,
  replaceFromOffset?: number,
): void {
  const sel = window.getSelection()
  if (!sel) return
  if (replaceFromOffset !== undefined) {
    deleteVisibleRange(el, replaceFromOffset, getCursorOffset(el))
    setCursorAt(el, replaceFromOffset)
  }
  const pill = buildPill(id, label)
  if (sel.rangeCount === 0) {
    el.appendChild(pill)
  } else {
    const range = sel.getRangeAt(0)
    range.deleteContents()
    outsideIsland(range, el)
    range.insertNode(pill)
  }
  ensureTrailingTextNode(el)
  const after = document.createRange()
  after.setStartAfter(pill)
  after.collapse(true)
  sel.removeAllRanges()
  sel.addRange(after)
}

/** Insert an attachment chip at the current selection, the way
 * `insertPillAtCursor` lands a pill: atomic, cursor just after it. */
export function insertFileChipAtCursor(el: HTMLElement, path: string, label: string): void {
  const sel = window.getSelection()
  if (!sel) return
  const chip = buildFileChip(path, label)
  if (sel.rangeCount === 0) {
    el.appendChild(chip)
  } else {
    const range = sel.getRangeAt(0)
    range.deleteContents()
    outsideIsland(range, el)
    range.insertNode(chip)
  }
  ensureTrailingTextNode(el)
  const after = document.createRange()
  after.setStartAfter(chip)
  after.collapse(true)
  sel.removeAllRanges()
  sel.addRange(after)
}

/**
 * Append an attachment chip at the end of the editor's content, a space
 * before it when text ends flush (A2: a drop on a row, "Attach file…").
 * The editor DOM is the row's authority while mounted, so out-of-band
 * writes land here and persist through the editor's own input path —
 * callers dispatch an `input` event after.
 */
export function appendFileChip(el: HTMLElement, path: string, label: string): void {
  const text = (el.textContent ?? '').replace(ZWSP_RE, '')
  if (text !== '' && !/\s$/.test(text)) el.appendChild(document.createTextNode(' '))
  el.appendChild(buildFileChip(path, label))
  ensureTrailingTextNode(el)
}

/**
 * Remove the chip for `path` from the editor's DOM (the figure's Delete),
 * folding a doubled space the removal leaves. True when one was there;
 * callers dispatch an `input` event after, which persists the removal.
 */
export function removeFileChipFromEditor(el: HTMLElement, path: string): boolean {
  const chip = [...el.querySelectorAll<HTMLElement>('.file-chip')].find(c => c.dataset['filePath'] === path)
  if (!chip) return false
  removeAtomFromEditor(chip)
  return true
}

/**
 * Remove an atom (a chip, a web link's pill) from the editor's DOM, folding
 * a doubled space the removal leaves; callers dispatch an `input` event
 * after, which persists the removal.
 */
export function removeAtomFromEditor(chip: HTMLElement): void {
  const before = chip.previousSibling
  const after = chip.nextSibling
  chip.remove()
  const afterText = (after?.textContent ?? '').replace(ZWSP_RE, '')
  if (
    before?.nodeType === Node.TEXT_NODE &&
    after?.nodeType === Node.TEXT_NODE &&
    /\s$/.test(before.textContent ?? '') &&
    /^\s/.test(afterText)
  ) {
    // "a  b" where "a [chip] b" was: trim one of the doubled spaces.
    after.textContent = (after.textContent ?? '').replace(/^\s+/, '')
  } else if (before?.nodeType === Node.TEXT_NODE && afterText === '') {
    // "a [chip]" at the end: the separating space goes with the chip.
    before.textContent = (before.textContent ?? '').replace(/\s+$/, '')
  } else if (after?.nodeType === Node.TEXT_NODE && (before === null || before.textContent === '')) {
    // "[chip] a" at the start: likewise.
    after.textContent = (after.textContent ?? '').replace(/^\s+/, '')
  }
}

/**
 * Insert canonical content at the current selection, its links as live
 * pills and chips (A3: pasting what `serializeEditorDOM` copied). The
 * caret lands after the insert; the caller persists, the editor's input
 * path or its own.
 */
export function insertContentAtCursor(el: HTMLElement, content: string): void {
  const sel = window.getSelection()
  if (!sel) return
  const fragment = document.createDocumentFragment()
  appendPieces(fragment, linkPieces(content))
  const last = fragment.lastChild
  if (sel.rangeCount === 0) {
    el.appendChild(fragment)
  } else {
    const range = sel.getRangeAt(0)
    range.deleteContents()
    outsideIsland(range, el)
    range.insertNode(fragment)
  }
  ensureTrailingTextNode(el)
  if (last) {
    const after = document.createRange()
    after.setStartAfter(last)
    after.collapse(true)
    sel.removeAllRanges()
    sel.addRange(after)
  }
}

/**
 * The chip or web link beside a collapsed caret in `el`, on `side` of it,
 * or null — the arrow-key selection step an attachment chip shares with
 * pills (the user's two notes, 2026-10-04), and a web link's pill with the
 * chip (docs/plans/web-link-pill.md). A pure-ZWSP gap counts as adjacent:
 * the editor pads a trailing chip with one for the caret's sake.
 */
export function chipBesideCursor(el: HTMLElement, side: 'left' | 'right'): HTMLElement | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.getRangeAt(0).collapsed) return null
  if (!el.contains(sel.anchorNode)) return null
  const cursor = getCursorOffset(el)
  let offset = 0
  for (const node of el.childNodes) {
    const len = node.textContent?.length ?? 0
    if (node instanceof HTMLElement && (node.classList.contains('file-chip') || isWebPill(node))) {
      if (side === 'right' && atBoundary(el, cursor, offset, -1)) return node
      if (side === 'left' && atBoundary(el, cursor, offset + len, 1)) return node
    }
    offset += len
  }
  return null
}

/** Whether `cursor` sits at `edge`, ZWSPs between them included. */
function atBoundary(el: HTMLElement, cursor: number, edge: number, dir: -1 | 1): boolean {
  if (cursor === edge) return true
  const text = el.textContent ?? ''
  const [from, to] = dir === 1 ? [edge, cursor] : [cursor, edge]
  if (from > to) return false
  return from < to && text.slice(from, to).replace(ZWSP_RE, '') === ''
}

/** Park the collapsed caret beside `chip` — anchored on the node itself,
 *  never on visible offsets, which land off-by-one against atomic spans
 *  (the trap `setCursorAtEnd`'s note describes; Xavier's stuck
 *  left-to-right traversal, 2026-10-02). */
export function setCursorBesideChip(chip: HTMLElement, side: 'left' | 'right'): void {
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  if (side === 'left') range.setStartBefore(chip)
  else range.setStartAfter(chip)
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
}

/**
 * The canonical content of the current selection inside `el`, for the
 * clipboard: pills and chips come back as their `[[…]]` syntax, so a copy
 * holds the links the label alone would lose. Null when there is no
 * selection in `el`, or it holds no links — the native copy serves there.
 */
export function serializeSelection(el: HTMLElement): string | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null
  const range = sel.getRangeAt(0)
  if (!el.contains(range.commonAncestorContainer)) return null
  const holder = document.createElement('div')
  holder.appendChild(range.cloneContents())
  if (holder.querySelector('.inline-link, .file-chip, .web-link') === null) return null
  return serializeEditorDOM(holder)
}

/** Split the editor DOM at the current cursor position, returning the
 * canonical content before and after the cursor. A selection is cut out: the
 * head ends where it starts and the tail begins where it ends, so the text
 * it holds is in neither half. */
export function splitAtCursor(el: HTMLElement): { head: string; tail: string } {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) {
    return { head: serializeEditorDOM(el), tail: '' }
  }
  const range = sel.getRangeAt(0)
  const before = document.createRange()
  before.selectNodeContents(el)
  const after = document.createRange()
  after.selectNodeContents(el)
  const cutStart = outsideIslands(range.startContainer, range.startOffset, el)
  const cutEnd = range.collapsed ? cutStart : outsideIslands(range.endContainer, range.endOffset, el)
  before.setEnd(cutStart.startContainer, cutStart.startOffset)
  after.setStart(cutEnd.startContainer, cutEnd.startOffset)
  return {
    head: serializeEditorDOM(before.cloneContents()),
    tail: serializeEditorDOM(after.cloneContents()),
  }
}

/**
 * The boundary (a collapsed range) a cut at `node`/`offset` takes. A boundary
 * inside an atomic island (a pill, a chip) would clone the island into BOTH
 * halves: its data attributes serialize whole from a partial clone, so the
 * link would duplicate, one empty label and one mangled (the Inbox bug of
 * 2026-10-04). It snaps out of the island: at the island's start edge to
 * before it, where the caret shows; strictly inside to after it, the atomic
 * rule `locateVisibleOffset` documents. Both ends of a selection take it.
 */
function outsideIslands(node: Node, offset: number, el: HTMLElement): Range {
  const boundary = document.createRange()
  const island = atomicIslandAround(node, el)
  if (island === null) {
    boundary.setStart(node, offset)
  } else {
    const lead = document.createRange()
    lead.selectNodeContents(island)
    lead.setEnd(node, offset)
    if (lead.toString().replace(ZWSP_RE, '') === '') boundary.setStartBefore(island)
    else boundary.setStartAfter(island)
  }
  boundary.collapse(true)
  return boundary
}

/** The atoms of a row's editor: a pill, a chip, a web link. */
const ATOMIC_ISLANDS = '.inline-link, .file-chip, .web-link, .auto-link'

/** The pill, chip or web link that `node` sits inside, when it is one of
 *  `root`'s islands; null for a boundary already between them. */
function atomicIslandAround(node: Node, root: HTMLElement): HTMLElement | null {
  const start = node instanceof HTMLElement ? node : node.parentElement
  const island = start?.closest<HTMLElement>(ATOMIC_ISLANDS) ?? null
  return island !== null && island !== root && root.contains(island) ? island : null
}

// ---------------------------------------------------------------------------
// Inline code (C2, docs/plans/code-and-type.md)
// ---------------------------------------------------------------------------

function isInlineCode(node: Node): boolean {
  return node instanceof HTMLElement && node.tagName === 'CODE' && node.classList.contains('inline-code')
}

function isCodeMark(node: Node): boolean {
  return node instanceof HTMLElement && node.classList.contains('code-mark')
}

function buildCodeMark(): HTMLSpanElement {
  const mark = document.createElement('span')
  mark.className = 'code-mark'
  mark.textContent = '`'
  return mark
}

/** Inline code, built as `inlineCodeHtml` writes it. */
function buildInlineCode(text: string, mark: OrgCodeMark): HTMLElement {
  const code = document.createElement('code')
  code.className = 'inline-code'
  if (mark === '=') code.dataset['mark'] = '='
  code.append(buildCodeMark(), document.createTextNode(text), buildCodeMark())
  return code
}

/** What the editor holds, in text order. Links and chips keep their node. */
type ReadPiece =
  | { kind: 'text'; text: string; em: Emphasis[] }
  | { kind: 'code'; text: string; mark: OrgCodeMark; em: Emphasis[] }
  | { kind: 'link'; id: string; label: string; node: HTMLElement; em: Emphasis[] }
  | { kind: 'file'; path: string; label: string; node: HTMLElement; em: Emphasis[] }
  | { kind: 'web'; href: string; label: string; em: Emphasis[] }

function toInlinePiece(p: ReadPiece): InlinePiece {
  if (p.kind === 'link') return { kind: 'raw', text: formatOrgLink(p.id, p.label), em: p.em }
  if (p.kind === 'file') return { kind: 'raw', text: formatOrgFileLink(p.path, p.label), em: p.em }
  if (p.kind === 'web') return { kind: 'raw', text: formatOrgWebLink(p.href, p.label), em: p.em }
  return p.kind === 'code' ? { kind: 'code', text: p.text, mark: p.mark, em: p.em } : { kind: 'text', text: p.text, em: p.em }
}

interface DomPoint {
  node: Node
  offset: number
}

interface EditorRead {
  pieces: ReadPiece[]
  /**
   * Each point asked for, as an offset in the text the pieces draw as
   * (`contentToVisibleText`: a code span counts its two marks), or -1 when
   * the point isn't in the editor.
   */
  offsets: number[]
  /** The DOM already is what the pieces build: nothing to repair. */
  canonical: boolean
}

/** Text gathered in order, with the points that fall inside it. */
interface Sink {
  text: string
  points: Array<{ i: number; at: number }>
}

const newSink = (): Sink => ({ text: '', points: [] })

/**
 * Read the editor in text order, the way a save and a repair see it.
 *
 * Inside a code span, a character typed beside a mark lands in the mark's
 * text node (measured in the packaged app), so a mark is read by where its
 * backtick sits: in the opening mark, what comes before the backtick is
 * before the code and what comes after is the code's start; in the closing
 * mark, before is the code's end and after is after the code. A mark the
 * browser deleted is put back; a code span left empty goes. Pills and chips
 * inside a code span read as their labels: a link inside inline code is text.
 */
function readEditor(root: Node, points: readonly DomPoint[] = []): EditorRead {
  const pieces: ReadPiece[] = []
  const offsets = points.map(() => -1)
  let canonical = true
  let length = 0
  let out = newSink()
  // The styles of the run being read (E1).
  let em: Emphasis[] = []
  // Each point is placed once, where the walk first reaches it.
  const placed = new Set<number>()
  const place = (i: number, sink: Sink, at: number) => {
    placed.add(i)
    sink.points.push({ i, at })
  }

  /** Points at (`node`, `offset`) go into `sink` at its current end. */
  const pointsAt = (node: Node, offset: number, sink: Sink) => {
    points.forEach((p, i) => {
      if (!placed.has(i) && p.node === node && p.offset === offset) place(i, sink, sink.text.length)
    })
  }
  /** A text node's characters into `sink`, zero-width spaces dropped. */
  const addText = (node: Node, sink: Sink, from = 0, to?: number) => {
    const raw = node.textContent ?? ''
    const end = to ?? raw.length
    points.forEach((p, i) => {
      if (placed.has(i) || p.node !== node || p.offset < from || p.offset > end) return
      place(i, sink, sink.text.length + raw.slice(from, p.offset).replace(ZWSP_RE, '').length)
    })
    sink.text += raw.slice(from, end).replace(ZWSP_RE, '')
  }
  /** Every text node under `node` into `sink`, element points included. */
  const addAllText = (node: Node, sink: Sink) => {
    if (node.nodeType === Node.TEXT_NODE) {
      addText(node, sink)
      return
    }
    node.childNodes.forEach((child, ci) => {
      pointsAt(node, ci, sink)
      addAllText(child, sink)
    })
    pointsAt(node, node.childNodes.length, sink)
  }
  const resolve = (sink: Sink, base: number) => {
    for (const q of sink.points) offsets[q.i] = base + q.at
  }
  // The text gathered since the last piece starts at `length`, whichever
  // piece it joins.
  const flush = () => {
    resolve(out, length)
    if (out.text !== '') {
      const last = pieces[pieces.length - 1]
      if (last?.kind === 'text' && emphasisKey(last.em) === emphasisKey(em)) last.text += out.text
      else pieces.push({ kind: 'text', text: out.text, em })
      length += out.text.length
    }
    out = newSink()
  }
  /** A link or a chip: whole, its points before or after it. */
  const island = (el: HTMLElement, piece: ReadPiece, label: string) => {
    flush()
    points.forEach((p, i) => {
      if (placed.has(i) || !el.contains(p.node)) return
      placed.add(i)
      offsets[i] = p.offset === 0 && (p.node === el || p.node === el.firstChild) ? length : length + label.length
    })
    pieces.push(piece)
    length += label.length
  }

  const readCode = (code: HTMLElement, nested: boolean) => {
    const zones = { before: newSink(), body: newSink(), after: newSink() }
    let zone: keyof typeof zones = 'before'
    const kids = Array.from(code.childNodes)
    const shaped =
      !nested &&
      kids.length >= 3 &&
      isCodeMark(kids[0]!) && kids[0]!.textContent === '`' &&
      isCodeMark(kids[kids.length - 1]!) && kids[kids.length - 1]!.textContent === '`' &&
      kids.slice(1, -1).every((n) => n.nodeType === Node.TEXT_NODE && !(n.textContent ?? '').includes(ZWSP))
    if (!shaped) canonical = false
    kids.forEach((child, ci) => {
      pointsAt(code, ci, zones[zone])
      if (isCodeMark(child)) {
        const text = child.firstChild ?? child
        const t = child.textContent ?? ''
        const tick = t.indexOf('`')
        // A point on the mark element itself, as one on its text.
        pointsAt(child, 0, zones[zone])
        if (zone === 'after') {
          // A third mark: its text without the backtick, after the code.
          addText(text, zones.after, 0, tick < 0 ? t.length : tick)
          if (tick >= 0) addText(text, zones.after, tick + 1)
        } else {
          const [outer, inner] = (zone === 'before' ? ['before', 'body'] : ['body', 'after']) as [keyof typeof zones, keyof typeof zones]
          if (tick < 0) {
            // The backtick was typed over: what replaced it is outside the code.
            addText(text, zones[zone === 'before' ? 'before' : 'after'])
          } else {
            addText(text, zones[outer], 0, tick)
            addText(text, zones[inner], tick + 1)
          }
          zone = inner
        }
        pointsAt(child, child.childNodes.length, zones[zone])
        return
      }
      // Code with its opening mark gone starts at its first text.
      if (zone === 'before') zone = 'body'
      if (child.nodeType !== Node.TEXT_NODE) canonical = false
      addAllText(child, zones[zone])
    })
    pointsAt(code, kids.length, zones[zone])

    // Before the code: more of the text outside.
    for (const q of zones.before.points) out.points.push({ i: q.i, at: out.text.length + q.at })
    out.text += zones.before.text
    flush()
    const body = zones.body
    if (body.text === '') {
      canonical = false
      resolve(body, length)
    } else {
      resolve(body, length + 1)
      pieces.push({ kind: 'code', text: body.text, mark: code.dataset['mark'] === '=' ? '=' : '~', em })
      length += body.text.length + 2
    }
    out = zones.after
  }

  const walk = (parent: Node, nested: boolean) => {
    parent.childNodes.forEach((child, ci) => {
      pointsAt(parent, ci, out)
      if (child.nodeType === Node.TEXT_NODE) {
        // A typing anchor typed into (E1): its zero-width space goes.
        const t = child.textContent ?? ''
        if (t.includes(ZWSP) && t.replace(ZWSP_RE, '') !== '') canonical = false
        addText(child, out)
        return
      }
      if (!(child instanceof HTMLElement)) return
      if (child.classList.contains('inline-link') && child.dataset['linkId']) {
        const label = child.textContent ?? ''
        island(child, { kind: 'link', id: child.dataset['linkId'], label, node: child, em }, label)
      } else if (child.classList.contains('file-chip') && child.dataset['linkId']) {
        // A mention of a file node, drawn as its chip: written as the link.
        const label = child.textContent ?? ''
        island(child, { kind: 'link', id: child.dataset['linkId'], label, node: child, em }, label)
      } else if (child.classList.contains('file-chip') && child.dataset['filePath']) {
        const label = child.textContent ?? ''
        island(child, { kind: 'file', path: child.dataset['filePath'], label, node: child, em }, label)
      } else if (isEmphasis(child)) {
        // A run of emphasis (E1): one, directly in the editor, with styles
        // its neighbour doesn't share, holding something, and no zero-width
        // space (a typing anchor, read once typed into).
        const own = emphasisOf(child as HTMLElement)
        const prev = child.previousSibling
        if (
          nested || em.length > 0 || own.length === 0 || child.className !== emphasisClass(own) ||
          (prev !== null && isEmphasis(prev) && emphasisKey(emphasisOf(prev as HTMLElement)) === emphasisKey(own)) ||
          (child.textContent ?? '').includes(ZWSP)
        ) canonical = false
        flush()
        const outer = em
        const before = pieces.length
        em = sortEmphasis([...outer, ...own])
        walk(child, nested)
        flush()
        em = outer
        if (pieces.length === before) canonical = false
      } else if (isWebLink(child)) {
        // A web link's pill: whole, as a link to a node is. Its label is
        // its text; one the browser emptied goes.
        const label = (child.textContent ?? '').replace(ZWSP_RE, '')
        const shape = child.firstChild
        if (nested || child.childNodes.length !== 1 || !(shape instanceof HTMLElement) || !shape.classList.contains('web-link-label')) canonical = false
        if (label === '') canonical = false
        else island(child, { kind: 'web', href: child.dataset['href'] ?? '', label, em }, label)
      } else if (isInlineCode(child)) {
        readCode(child, nested)
      } else if (isCodeMark(child)) {
        // A mark outside any code: its backtick goes, any other text stays.
        canonical = false
        const t = child.textContent ?? ''
        const tick = t.indexOf('`')
        const text = child.firstChild ?? child
        if (tick < 0) addText(text, out)
        else {
          addText(text, out, 0, tick)
          addText(text, out, tick + 1)
        }
      } else if (isAutoLink(child)) {
        if (nested) canonical = false
        addAllText(child, out)
      } else {
        // A <br>, or a wrapper the browser made: its text stays, it goes.
        canonical = false
        walk(child, true)
      }
    })
    pointsAt(parent, parent.childNodes.length, out)
  }

  walk(root, false)
  flush()
  // Backticks typed around text: code, from the next repair.
  if (pieces.some((p) => p.kind === 'text' && backtickPieces(p.text).some((q) => q.kind === 'code'))) canonical = false
  return { pieces, offsets, canonical }
}

/** Rebuild `el` from what `readEditor` read: typed backtick pairs as code, links and chips the same nodes. */
function rebuildEditor(el: HTMLElement, pieces: readonly ReadPiece[], anchorAt = -1): Text | null {
  const fragment = document.createDocumentFragment()
  let anchor: Text | null = null
  let k = 0
  // A run of neighbours with the same styles in one `span.em` (E1).
  while (k < pieces.length) {
    const em = pieces[k]!.em
    const key = emphasisKey(em)
    const host: Node = em.length === 0 ? fragment : fragment.appendChild(buildEmphasis(em))
    for (; k < pieces.length && emphasisKey(pieces[k]!.em) === key; k++) {
      const p = pieces[k]!
      if (k === anchorAt) {
        anchor = document.createTextNode(ZWSP)
        host.appendChild(anchor)
      } else if (p.kind === 'text') {
        for (const q of backtickPieces(p.text)) {
          host.appendChild(q.kind === 'code' ? buildInlineCode(q.text, '~') : document.createTextNode(q.text))
        }
      } else if (p.kind === 'code') {
        host.appendChild(buildInlineCode(p.text, p.mark))
      } else if (p.kind === 'web') {
        host.appendChild(buildWebLink(p.href, p.label))
      } else {
        host.appendChild(p.node)
      }
    }
  }
  el.replaceChildren(fragment)
  ensureTrailingTextNode(el)
  return anchor
}

/** The selection in `el` as offsets in its text, as `getCursorOffset` counts them; null when it isn't there. */
export function selectionOffsets(el: HTMLElement): [number, number] | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return null
  const range = sel.getRangeAt(0)
  const upTo = (node: Node, offset: number) => {
    const pre = document.createRange()
    pre.selectNodeContents(el)
    pre.setEnd(node, offset)
    return pre.toString().length
  }
  return [upTo(range.startContainer, range.startOffset), upTo(range.endContainer, range.endOffset)]
}

/** Select from `start` to `end`, offsets in the editor's text. */
export function selectOffsets(el: HTMLElement, start: number, end: number): void {
  const sel = window.getSelection()
  if (!sel) return
  const a = locateVisibleOffset(el, start)
  const b = end === start ? a : locateVisibleOffset(el, end)
  const range = document.createRange()
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  sel.removeAllRanges()
  sel.addRange(range)
}

/** The selection in `el` as points, or none. */
function selectionPoints(el: HTMLElement): DomPoint[] {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return []
  const range = sel.getRangeAt(0)
  return [
    { node: range.startContainer, offset: range.startOffset },
    { node: range.endContainer, offset: range.endOffset },
  ]
}

/**
 * After an input, put the code spans back in shape: a character typed into
 * a hidden mark moves to its side of it, a deleted mark comes back, a span
 * left empty goes, and text the user has just closed in backticks becomes
 * code. The caret keeps its place in the text. Skipped mid-composition,
 * where the input method owns the text node; run again at its end. Returns
 * whether the DOM changed: the content does not (`serializeEditorDOM` reads
 * the same pieces either way), except that new code is code.
 */
export function repairInlineCode(el: HTMLElement, opts: { event?: Event } = {}): boolean {
  if ((opts.event as InputEvent | undefined)?.isComposing) return false
  const points = selectionPoints(el)
  const read = readEditor(el, points)
  // Whatever this input is, the window of the auto-space ends with it; a
  // space typed first is the one the auto-space stands in for.
  const kept = autoSpace
  autoSpace = null
  if (kept !== null && swallowTypedSpace(el, read, opts.event, kept)) return true
  if (closeTypedEmphasis(el, read, opts.event)) return true
  if (closeTypedCode(el, read, opts.event)) return true
  if (read.canonical) return false
  rebuildEditor(el, read.pieces)
  const [start, end] = read.offsets
  if (start !== undefined && start >= 0) selectOffsets(el, start, end !== undefined && end >= 0 ? end : start)
  return true
}

/**
 * The closing backtick just typed: when it closes code at the caret, the
 * code is made and a space follows it, the caret after the space, so the
 * next word doesn't touch the code. No second space when whitespace
 * already follows the caret. Only a typed backtick (`insertText`), so
 * pasted text and text read from the file stay as they are. The space
 * lands in the same input as the backtick, so it is part of the same edit.
 * False when nothing was done here: the caller's repair then makes the code.
 */
function closeTypedCode(el: HTMLElement, read: EditorRead, event: Event | undefined): boolean {
  const input = event as InputEvent | undefined
  if (input?.inputType !== 'insertText' || input.data !== '`') return false
  const [start, end] = read.offsets
  if (start === undefined || start < 0 || start !== end) return false
  let base = 0
  for (let k = 0; k < read.pieces.length; k++) {
    const p = read.pieces[k]!
    const len = visibleLength(p)
    if (p.kind === 'text' && start > base && start <= base + len) {
      const at = start - base
      if (!findBacktickSpans(p.text).some((span) => span.end === at)) return false
      const next = at < p.text.length ? p.text[at] : read.pieces[k + 1]?.kind === 'text' ? (read.pieces[k + 1] as { text: string }).text[0] : undefined
      if (next !== undefined && /\s/.test(next)) return false
      const pieces = read.pieces.slice()
      pieces[k] = { ...p, text: `${p.text.slice(0, at)} ${p.text.slice(at)}` }
      rebuildEditor(el, pieces)
      selectOffsets(el, start + 1, start + 1)
      keepAutoSpace(el, start + 1)
      return true
    }
    base += len
  }
  return false
}

/**
 * The space `closeTypedCode` added, while the very next input could still
 * be a typed space that it stands in for: the caret's offset just after it.
 * Any other input, and any move of the caret, ends the window.
 */
let autoSpace: { el: HTMLElement; at: number } | null = null
let watchingAutoSpace = false

function keepAutoSpace(el: HTMLElement, at: number): void {
  autoSpace = { el, at }
  if (watchingAutoSpace) return
  watchingAutoSpace = true
  document.addEventListener('selectionchange', () => {
    if (autoSpace === null) return
    const sel = selectionOffsets(autoSpace.el)
    if (sel === null || sel[0] !== autoSpace.at || sel[1] !== autoSpace.at) autoSpace = null
  })
}

/**
 * A single space typed with the caret right after the auto-space: the row
 * keeps the one space, the caret stays after it. The window closes with it,
 * so a second space typed after lands as typed.
 */
function swallowTypedSpace(el: HTMLElement, read: EditorRead, event: Event | undefined, kept: { el: HTMLElement; at: number }): boolean {
  const input = event as InputEvent | undefined
  if (kept.el !== el || input?.inputType !== 'insertText' || input.data !== ' ') return false
  const [start, end] = read.offsets
  if (start !== kept.at + 1 || end !== start) return false
  let base = 0
  for (let k = 0; k < read.pieces.length; k++) {
    const p = read.pieces[k]!
    const len = visibleLength(p)
    if (p.kind === 'text' && kept.at - 1 >= base && start <= base + len) {
      const from = kept.at - 1 - base
      if (p.text.slice(from, from + 2) !== '  ') return false
      const pieces = read.pieces.slice()
      pieces[k] = { ...p, text: p.text.slice(0, from) + p.text.slice(from + 1) }
      rebuildEditor(el, pieces)
      selectOffsets(el, kept.at, kept.at)
      return true
    }
    base += len
  }
  return false
}

/** A piece's length in the editor's visible text. */
function visibleLength(p: ReadPiece): number {
  return p.kind === 'code' ? p.text.length + 2 : p.kind === 'text' ? p.text.length : p.label.length
}

/**
 * A closing marker just typed (E1): when Org's rule reads an emphasis
 * ending at the caret in the text it was typed into, `*bold*` becomes bold,
 * its markers go, and the caret waits just after it, outside, on an anchor:
 * what is typed next is plain. Only at the caret, so text read from the
 * file, or pasted, stays as it is.
 */
function closeTypedEmphasis(el: HTMLElement, read: EditorRead, event: Event | undefined): boolean {
  const input = event as InputEvent | undefined
  if (input?.inputType !== 'insertText' || input.data === null || input.data.length !== 1) return false
  const [start, end] = read.offsets
  if (start === undefined || start < 0 || start !== end) return false
  let base = 0
  for (let k = 0; k < read.pieces.length; k++) {
    const p = read.pieces[k]!
    const len = visibleLength(p)
    if (p.kind === 'text' && start > base && start <= base + len) {
      const span = emphasisClosedAt(p.text, start - base)
      if (span === null) return false
      const m = emphasisMark(span.em).length
      const parts: ReadPiece[] = [
        { kind: 'text', text: p.text.slice(0, span.start), em: p.em },
        { kind: 'text', text: p.text.slice(span.start + m, span.end - m), em: sortEmphasis([...p.em, span.em]) },
        { kind: 'text', text: '\u200B', em: p.em },
        { kind: 'text', text: p.text.slice(span.end), em: p.em },
      ]
      const kept = parts.filter((q, i) => i === 2 || (q.kind === 'text' && q.text !== ''))
      const pieces = [...read.pieces.slice(0, k), ...kept, ...read.pieces.slice(k + 1)]
      const anchor = rebuildEditor(el, pieces, k + kept.indexOf(parts[2]!))
      placeCaret(anchor)
      return true
    }
    base += len
  }
  return false
}

/** The caret just after a typing anchor's zero-width space. */
function placeCaret(anchor: Text | null): void {
  const sel = window.getSelection()
  if (!anchor || !sel) return
  const range = document.createRange()
  range.setStart(anchor, anchor.length)
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
}

/**
 * Cmd+B, Cmd+I, Cmd+U, Cmd+Shift+X (E1) and Cmd+Shift+H (highlight,
 * docs/plans/selection-toolbar.md). On a selection: `style` goes on every
 * character, pill and code span in it, or comes off when all of them have
 * it; the spaces at the selection's ends stay as they are. A pill takes
 * highlight only between highlighted text, as the file can hold it
 * (`settleHighlight`), so it doesn't count toward "all of them". With the
 * caret alone it sets the style for what is typed next, from the styles
 * before the caret: an anchor holds the caret, and the text typed into it
 * takes them. Refused (the caller rings the bell) inside code, which takes
 * no emphasis of its own, or on a selection of nothing but spaces (or of
 * pills alone, for highlight).
 */
export function toggleEmphasis(el: HTMLElement, style: Emphasis): 'changed' | 'refused' {
  const read = readEditor(el, selectionPoints(el))
  const [s, e] = read.offsets
  if (s === undefined || e === undefined || s < 0 || e < 0) return 'refused'

  // The text as units: each character, code span and link whole, with its styles.
  type Unit = { piece: ReadPiece; ch: string | null; at: number; len: number; em: Emphasis[] }
  const units: Unit[] = []
  let at = 0
  for (const p of read.pieces) {
    if (p.kind === 'text') for (const ch of p.text) units.push({ piece: p, ch, at: at++, len: 1, em: p.em })
    else {
      units.push({ piece: p, ch: null, at, len: visibleLength(p), em: p.em })
      at += visibleLength(p)
    }
  }

  if (s === e) {
    // A label is text alone: what is typed in it takes the link's styles.
    if (caretInInlineCode(el, s) || units.some((u) => u.piece.kind === 'web' && u.at < s && s < u.at + u.len)) return 'refused'
    // The styles typing would take here: the character's before the caret,
    // or the one's after it at the start.
    const before = units.find((u) => u.at < s && u.at + u.len >= s && u.at + u.len === s) ?? null
    const after = units.find((u) => u.at === s) ?? null
    const now = (before ?? after)?.em ?? []
    const next = now.includes(style) ? now.filter((x) => x !== style) : sortEmphasis([...now, style])
    const pieces: ReadPiece[] = []
    let anchorAt = -1
    const pushChar = (u: Unit) => {
      const last = pieces[pieces.length - 1]
      if (last?.kind === 'text' && emphasisKey(last.em) === emphasisKey(u.em) && anchorAt !== pieces.length - 1) last.text += u.ch!
      else pieces.push({ kind: 'text', text: u.ch!, em: u.em })
    }
    const anchor = () => {
      anchorAt = pieces.length
      pieces.push({ kind: 'text', text: '\u200B', em: next })
    }
    for (const u of units) {
      if (u.at === s && anchorAt < 0) anchor()
      if (u.ch !== null) pushChar(u)
      else pieces.push(u.piece)
    }
    if (anchorAt < 0) anchor()
    placeCaret(rebuildEditor(el, pieces, anchorAt))
    return 'changed'
  }

  const picked = units.filter((u) => u.at < e && u.at + u.len > s)
  while (picked.length > 0 && picked[0]!.ch !== null && /\s/u.test(picked[0]!.ch!)) picked.shift()
  while (picked.length > 0 && picked[picked.length - 1]!.ch !== null && /\s/u.test(picked[picked.length - 1]!.ch!)) picked.pop()
  const judged = style === 'highlight' ? picked.filter((u) => !isAtom(u.piece)) : picked
  if (judged.length === 0) return 'refused'
  const on = !judged.every((u) => u.em.includes(style))
  for (const u of picked) u.em = on ? sortEmphasis([...u.em, style]) : u.em.filter((x) => x !== style)

  const pieces: ReadPiece[] = []
  for (const u of units) {
    const last = pieces[pieces.length - 1]
    if (u.ch === null) pieces.push({ ...u.piece, em: u.em })
    else if (last?.kind === 'text' && emphasisKey(last.em) === emphasisKey(u.em)) last.text += u.ch
    else pieces.push({ kind: 'text', text: u.ch, em: u.em })
  }
  rebuildEditor(el, style === 'highlight' ? settleHighlight(pieces, isAtom) : pieces)
  syncAutoLinks(el, null)
  // Emphasis adds no characters: the selection stays where it was.
  selectOffsets(el, s, e)
  return 'changed'
}


// A composition (an accent's dead key, an input method) writes into the text
// node Chrome picks for the caret, and from just inside a code span's start,
// just after it, or before one with no text in front, that is a hidden mark:
// the text being composed would be drawn transparent until it is committed
// (measured with CDP's composition, 2026-10-05). So at its start the caret
// moves onto a zero-width anchor on its side of the mark, and at its end the
// anchor's space goes.
const compositionAnchors = new Set<Text>()

/** `el`'s children, a run of emphasis read as its own children (E1). */
function inlineNodes(el: HTMLElement): ChildNode[] {
  const out: ChildNode[] = []
  for (const node of Array.from(el.childNodes)) {
    if (isEmphasis(node)) out.push(...Array.from(node.childNodes))
    else out.push(node)
  }
  return out
}

/** At a composition's start: move a caret beside a mark onto an anchor. */
export function anchorComposition(el: HTMLElement): void {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed || !el.contains(sel.anchorNode)) return
  const caret = getCursorOffset(el)
  let offset = 0
  for (const node of inlineNodes(el)) {
    const len = node.textContent?.length ?? 0
    if (isInlineCode(node)) {
      const code = node as HTMLElement
      const host = code.parentNode!
      const prev = code.previousSibling
      const textBefore = prev?.nodeType === Node.TEXT_NODE && (prev.textContent ?? '').replace(ZWSP_RE, '') !== ''
      let parent: Node | null = null
      let before: Node | null = null
      if (caret === offset + 1) [parent, before] = [code, code.childNodes[1] ?? null]
      else if (caret === offset + len) [parent, before] = [host, code.nextSibling]
      else if (caret === offset && !textBefore) [parent, before] = [host, code]
      if (parent) {
        const anchor = document.createTextNode(ZWSP)
        parent.insertBefore(anchor, before)
        compositionAnchors.add(anchor)
        const range = document.createRange()
        range.setStart(anchor, 1)
        range.collapse(true)
        sel.removeAllRanges()
        sel.addRange(range)
        return
      }
    }
    offset += len
  }
}

/** At a composition's end: the anchors' spaces go, the caret staying by what was typed. */
export function releaseCompositionAnchors(): void {
  for (const anchor of compositionAnchors) {
    compositionAnchors.delete(anchor)
    if (!anchor.isConnected) continue
    const sel = window.getSelection()
    const focus = sel && sel.rangeCount > 0 && sel.focusNode === anchor ? sel.focusOffset : null
    const text = anchor.textContent ?? ''
    anchor.textContent = text.replace(ZWSP_RE, '')
    if (focus !== null && sel) {
      const range = document.createRange()
      range.setStart(anchor, text.slice(0, focus).replace(ZWSP_RE, '').length)
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
    }
  }
}

/**
 * Where each code span's text sits in `el`'s visible text: from just after
 * its opening mark to just before its closing one. A caret at either end
 * is inside the code.
 */
export function inlineCodeRanges(el: HTMLElement): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = []
  let offset = 0
  for (const node of inlineNodes(el)) {
    const len = node.textContent?.length ?? 0
    if (isInlineCode(node)) out.push({ start: offset + 1, end: offset + len - 1 })
    offset += len
  }
  return out
}

/** Whether a caret at `offset` would type into code. */
export function caretInInlineCode(el: HTMLElement, offset: number): boolean {
  return inlineCodeRanges(el).some((r) => offset >= r.start && offset <= r.end)
}

/** Whether the character at `index` of `el`'s visible text is code. */
export function charInInlineCode(el: HTMLElement, index: number): boolean {
  return inlineCodeRanges(el).some((r) => index >= r.start && index < r.end)
}

/**
 * Backspace or Delete beside a code span's hidden mark: the caret steps
 * across the mark, and the key goes on to delete the character beyond it,
 * natively. From just after the code, Backspace deletes its last
 * character; from its inside start, the character before it (or merges the
 * rows, at the row's start). The marks are never deleted alone. Returns
 * whether the caret moved; the caller's own handling of the key follows.
 */
export function stepOverCodeMark(el: HTMLElement, key: 'Backspace' | 'Delete'): boolean {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed || !el.contains(sel.anchorNode)) return false
  const caret = getCursorOffset(el)
  for (const r of inlineCodeRanges(el)) {
    const before = r.start - 1
    const after = r.end + 1
    const to =
      key === 'Backspace'
        ? caret === after ? r.end : caret === r.start ? before : null
        : caret === before ? r.start : caret === r.end ? after : null
    if (to !== null) {
      setCursorAt(el, to)
      return true
    }
  }
  return false
}

/**
 * Cmd+E. On a selection: its characters become code, one span with any code
 * they touch, or text again when every one of them already is code. The
 * spaces at the selection's ends stay text. With the caret inside a code
 * span and nothing selected, that span becomes text. Refused (the caller
 * rings the bell) with the caret outside code, or a selection holding a
 * link or a chip: a link can't be code.
 */
export function toggleInlineCode(el: HTMLElement): 'changed' | 'refused' {
  const read = readEditor(el, selectionPoints(el))
  const [s, e] = read.offsets
  if (s === undefined || e === undefined || s < 0 || e < 0) return 'refused'
  const units = charUnits(read.pieces)
  const chars = units.filter((u): u is CharUnit => u.kind === 'char')

  let picked: CharUnit[]
  if (s === e) {
    // The caret: the code span it is inside, whole.
    let first = -1
    let last = -1
    let base = 0
    for (const p of read.pieces) {
      const len = p.kind === 'code' ? p.text.length + 2 : p.kind === 'text' ? p.text.length : p.label.length
      if (p.kind === 'code' && s >= base + 1 && s <= base + len - 1) {
        first = base + 1
        last = base + len - 2
        break
      }
      base += len
    }
    if (first < 0) return 'refused'
    picked = chars.filter((c) => c.at >= first && c.at <= last)
  } else {
    if (units.some((u) => u.kind === 'island' && u.at < e && u.at + u.len > s)) return 'refused'
    picked = chars.filter((c) => c.at >= s && c.at < e)
    while (picked.length > 0 && /\s/u.test(picked[0]!.ch)) picked.shift()
    while (picked.length > 0 && /\s/u.test(picked[picked.length - 1]!.ch)) picked.pop()
    if (picked.length === 0) return 'refused'
  }
  const makeCode = !picked.every((c) => c.code)
  const chosen = new Set(picked)
  for (const c of picked) c.code = makeCode

  const { pieces, newAt } = piecesOfUnits(units, (u) => (chosen.has(u) && makeCode ? '~' : u.mark))
  rebuildEditor(el, pieces)
  syncAutoLinks(el, null)
  if (s === e) {
    selectOffsets(el, s - 1, s - 1)
  } else {
    selectOffsets(el, newAt.get(picked[0]!)!, newAt.get(picked[picked.length - 1]!)! + 1)
  }
  return 'changed'
}

/**
 * Clear formatting (docs/plans/selection-toolbar.md): every style and code
 * off the selected text, a pill's styles too; the pills and their links
 * stay. Refused (the bell) with no selection, or one with nothing to clear.
 */
export function clearFormatting(el: HTMLElement): 'changed' | 'refused' {
  const read = readEditor(el, selectionPoints(el))
  const [s, e] = read.offsets
  if (s === undefined || e === undefined || s < 0 || e < 0 || s === e) return 'refused'
  const units = charUnits(read.pieces)
  const picked = units.filter((u) => u.at < e && u.at + (u.kind === 'island' ? u.len : 1) > s)
  if (!picked.some((u) => (u.kind === 'char' ? u.code || u.em.length > 0 : u.piece.em.length > 0))) return 'refused'
  for (const u of picked) {
    if (u.kind === 'char') {
      u.code = false
      u.em = []
    } else {
      u.piece = { ...u.piece, em: [] }
    }
  }
  const { pieces, newAt } = piecesOfUnits(units, (u) => u.mark)
  rebuildEditor(el, settleHighlight(pieces, isAtom))
  syncAutoLinks(el, null)
  const first = picked[0]!
  const last = picked[picked.length - 1]!
  selectOffsets(el, newAt.get(first)!, newAt.get(last)! + (last.kind === 'island' ? last.len : 1))
  return 'changed'
}

/**
 * The web link a selection in `el` covers, and nothing beside it but spaces,
 * or null: Link on a selected link edits its address. A selection reaching
 * past the link, or touching none, gives null.
 */
export function selectWebLinkAround(el: HTMLElement): { href: string; label: string } | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null
  const range = sel.getRangeAt(0)
  if (!el.contains(range.commonAncestorContainer)) return null
  const holder = document.createElement('div')
  holder.appendChild(range.cloneContents())
  const links = holder.querySelectorAll<HTMLElement>('.web-link')
  if (links.length !== 1 || holder.querySelector('.inline-link, .file-chip, .auto-link') !== null) return null
  const link = links[0]!
  if ((holder.textContent ?? '').replace(ZWSP_RE, '').trim() !== (link.textContent ?? '').trim()) return null
  return { href: link.dataset['href']!, label: (link.textContent ?? '').replace(ZWSP_RE, '') }
}

/**
 * Link the selection in `el` to the web address `href`: a paste of one over
 * selected text, or the Link picker. Its text becomes one link's label, the
 * spaces at its ends staying outside, with the styles all of it had; links
 * it touches are taken in whole. A selection within one link gives that link
 * the address. Refused (a paste goes in as text, the picker rings the bell)
 * on a selection holding a pill, a chip or code, or only spaces.
 */
export function linkSelection(el: HTMLElement, href: string): 'changed' | 'refused' {
  const read = readEditor(el, selectionPoints(el))
  const [s, e] = read.offsets
  if (s === undefined || e === undefined || s < 0 || e < 0 || s === e) return 'refused'
  const units = charUnits(read.pieces)
  const within = units.find((u) => u.kind === 'island' && u.piece.kind === 'web' && u.at <= s && e <= u.at + u.len)
  if (within !== undefined && within.kind === 'island') {
    within.piece = { ...within.piece, href } as ReadPiece
    const { pieces } = piecesOfUnits(units, (u) => u.mark)
    rebuildEditor(el, pieces)
    selectOffsets(el, s, e)
    return 'changed'
  }
  const picked = units.filter((u) => u.at < e && u.at + (u.kind === 'island' ? u.len : 1) > s)
  const blank = (u: Unit) => u.kind === 'char' && /\s/u.test(u.ch)
  while (picked.length > 0 && blank(picked[0]!)) picked.shift()
  while (picked.length > 0 && blank(picked[picked.length - 1]!)) picked.pop()
  if (picked.length === 0) return 'refused'
  if (picked.some((u) => (u.kind === 'island' ? u.piece.kind !== 'web' : u.code))) return 'refused'
  const emOf = (u: Unit) => (u.kind === 'char' ? u.em : u.piece.em)
  const label = picked.map((u) => (u.kind === 'char' ? u.ch : pieceText(u.piece))).join('').replace(ZWSP_RE, '')
  const em = EMPHASES.filter((style) => picked.every((u) => emOf(u).includes(style)))
  const link: Unit = { kind: 'island', piece: { kind: 'web', href, label, em }, at: picked[0]!.at, len: label.length }
  const first = units.indexOf(picked[0]!)
  const last = units.indexOf(picked[picked.length - 1]!)
  const { pieces, newAt } = piecesOfUnits([...units.slice(0, first), link, ...units.slice(last + 1)], (u) => u.mark)
  rebuildEditor(el, settleHighlight(pieces, isAtom))
  syncAutoLinks(el, null)
  const at = newAt.get(link)!
  selectOffsets(el, at, at + label.length)
  return 'changed'
}

/** The web links a selection in `el` touches, as text again, their styles kept. Refused when it touches none. */
export function unlinkSelection(el: HTMLElement): 'changed' | 'refused' {
  const read = readEditor(el, selectionPoints(el))
  const [s, e] = read.offsets
  if (s === undefined || e === undefined || s < 0 || e < 0) return 'refused'
  const units = charUnits(read.pieces)
  const touched = (u: Unit) =>
    u.kind === 'island' && u.piece.kind === 'web' && (s === e ? u.at <= s && s <= u.at + u.len : u.at < e && u.at + u.len > s)
  if (!units.some(touched)) return 'refused'
  const out: Unit[] = units.flatMap((u): Unit[] =>
    touched(u) && u.kind === 'island'
      ? [...pieceText(u.piece)].map((ch, i): Unit => ({ kind: 'char', ch, code: false, mark: '~', at: u.at + i, em: u.piece.em }))
      : [u],
  )
  const { pieces } = piecesOfUnits(out, (u) => u.mark)
  rebuildEditor(el, pieces)
  syncAutoLinks(el, null)
  selectOffsets(el, s, e)
  return 'changed'
}

/**
 * What the selection in `el` has, for the selection toolbar: the styles on
 * all of it (its end spaces aside, and pills aside for highlight, as the
 * shortcuts judge), and whether all of it is code. Null with no selection.
 */
export function selectionStyles(el: HTMLElement): { em: Emphasis[]; code: boolean } | null {
  const read = readEditor(el, selectionPoints(el))
  const [s, e] = read.offsets
  if (s === undefined || e === undefined || s < 0 || e < 0 || s === e) return null
  const picked = charUnits(read.pieces).filter((u) => u.at < e && u.at + (u.kind === 'island' ? u.len : 1) > s)
  const blank = (u: Unit) => u.kind === 'char' && /\s/u.test(u.ch)
  while (picked.length > 0 && blank(picked[0]!)) picked.shift()
  while (picked.length > 0 && blank(picked[picked.length - 1]!)) picked.pop()
  if (picked.length === 0) return { em: [], code: false }
  const emOf = (u: Unit) => (u.kind === 'char' ? u.em : u.piece.em)
  const em = EMPHASES.filter((style) => {
    const judged = style === 'highlight' ? picked.filter((u) => u.kind === 'char') : picked
    return judged.length > 0 && judged.every((u) => emOf(u).includes(style))
  })
  const code = picked.every((u) => u.kind === 'char' && u.code)
  return { em, code }
}

/** The selected text in `el` as it reads: code without its marks, a pill as its label. */
export function selectedText(el: HTMLElement): string {
  const read = readEditor(el, selectionPoints(el))
  const [s, e] = read.offsets
  if (s === undefined || e === undefined || s < 0 || e < 0) return ''
  return charUnits(read.pieces)
    .filter((u) => u.at < e && u.at + (u.kind === 'island' ? u.len : 1) > s)
    .map((u) => (u.kind === 'char' ? u.ch : pieceText(u.piece)))
    .join('')
    .replace(ZWSP_RE, '')
}

/** A piece's text as it reads: a link's label, code without its marks. */
function pieceText(p: ReadPiece): string {
  return p.kind === 'text' || p.kind === 'code' ? p.text : p.label
}

/** A pill, a chip or a web link: a link in the file. */
function isAtom(p: ReadPiece): boolean {
  return p.kind === 'link' || p.kind === 'file' || p.kind === 'web'
}

type CharUnit = { kind: 'char'; ch: string; code: boolean; mark: OrgCodeMark; at: number; em: Emphasis[] }
type Unit = CharUnit | { kind: 'island'; piece: ReadPiece; at: number; len: number }

/**
 * The editor's text as units, each character with its offset (a code span's
 * marks counted, as the selection's offsets are), links and chips whole.
 */
function charUnits(pieces: readonly ReadPiece[]): Unit[] {
  const units: Unit[] = []
  let at = 0
  for (const p of pieces) {
    if (p.kind === 'link' || p.kind === 'file' || p.kind === 'web') {
      units.push({ kind: 'island', piece: p, at, len: p.label.length })
      at += p.label.length
    } else if (p.kind === 'code') {
      at += 1
      for (const ch of p.text) units.push({ kind: 'char', ch, code: true, mark: p.mark, at: at++, em: p.em })
      at += 1
    } else {
      for (const ch of p.text) units.push({ kind: 'char', ch, code: false, mark: '~', at: at++, em: p.em })
    }
  }
  return units
}

/**
 * Units back to pieces: neighbouring code characters with the same emphasis
 * make one span, marked by `markOf` (`~` unless every character's mark is
 * `=`), and each unit's new offset.
 */
function piecesOfUnits(units: readonly Unit[], markOf: (u: CharUnit) => OrgCodeMark): { pieces: ReadPiece[]; newAt: Map<Unit, number> } {
  const pieces: ReadPiece[] = []
  const newAt = new Map<Unit, number>()
  let o = 0
  let run: { text: string; marks: Set<OrgCodeMark>; em: Emphasis[] } | null = null
  const endRun = () => {
    if (!run) return
    pieces.push({ kind: 'code', text: run.text, mark: run.marks.size === 1 && run.marks.has('=') ? '=' : '~', em: run.em })
    o += 1
    run = null
  }
  for (const u of units) {
    if (u.kind === 'island') {
      endRun()
      pieces.push(u.piece)
      newAt.set(u, o)
      o += u.len
      continue
    }
    if (u.code) {
      if (run && emphasisKey(run.em) !== emphasisKey(u.em)) endRun()
      if (!run) {
        run = { text: '', marks: new Set(), em: u.em }
        o += 1
      }
      run.text += u.ch
      run.marks.add(markOf(u))
    } else {
      endRun()
      const last = pieces[pieces.length - 1]
      if (last?.kind === 'text' && emphasisKey(last.em) === emphasisKey(u.em)) last.text += u.ch
      else pieces.push({ kind: 'text', text: u.ch, em: u.em })
    }
    newAt.set(u, o)
    o += 1
  }
  endRun()
  return { pieces, newAt }
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

// Walk text nodes + pill elements in order, counting visible characters,
// until we reach `target`. Returns a DOM position (node + offset) that
// represents that visible offset. Pills are atomic: an offset that lands
// strictly inside a pill snaps to the boundary after it.
function locateVisibleOffset(
  root: HTMLElement,
  target: number,
): { node: Node; offset: number } {
  let remaining = Math.max(0, target)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node === root) return NodeFilter.FILTER_SKIP
      if (node.nodeType === Node.TEXT_NODE) {
        // Text nodes inside a pill are part of an atomic unit — the pill
        // itself is counted once below. Descending into them would
        // double-count characters and land the caret inside the pill,
        // where it's invisible (contentEditable=false).
        const parent = node.parentNode as HTMLElement | null
        if (parent && parent !== root && (parent.classList?.contains('inline-link') || parent.closest?.('.web-link, .auto-link') != null)) {
          return NodeFilter.FILTER_REJECT
        }
        return NodeFilter.FILTER_ACCEPT
      }
      const el = node as HTMLElement
      if (el.classList.contains('inline-link') || isWebPill(el)) return NodeFilter.FILTER_ACCEPT
      return NodeFilter.FILTER_SKIP
    },
  })
  let node: Node | null
  while ((node = walker.nextNode())) {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent ?? '').length
      if (remaining <= len) return { node, offset: remaining }
      remaining -= len
    } else {
      const len = (node.textContent ?? '').length
      if (remaining === 0) {
        return positionBefore(node)
      }
      if (remaining < len) {
        return positionAfter(node)
      }
      remaining -= len
    }
  }
  return { node: root, offset: root.childNodes.length }
}

function positionBefore(node: Node): { node: Node; offset: number } {
  const parent = node.parentNode!
  const idx = Array.from(parent.childNodes).indexOf(node as ChildNode)
  return { node: parent, offset: idx }
}

function positionAfter(node: Node): { node: Node; offset: number } {
  const parent = node.parentNode!
  const idx = Array.from(parent.childNodes).indexOf(node as ChildNode)
  return { node: parent, offset: idx + 1 }
}

// ---------------------------------------------------------------------------
// A code block's editor (C3, docs/plans/code-and-type.md)
//
// The editable carries `data-code`, and holds the code as one text node,
// line breaks and all, then a `<br>`: a block whose last line is empty
// needs one to show that line, and a trailing `<br>` on a line with text
// draws nothing. No pill, chip, link or inline code: what is typed is
// code. The editor writes every line break itself, as a `\n` in the text
// (Enter, a paste, a drop), and the browser is never let make one, so a
// `<br>` is never code: the code is the text, and `normalizeCode` puts back
// the shape after anything the browser did.
// ---------------------------------------------------------------------------

/** Whether `node` is a code block's editor. */
export function isCodeEditor(node: Node): boolean {
  return node instanceof HTMLElement && node.hasAttribute('data-code')
}

/** The code `el` holds: its text. */
function readCode(el: Node): string {
  return el.textContent ?? ''
}

function codeHtml(code: string): string {
  return `${escapeText(code)}<br>`
}

function setCode(el: HTMLElement, code: string): void {
  const text = el.firstChild
  if (el.childNodes.length === 2 && text?.nodeType === Node.TEXT_NODE && el.lastChild?.nodeName === 'BR') {
    if ((text as Text).data !== code) (text as Text).data = code
    return
  }
  while (el.firstChild) el.removeChild(el.firstChild)
  el.append(document.createTextNode(code), document.createElement('br'))
}

/** The selection in `el`'s code, as offsets; null when it is elsewhere. */
export function codeSelection(el: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return null
  const offsetOf = (node: Node, offset: number) => {
    if (node === el.firstChild && node.nodeType === Node.TEXT_NODE) return offset
    // Out of shape, or on the editor itself: the text before it.
    const before = document.createRange()
    before.selectNodeContents(el)
    before.setEnd(node, offset)
    return before.toString().length
  }
  return { start: offsetOf(range.startContainer, range.startOffset), end: offsetOf(range.endContainer, range.endOffset) }
}

/** Select `start`…`end` of `el`'s code, which `normalizeCode` has put in shape. */
export function setCodeSelection(el: HTMLElement, start: number, end = start): void {
  const sel = window.getSelection()
  const text = el.firstChild
  if (!sel || text === null || text.nodeType !== Node.TEXT_NODE) return
  const length = (text as Text).length
  const range = document.createRange()
  range.setStart(text, Math.min(start, length))
  range.setEnd(text, Math.min(end, length))
  sel.removeAllRanges()
  sel.addRange(range)
}

/**
 * Put `el` back in shape (its code as one text node, then the `<br>`) after
 * an edit of the browser's, keeping the selection where it was in the code.
 * True when it had to.
 */
export function normalizeCode(el: HTMLElement): boolean {
  const text = el.firstChild
  if (el.childNodes.length === 2 && text?.nodeType === Node.TEXT_NODE && el.lastChild?.nodeName === 'BR') return false
  const selection = codeSelection(el)
  setCode(el, readCode(el))
  if (selection !== null) setCodeSelection(el, selection.start, selection.end)
  return true
}

/** Write an edit of the code editor's own (Enter, Tab, a paste) into `el`, with its selection. */
export function applyCodeEdit(el: HTMLElement, edit: { code: string; start: number; end: number }): void {
  setCode(el, edit.code)
  setCodeSelection(el, edit.start, edit.end)
}
