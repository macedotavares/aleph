import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom'
import type { Boundary, Placement, ReferenceElement } from '@floating-ui/dom'
import { chromeInset } from './chrome.js'
import { popFrom } from './overlay-motion.js'

// The one placement every overlay takes (menus, pickers, autocompletes, the
// date picker): below its anchor, above it when there's no room below, held
// inside the window and clear of the titlebar, and no taller than the room
// it has, scrolling past that.
//
// floating-ui measures the overlay by its layout size, which the pop's
// first frame (`scale(0.97)`, primitives.css) doesn't change. The menus'
// own clamp read `getBoundingClientRect()` during that frame, so a menu up
// to 3% taller than the window measured as fitting and ran off its bottom
// with no scroll (the Source list of 27 tags in an 860px window, 2026-10-13).

// Gap between the anchor and the popup, and the minimum breathing room kept
// between the popup and the window edges.
export const POPUP_GAP = 4
const VIEWPORT_MARGIN = 8

// The scroll container reaches the top of the window and the titlebar floats
// over it, so floating-ui's idea of the available space includes the strip
// behind the chrome. A popup that flips above a row near the top of the list
// would otherwise open underneath the frosted bar, and size() would report
// room that isn't there. All three middleware need it — padding only flip()
// leaves size() over-reporting by the height of the bar.
function edgePadding() {
  return { top: chromeInset(), right: VIEWPORT_MARGIN, bottom: VIEWPORT_MARGIN, left: VIEWPORT_MARGIN }
}

// Never clamp a popup below this — a 20px sliver is worse than one that
// slightly overhangs, and floating-ui's shift() will have done its best.
const MIN_POPUP_HEIGHT = 80

/** The box an overlay was placed at, in window coordinates. */
export interface PlacedBox {
  left: number
  top: number
  width: number
  height: number
}

/** What an overlay stays inside besides the window, read at each placement. */
export type FloatBoundary = () => Boundary | undefined

export interface FloatOptions {
  placement?: Placement
  /** Space between the anchor and the overlay. */
  gap?: number
  /** After each placement, with the box as placed. */
  onPlaced?: (box: PlacedBox) => void
  /**
   * What the overlay stays inside, as well as the window, read at each
   * placement: a panel kept to the outline area, clear of the sidebar
   * (`outlineArea`). Its width is held to the room it has there too.
   */
  boundary?: FloatBoundary | undefined
}

/** A zero-size anchor at a point in the window: a right-click's. */
export function pointReference(x: number, y: number): ReferenceElement {
  return {
    getBoundingClientRect: () => ({ x, y, left: x, top: y, right: x, bottom: y, width: 0, height: 0 }) as DOMRect,
  }
}

/**
 * Places `floating` against `reference` and keeps it placed while either
 * moves or resizes (`autoUpdate`). Writes `left`, `top` and `max-height`
 * inline, the pop's origin, and `visibility: visible` once placed, so an
 * overlay that starts hidden never paints at 0,0. `update` re-places on
 * demand, for a reference that moves without a resize or scroll (a caret).
 */
export function float(
  reference: ReferenceElement,
  floating: HTMLElement,
  { placement = 'bottom-start', gap = POPUP_GAP, onPlaced, boundary }: FloatOptions = {},
): { update: () => void; stop: () => void } {
  // The design cap comes from the overlay's own class (`.mention-autocomplete`
  // is 200px, `.picker-popover` 240px). size() reports how much room is
  // actually available, which is often far more, so the class's cap is read
  // once, before anything inline is written, and the smaller of the two wins.
  // After the first write, computed style would report our own inline value.
  let cap: number | null = null
  const cssCap = () => {
    if (cap === null) {
      const declared = parseFloat(getComputedStyle(floating).maxHeight)
      cap = Number.isNaN(declared) ? Infinity : declared
    }
    return cap
  }

  const update = () => {
    const area = boundary?.()
    const within = area === undefined ? {} : { boundary: area }
    void computePosition(reference, floating, {
      strategy: 'fixed',
      placement,
      middleware: [
        offset(gap),
        flip({ padding: edgePadding(), ...within }),
        shift({ padding: edgePadding(), ...within }),
        size({
          padding: edgePadding(),
          ...within,
          apply({ availableHeight, availableWidth, elements }) {
            const height = Math.max(Math.min(availableHeight, cssCap()), MIN_POPUP_HEIGHT)
            elements.floating.style.maxHeight = `${height}px`
            if (area !== undefined) elements.floating.style.maxWidth = `${Math.floor(availableWidth)}px`
          },
        }),
      ],
    }).then(({ x, y, placement: placed }) => {
      floating.style.left = `${x}px`
      floating.style.top = `${y}px`
      // It grows from the anchor's edge it opened at: the bottom, or the
      // top once flip() put it above.
      const at = reference.getBoundingClientRect()
      const anchor = { x: at.left, y: placed.startsWith('top') ? at.top : at.bottom }
      const height = floating.offsetHeight
      const { transformOrigin, popDy } = popFrom(anchor, { left: x, top: y, height })
      floating.style.transformOrigin = transformOrigin
      floating.style.setProperty('--pop-dy', popDy)
      floating.style.visibility = 'visible'
      onPlaced?.({ left: x, top: y, width: floating.offsetWidth, height })
    })
  }

  const stop = autoUpdate(reference, floating, update)
  return { update, stop }
}
