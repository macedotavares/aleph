// Where the drawn caret goes (docs/plans/u3c-drawn-caret.md).
//
// The native caret is hidden and one element is drawn in its place, 2px
// (2.5px on a 2× display), rounded and as tall as the selection band: its line, or an input's glyph
// box (design-system D47). This file measures: the caret's box for the
// focused element, in client coordinates. `useDrawnCaret` places it.
//
// The browser keeps the selection; only the paint moves. The one thing the
// DOM doesn't say is which line a caret at a soft wrap is on: a wrapped
// line's end and the next line's start are one offset, and a selection has
// no affinity. Measured against the native caret (the plan's table): a click
// on the upper line, Cmd+→ and a vertical arrow that lands there put it at
// the upper line's end; everything else at the next line's start.

import { sideRect } from './caret-lines.js'
import { present } from '@aleph/shared'

/**
 * How long a caret stays solid after it last moved, before the breath
 * starts on its fade (Miguel's pick, 2026-10-06: 600 ms, and the breath's own
 * solid half second after it, read as a long pause).
 */
export const CARET_HOLD_MS = 350

/** The caret's box: the boundary's x, and its band's top and height. */
export interface CaretBox {
  x: number
  top: number
  height: number
}

/** The two places a caret at an offset can be drawn. Equal, except at a wrap. */
export interface CaretPlaces {
  before: CaretBox | null
  after: CaretBox | null
}

/**
 * What moved the caret last, which decides the line at a wrap. Tops are in
 * the focused element's coordinates (client top minus the element's), so a
 * scroll between the key and the measure changes nothing.
 */
export type CaretIntent =
  | { kind: 'pointer'; y: number }
  | { kind: 'lineEnd' }
  | { kind: 'vertical'; dir: 'up' | 'down'; fromTop: number }
  | { kind: 'none' }

/** The two boxes sit on different lines: the offset is a soft wrap. */
export function atWrap(places: CaretPlaces): boolean {
  const { before, after } = places
  if (!before || !after) return false
  return Math.abs(before.top - after.top) > Math.min(before.height, after.height) / 2
}

/**
 * The box to draw. Off a wrap, the one after (the native caret's own
 * choice); at a wrap, the line the gesture put it on. Tops in `places` and
 * in `intent` share one origin.
 */
export function chooseCaretBox(places: CaretPlaces, intent: CaretIntent): CaretBox | null {
  const { before, after } = places
  if (!before || !after) return after ?? before
  if (!atWrap(places)) return after
  switch (intent.kind) {
    case 'lineEnd':
      return before
    case 'pointer': {
      const distance = (b: CaretBox) => (intent.y < b.top ? b.top - intent.y : intent.y > b.top + b.height ? intent.y - b.top - b.height : 0)
      return distance(before) < distance(after) ? before : after
    }
    case 'vertical': {
      // One line from where the caret was, in the arrow's direction.
      const ahead = [before, after].filter((b) =>
        intent.dir === 'down' ? b.top > intent.fromTop + b.height / 2 : b.top < intent.fromTop - b.height / 2,
      )
      if (ahead.length === 0) return after
      return ahead.reduce((a, b) => (intent.dir === 'down' ? (b.top < a.top ? b : a) : (b.top > a.top ? b : a)))
    }
    case 'none':
      return after
  }
}

function box(r: DOMRect, x = r.left): CaretBox {
  return { x, top: r.top, height: r.height }
}

/**
 * A glyph box grown to its line, as tall as the selection band: Chromium
 * paints a selection over the whole line box, half the leading above the
 * glyphs and half below. `lineHeight` is in the box's pixels; NaN (a
 * `normal` line height) or a line no taller than the glyphs leaves it.
 */
export function toLine(b: CaretBox, lineHeight: number): CaretBox {
  if (!(lineHeight > b.height)) return b
  return { x: b.x, top: b.top - (lineHeight - b.height) / 2, height: lineHeight }
}


/** How much `el` is drawn scaled by, mid-morph. */
function scaleOf(el: HTMLElement): number {
  return el.offsetWidth > 0 ? el.getBoundingClientRect().width / el.offsetWidth : 1
}

/** A block's lines, in client pixels: the first one's top, and their height. */
interface Lines {
  top: number
  height: number
}

/**
 * The lines of the block that holds `node`: an inline element (a link,
 * inline code) sits on its block's lines, which stack from the block's
 * content box.
 */
function linesAt(node: Node, root: HTMLElement): Lines {
  let el = node instanceof Element ? node : node.parentElement
  while (el && el !== root && /^(inline|contents)$/.test(getComputedStyle(el).display)) el = el.parentElement
  const block = el instanceof HTMLElement ? el : root
  const cs = getComputedStyle(block)
  const scale = scaleOf(root)
  return { top: firstLineTop(block, cs, scale), height: parseFloat(cs.lineHeight) * scale }
}

