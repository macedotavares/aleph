// ---------------------------------------------------------------------------
// Editor DOM <-> canonical content round-trip.
//
// The block editor keeps inline links as atomic "pill" spans while the user
// edits. The canonical on-disk representation is `[[id:uuid][label]]`. These
// helpers serialize the DOM back to that syntax and parse it the other way.
//
// Plain-text segments also get http(s) URLs wrapped in
// `<span class="auto-link">`. Unlike pills, auto-link spans are NOT atomic
// (no contenteditable=false) — they're plain styled text users can edit.
// `serializeEditorDOM` recurses into them so they round-trip as their text.
// ---------------------------------------------------------------------------

import { formatOrgFileLink, formatOrgLink, unescapeOrgLabel } from '@aleph/shared'
import { AUTO_LINK_HINT, fileChipHtml, linkifyTextToHtml, splitUrlSegments } from './render-links.js'

// A label may hold a `]` that Org's escape follows with a zero-width space
// (`escapeOrgLabel`); an unescaped `]]` still ends it. `id:` links draw as
// pills, `file:` links as attachment chips (docs/plans/attachments.md) —
// both atomic, both round-tripped by `serializeEditorDOM`.
const LINK_RE = /\[\[(id|file):([^\]]+)\]\[((?:[^\]]|\]\u200B)*)\]\]/g
// Zero-width space. Appended after a trailing pill so the browser has a
// text node to anchor the caret against — without it, moving the cursor
// past the last pill renders the caret at the container edge. Stripped
// out of canonical content by serializeEditorDOM.
const ZWSP = '​'
const ZWSP_RE = /​/g

/** Walk a Node tree and emit the canonical content string. Pills
 * (span.inline-link) round-trip to `[[id:uuid][label]]`. */
export function serializeEditorDOM(root: Node): string {
  let out = ''
  root.childNodes.forEach(node => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.textContent ?? '').replace(ZWSP_RE, '')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    if (el.classList.contains('inline-link') && el.dataset.linkId) {
      out += formatOrgLink(el.dataset.linkId, el.textContent ?? '')
      return
    }
    if (el.classList.contains('file-chip') && el.dataset.filePath) {
      out += formatOrgFileLink(el.dataset.filePath, el.textContent ?? '')
      return
    }
    // Unknown wrapper (e.g. <br> inserted by the browser) — recurse.
    out += serializeEditorDOM(el)
  })
  return out
}

/** Build the HTML string that `setEditorContent` would write to the DOM.
 * Used as `dangerouslySetInnerHTML` on contentEditable mounts so the row
 * paints with text + pills in the very first frame, instead of painting
 * an empty editor and filling content from a post-mount `useEffect` —
 * the latter is what produced the visible "bullets first, content
 * after" lag on large outlines like Library. The structure must match
 * `setEditorContent` exactly so serialize/round-trip stays identical. */
export function renderEditorHtml(content: string): string {
  let html = ''
  LINK_RE.lastIndex = 0
  let lastIndex = 0
  let m: RegExpExecArray | null
  let lastWasPill = false
  while ((m = LINK_RE.exec(content)) !== null) {
    if (m.index > lastIndex) {
      html += linkifyTextToHtml(content.slice(lastIndex, m.index))
      lastWasPill = false
    }
    html +=
      m[1] === 'file'
        ? fileChipHtml(m[2]!, unescapeOrgLabel(m[3]!))
        : `<span class="inline-link" data-link-id="${escapeAttr(m[2]!)}" contenteditable="false">${escapeText(unescapeOrgLabel(m[3]!))}</span>`
    lastIndex = m.index + m[0].length
    lastWasPill = true
  }
  if (lastIndex < content.length) {
    html += linkifyTextToHtml(content.slice(lastIndex))
    lastWasPill = false
  }
  // Mirror ensureTrailingTextNode: ZWSP only when the last child is a
  // pill, never when the editor is empty.
  if (lastWasPill) html += ZWSP
  return html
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

/** Replace `el`'s children with text nodes and pill spans parsed from `content`. */
export function setEditorContent(el: HTMLElement, content: string): void {
  while (el.firstChild) el.removeChild(el.firstChild)
  LINK_RE.lastIndex = 0
  let lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = LINK_RE.exec(content)) !== null) {
    if (m.index > lastIndex) {
      appendLinkifiedText(el, content.slice(lastIndex, m.index))
    }
    el.appendChild(
      m[1] === 'file' ? buildFileChip(m[2]!, unescapeOrgLabel(m[3]!)) : buildPill(m[2]!, unescapeOrgLabel(m[3]!)),
    )
    lastIndex = m.index + m[0].length
  }
  if (lastIndex < content.length) {
    appendLinkifiedText(el, content.slice(lastIndex))
  }
  ensureTrailingTextNode(el)
}

/** Append `text` to `parent` as a mix of text nodes and `.auto-link` spans
 * (one span per detected http(s) URL). Unlike pills, auto-link spans are
 * editable plain text — they only differ visually and on Cmd-click. */
function appendLinkifiedText(parent: Node, text: string): void {
  for (const seg of splitUrlSegments(text)) {
    if (seg.kind === 'url') {
      parent.appendChild(buildAutoLink(seg.value))
    } else if (seg.value.length > 0) {
      parent.appendChild(document.createTextNode(seg.value))
    }
  }
}

function buildAutoLink(url: string): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = 'auto-link'
  span.title = AUTO_LINK_HINT
  span.textContent = url
  return span
}

