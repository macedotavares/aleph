// Where the drawn caret goes (docs/plans/u3c-drawn-caret.md).
//
// The native caret is hidden and one element is drawn in its place, 3px and
// rounded (design-system D47). This file measures: the caret's box for the
// focused element, in client coordinates. `useDrawnCaret` places it.
//
// The browser keeps the selection; only the paint moves. The one thing the
// DOM doesn't say is which line a caret at a soft wrap is on: a wrapped
// line's end and the next line's start are one offset, and a selection has
// no affinity. Measured against the native caret (the plan's table): a click
// on the upper line, Cmd+→ and a vertical arrow that lands there put it at
// the upper line's end; everything else at the next line's start.

import { sideRect } from './caret-lines.js'

/** The caret's box: the boundary's x, and the glyph box's top and height. */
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
 * The places of a caret at (`node`, `offset`). A collapsed range gives both
 * at a wrap (the upper line's end, then the next line's start) and one
 * elsewhere; beside a pill it gives none, and the neighbours are measured.
 */
export function placesAt(node: Node, offset: number): CaretPlaces {
  const r = document.createRange()
  r.setStart(node, offset)
  r.collapse(true)
  const rects = Array.from(r.getClientRects()).filter((b) => b.height > 0)
  if (rects.length > 0) {
    const sorted = [...rects].sort((a, b) => a.top - b.top)
    return { before: box(sorted[0]!), after: box(sorted[sorted.length - 1]!) }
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

/** The element's content box in client coordinates, and its scale. */
function contentBox(el: HTMLElement, cs: CSSStyleDeclaration): ContentBox {
  const r = el.getBoundingClientRect()
  const scale = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1
  const padL = parseFloat(cs.paddingLeft)
  const padT = parseFloat(cs.paddingTop)
  return {
    left: r.left + (el.clientLeft + padL) * scale,
    top: r.top + (el.clientTop + padT) * scale,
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
  const node = m.firstChild!
  const origin = m.getBoundingClientRect()
  const places = placesAt(node, Math.min(offset, shown.length))
  const map = (b: CaretBox | null): CaretBox | null =>
    b && {
      x: content.left + (b.x - origin.left - scroll.left) * content.scale,
      top: content.top + (b.top - origin.top - scroll.top) * content.scale,
      height: b.height * content.scale,
    }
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

/** The caret's place in an editor with no text to measure: its first line's start. */
export function emptyEditorPlaces(el: HTMLElement): CaretPlaces {
  return measureInMirror(el, '', 0, false, { left: 0, top: 0 })
}