/**
 * Where `el`'s first line starts, in client pixels. A block's lines stack
 * from its content box. An inline element (a tagged row's editor or pill,
 * which run inline with the row's chips) has a box only as tall as its
 * glyphs, centred on its line, so the line starts half the leading above
 * it. Read from the box's top, the caret in a tagged row stood half the
 * leading low, 1.25px below its chip at the body's size (your note of
 * 2026-11-15).
 */
function firstLineTop(el: HTMLElement, cs: CSSStyleDeclaration, scale: number): number {
  if (cs.display !== 'inline') {
    return el.getBoundingClientRect().top + (el.clientTop + parseFloat(cs.paddingTop) - el.scrollTop) * scale
  }
  const first = el.getClientRects()[0] ?? el.getBoundingClientRect()
  const above = parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop)
  const below = parseFloat(cs.borderBottomWidth) + parseFloat(cs.paddingBottom)
  const glyphs = first.height - (above + below) * scale
  const line = parseFloat(cs.lineHeight) * scale
  return first.top + above * scale - (line > glyphs ? (line - glyphs) / 2 : 0)
}

/**
 * A glyph box grown onto its block's line. Half the leading either side is
 * exact for the block's own face; a run in another (inline code) sits a
 * pixel off, so the box takes the line it is that close to. A line grown
 * past the rest puts the ones below off the grid, and they keep the
 * estimate.
 */
function onLine(b: CaretBox, lines: Lines): CaretBox {
  const grown = toLine(b, lines.height)
  if (grown === b) return b
  const top = lines.top + Math.round((grown.top - lines.top) / lines.height) * lines.height
  return Math.abs(top - grown.top) <= 2 ? { ...grown, top } : grown
}

/**
 * The glyph boxes of a caret at (`node`, `offset`). A collapsed range gives
 * both at a wrap (the upper line's end, then the next line's start) and one
 * elsewhere; beside a pill it gives none, and the neighbours are measured.
 */
function placesAt(node: Node, offset: number): CaretPlaces {
  const r = document.createRange()
  r.setStart(node, offset)
  r.collapse(true)
  const rects = Array.from(r.getClientRects()).filter((b) => b.height > 0)
  if (rects.length > 0) {
    const sorted = [...rects].sort((a, b) => a.top - b.top)
    return { before: box(present(sorted[0])), after: box(present(sorted[sorted.length - 1])) }
  }
  const before = sideRect(node, offset, 'before')
  const after = sideRect(node, offset, 'after')
  return { before: before && box(before), after: after && box(after) }
}

// ── Fields ─────────────────────────────────────────────────────────────────
// An <input> or a <textarea> keeps its text out of the DOM, so it is copied
// into a hidden mirror with the same font, width and wrapping, and measured
// there. A single-line field centres its line in its box, as the mirror's
// flex box does.

const ZWSP = '​'

/** Text fields the mirror can measure. Number fields have no caret offset. */
const MEASURED_TYPES = new Set(['text', 'search', 'url', 'email', 'tel'])

export type CaretField = HTMLInputElement | HTMLTextAreaElement

export function isMeasuredField(el: Element): el is CaretField {
  if (el instanceof HTMLTextAreaElement) return true
  return el instanceof HTMLInputElement && MEASURED_TYPES.has(el.type)
}

const COPIED = [
  'fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'fontStretch', 'fontVariant',
  'fontFeatureSettings', 'fontVariationSettings', 'fontKerning', 'fontOpticalSizing',
  'lineHeight', 'letterSpacing', 'wordSpacing', 'textTransform', 'textIndent',
  'textRendering', 'tabSize', 'direction', 'whiteSpace', 'wordBreak', 'overflowWrap',
] as const

let mirror: HTMLDivElement | null = null

function mirrorFor(): HTMLDivElement {
  if (mirror?.isConnected) return mirror
  mirror = document.createElement('div')
  mirror.setAttribute('aria-hidden', 'true')
  Object.assign(mirror.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    visibility: 'hidden',
    pointerEvents: 'none',
    boxSizing: 'content-box',
    padding: '0',
    border: '0',
    margin: '0',
  })
  document.body.appendChild(mirror)
  return mirror
}

interface ContentBox {
  left: number
  top: number
  width: number
  height: number
  scale: number
}

/**
 * The element's content box in client coordinates, and its scale. An
 * inline element's (an empty tagged row's editor) starts at its line's top,
 * where the mirror's block starts its line.
 */
function contentBox(el: HTMLElement, cs: CSSStyleDeclaration): ContentBox {
  const r = el.getBoundingClientRect()
  const scale = scaleOf(el)
  const padL = parseFloat(cs.paddingLeft)
  const padT = parseFloat(cs.paddingTop)
  return {
    left: r.left + (el.clientLeft + padL) * scale,
    top: cs.display === 'inline' ? firstLineTop(el, cs, scale) : r.top + (el.clientTop + padT) * scale,
    width: el.clientWidth - padL - parseFloat(cs.paddingRight),
    height: el.clientHeight - padT - parseFloat(cs.paddingBottom),
    scale,
  }
}