function isAutoLink(node: Node): boolean {
  return node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).classList.contains('auto-link')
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
    if (run.length > 0 && syncRun(el, run, typingAt === null ? null : typingAt - runStart)) changed = true
    run = []
  }
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE || isAutoLink(node)) {
      if (run.length === 0) runStart = offset
      run.push(node)
    } else {
      flush()
    }
    offset += (node.textContent ?? '').length
  }
  flush()
  return changed
}

/** One run of text nodes and links between pills; `caret` is run-relative. */
function syncRun(el: HTMLElement, run: ChildNode[], caret: number | null): boolean {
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
  const before = run[run.length - 1]!.nextSibling
  for (const n of run) n.remove()
  for (const seg of want) {
    el.insertBefore(seg.kind === 'url' ? buildAutoLink(seg.value) : document.createTextNode(seg.value), before)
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
  const span = document.createElement('span')
  span.className = 'inline-link'
  span.dataset.linkId = id
  span.contentEditable = 'false'
  span.textContent = label
  return span
}

/** An attachment chip, atomic like a pill. Built from the same HTML as
 * `fileChipHtml` so the first paint and the imperative write agree. */
function buildFileChip(path: string, label: string): HTMLSpanElement {
  const holder = document.createElement('div')
  holder.innerHTML = fileChipHtml(path, label)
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
  for (const node of el.childNodes) {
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
    // Offset out of range after a concurrent edit — caller falls back.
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

/** Place the cursor at the very end of `el`'s contents. Robust against
 * trailing ZWSP nodes and pill atoms — unlike `setCursorAt(el, length)`,
 * which has to walk visible-character offsets and can land off-by-one
 * when the offset boundary falls inside an atomic pill. */
export function setCursorAtEnd(el: HTMLElement): void {
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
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
  return true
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
  LINK_RE.lastIndex = 0
  let lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = LINK_RE.exec(content)) !== null) {
    if (m.index > lastIndex) appendLinkifiedText(fragment, content.slice(lastIndex, m.index))
    fragment.appendChild(
      m[1] === 'file' ? buildFileChip(m[2]!, unescapeOrgLabel(m[3]!)) : buildPill(m[2]!, unescapeOrgLabel(m[3]!)),
    )
    lastIndex = m.index + m[0].length
  }
  if (lastIndex < content.length) appendLinkifiedText(fragment, content.slice(lastIndex))
  const last = fragment.lastChild
  if (sel.rangeCount === 0) {
    el.appendChild(fragment)
  } else {
    const range = sel.getRangeAt(0)
    range.deleteContents()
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
 * The chip beside a collapsed caret in `el`, on `side` of it, or null —
 * the arrow-key selection step an attachment chip shares with pills (the
 * user's two notes, 2026-10-04). A pure-ZWSP gap counts as adjacent: the
 * editor pads a trailing chip with one for the caret's sake.
 */
export function chipBesideCursor(el: HTMLElement, side: 'left' | 'right'): HTMLElement | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.getRangeAt(0).collapsed) return null
  if (!el.contains(sel.anchorNode)) return null
  const cursor = getCursorOffset(el)
  let offset = 0
  for (const node of el.childNodes) {
    const len = node.textContent?.length ?? 0
    if (node instanceof HTMLElement && node.classList.contains('file-chip')) {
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
  if (holder.querySelector('.inline-link, .file-chip') === null) return null
  return serializeEditorDOM(holder)
}

/** Split the editor DOM at the current cursor position, returning the
 * canonical content before and after the cursor. */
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
  // A boundary inside an atomic island (a pill, a chip) would clone the
  // island into BOTH halves: its data attributes serialize whole from a
  // partial clone, so the link would duplicate, one empty label and one
  // mangled (the Inbox bug of 2026-10-04). Snap out of it: at the island's
  // start edge to before it, where the caret shows; strictly inside to
  // after it, the atomic rule `locateVisibleOffset` documents.
  const island = atomicIslandAround(range.startContainer, el)
  if (island) {
    const lead = document.createRange()
    lead.selectNodeContents(island)
    lead.setEnd(range.startContainer, range.startOffset)
    if (lead.toString().replace(ZWSP_RE, '') === '') {
      before.setEndBefore(island)
      after.setStartBefore(island)
    } else {
      before.setEndAfter(island)
      after.setStartAfter(island)
    }
  } else {
    before.setEnd(range.startContainer, range.startOffset)
    after.setStart(range.startContainer, range.startOffset)
  }
  return {
    head: serializeEditorDOM(before.cloneContents()),
    tail: serializeEditorDOM(after.cloneContents()),
  }
}

/** The pill or chip that `node` sits inside, when it is one of `root`'s
 *  islands; null for a boundary already between them. */
function atomicIslandAround(node: Node, root: HTMLElement): HTMLElement | null {
  const start = node instanceof HTMLElement ? node : node.parentElement
  const island = start?.closest<HTMLElement>('.inline-link, .file-chip') ?? null
  return island !== null && island !== root && root.contains(island) ? island : null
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
        if (parent && parent !== root && parent.classList?.contains('inline-link')) {
          return NodeFilter.FILTER_REJECT
        }
        return NodeFilter.FILTER_ACCEPT
      }
      const el = node as HTMLElement
      if (el.classList.contains('inline-link')) return NodeFilter.FILTER_ACCEPT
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
