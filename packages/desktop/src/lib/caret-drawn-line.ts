// The line the drawn caret is on (docs/plans/u3c-drawn-caret.md), for the
// keys that read the caret's line (`caretLine`, ./caret-lines.ts). At a soft
// wrap a wrapped line's end and the next line's start are one place in the
// text, and a selection has no affinity; the drawn caret keeps the native
// caret's rule, by what moved it (`useDrawnCaret`), so its line is the one
// the caret shows.

interface DrawnLine {
  el: Element
  node: Node | null
  offset: number
  /** The line's top, from the element's top, and its height. */
  top: number
  height: number
}

let drawn: DrawnLine | null = null

/** The drawn caret's line, as `useDrawnCaret` last placed it; null when it draws none. */
export function noteDrawnLine(line: DrawnLine | null): void {
  drawn = line
}

/** The line, in client pixels, the caret at (`node`, `offset`) in `el` is drawn on; null when it isn't drawn there. */
export function drawnLineAt(el: Element, node: Node, offset: number): { top: number; bottom: number } | null {
  if (drawn === null || drawn.el !== el || drawn.node !== node || drawn.offset !== offset) return null
  const top = el.getBoundingClientRect().top + drawn.top
  return { top, bottom: top + drawn.height }
}