/**
 * Measure `text` laid out in `el`'s content box, at `offset`, and map the
 * places back onto `el`, `scroll` taken off.
 */
function measureInMirror(el: HTMLElement, text: string, offset: number, singleLine: boolean, scroll: { left: number; top: number }): CaretPlaces {
  const cs = getComputedStyle(el)
  const content = contentBox(el, cs)
  const m = mirrorFor()
  for (const key of COPIED) m.style[key] = cs[key]
  // An inline element's box starts past its line's indent already (a row after its icon or box, #2363).
  if (cs.display === 'inline') m.style.textIndent = '0'
  m.style.width = `${content.width}px`
  if (singleLine) {
    m.style.whiteSpace = 'pre'
    m.style.display = 'flex'
    m.style.alignItems = 'center'
    m.style.height = `${content.height}px`
  } else {
    m.style.display = 'block'
    m.style.alignItems = ''
    m.style.height = 'auto'
  }
  // An empty field, or a last line that is only a newline, still has a line.
  const shown = text === '' || text.endsWith('\n') ? text + ZWSP : text
  m.textContent = shown
  const node = present(m.firstChild, 'the measured text')
  const origin = m.getBoundingClientRect()
  const places = placesAt(node, Math.min(offset, shown.length))
  // An input's selection band is its glyph box: Chromium lays its one line
  // out at a normal line height, whatever the field's own.
  const lineHeight = singleLine ? NaN : parseFloat(cs.lineHeight) * content.scale
  const map = (b: CaretBox | null): CaretBox | null =>
    b &&
    toLine({
      x: content.left + (b.x - origin.left - scroll.left) * content.scale,
      top: content.top + (b.top - origin.top - scroll.top) * content.scale,
      height: b.height * content.scale,
    }, lineHeight)
  return { before: map(places.before), after: map(places.after) }
}

/** The places of the caret in a text field, or null when it holds a selection. */
export function fieldPlaces(el: CaretField): CaretPlaces | null {
  const { selectionStart, selectionEnd } = el
  if (selectionStart === null || selectionEnd === null || selectionStart !== selectionEnd) return null
  return measureInMirror(el, el.value, selectionEnd, el instanceof HTMLInputElement, {
    left: el.scrollLeft,
    top: el.scrollTop,
  })
}

// ── Editors and slots ──────────────────────────────────────────────────────

/**
 * The places of the caret at (`node`, `offset`) in the editor `el`. An
 * editor with no text to measure has it at its first line's start.
 */
export function editorPlaces(el: HTMLElement, node: Node, offset: number): CaretPlaces {
  const { before, after } = placesAt(node, offset)
  if (!before && !after) return measureInMirror(el, '', 0, false, { left: 0, top: 0 })
  const lines = linesAt(node, el)
  return { before: before && onLine(before, lines), after: after && onLine(after, lines) }
}

/**
 * The marker a pill widget's caret stands at: the slot it holds, or, right of
 * a row's own pill whose tags follow it, the marker after its last tag
 * (design-system D133), shown then by the stylesheet.
 */
export function pillCaretSlot(el: HTMLElement): Element | null {
  if (el.matches('[data-row-pill][data-slot="caretRight"]')) {
    const after = el.closest('.block-title-cell')?.querySelector('[data-caret-after-tags]')
    if (after && after.getClientRects().length > 0) return after
  }
  return el.querySelector('[data-caret-slot]')
}

/**
 * The marker after a row's tags, where the caret stands when its text is one
 * link and the caret is after it, at the text's end, as right of a pill row's
 * pill (D133): such a row is still an editor until it is left. Null anywhere
 * else.
 */
export function soleLinkCaretSlot(el: HTMLElement, node: Node, offset: number): Element | null {
  if (!el.closest('.outline-item-row.is-virtual-pill')) return null
  const after = el.closest('.block-title-cell')?.querySelector('[data-caret-after-tags]')
  const link = el.querySelector('.inline-link')
  if (!after || !link || after.getClientRects().length === 0) return null
  const rest = document.createRange()
  rest.setStart(node, offset)
  rest.setEnd(el, el.childNodes.length)
  if (rest.toString().replaceAll('​', '').trim() !== '') return null
  const end = document.createRange()
  end.setStartAfter(link)
  end.collapse(true)
  return end.comparePoint(node, offset) < 0 ? null : after
}

/** The caret's place in a pill or the + row: the slot marker `el` holds. */
export function slotPlaces(el: HTMLElement, slot: Element): CaretPlaces {
  const r = slot.getBoundingClientRect()
  const b = onLine({ x: r.left + r.width / 2, top: r.top, height: r.height }, linesAt(slot, el))
  return { before: b, after: b }
}
