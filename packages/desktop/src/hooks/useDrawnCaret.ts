import { useEffect } from 'react'
import {
  chooseCaretBox,
  editorPlaces,
  fieldPlaces,
  isMeasuredField,
  pillCaretSlot,
  slotPlaces,
  soleLinkCaretSlot,
  type CaretBox,
  type CaretIntent,
  type CaretPlaces,
} from '../lib/drawn-caret.js'
import { noteDrawnLine } from '../lib/caret-drawn-line.js'

// Keys that move nothing alone: they leave the line a gesture chose.
const MODIFIERS = new Set(['Shift', 'Meta', 'Control', 'Alt', 'CapsLock', 'Fn'])

// How long the caret stays solid after it last moved, before the breath
// starts on its fade (Miguel's pick, 2026-10-06: 600 ms, and the breath's own
// solid half second after it, read as a long pause).
const CARET_HOLD_MS = 350

/** Where a focused element's caret is measured from. */
type CaretSource = 'editor' | 'field' | 'slot'

function sourceOf(el: Element): CaretSource | null {
  // A field that only takes what something else types into it (the emoji
  // picker's) draws no caret.
  if (el.closest('[data-drawn-caret="none"]') !== null) return null
  if (el instanceof HTMLElement && el.isContentEditable && el.contentEditable === 'true') return 'editor'
  if (isMeasuredField(el)) return 'field'
  // A pill widget or a typable + row: a focusable element that draws no
  // text caret of its own and marks the slot the caret stands in.
  if (el.matches('.pill-widget, .outline-item-add-row')) return 'slot'
  return null
}

/** The caret's position, to tell a move from a re-measure. */
interface Position {
  el: Element
  node: Node | null
  offset: number
}

function samePosition(a: Position | null, b: Position): boolean {
  return a !== null && a.el === b.el && a.node === b.node && a.offset === b.offset
}

/**
 * Draw the caret (docs/plans/u3c-drawn-caret.md, design-system D47).
 *
 * The focused text's native caret is made transparent (`data-caret-drawn`)
 * and one element, `.drawn-caret`, is placed where it would be: the last
 * child of the focused element's parent, so it rides whatever moves the
 * text (a row's spring, the hoist morph, a popover's entrance, a scroll),
 * and `:focus ~ .drawn-caret` shows it only beside the focused element.
 * Every change that can move the caret schedules one measure for the next
 * frame, before it paints.
 *
 * It also holds the caret solid while it moves. The caret breathes, and a
 * loop keeps running while you type: without the hold the caret could be
 * fading out under the letter you just typed. Every selection change marks
 * the focused element with `data-caret-hold`, which pauses the loop at full
 * strength; the mark lifts once the caret has been still for
 * `CARET_HOLD_MS`, and the loop starts again on its fade. Mounted once, for
 * the whole app.
 */
export function useDrawnCaret(): void {
  useEffect(() => {
    const caret = document.createElement('span')
    caret.className = 'drawn-caret'
    caret.setAttribute('aria-hidden', 'true')
    caret.dataset.off = ''

    let drawnOn: HTMLElement | null = null
    let frame = 0
    // A measure is wanted, and its frame not asked for yet.
    let dirty = false
    let asking = false
    let intent: CaretIntent = { kind: 'none' }
    // The element focused when the intent was taken; a key that moves the
    // caret into another element says nothing about the line there.
    let intentEl: Element | null = null
    let pointerDown = false
    // A key or a click since the last measure. It decides the line once: a
    // click can put the caret back on the same offset, on the other line of
    // a wrap, and Chromium follows a keyboard move with a second
    // `selectionchange` that moves nothing.
    let gesture = false
    let last: { position: Position; box: CaretBox; elTop: number } | null = null
    let translate = { x: 0, y: 0 }

    // The focused element's parent is watched too. Something beside it can
    // move the text without changing its size: a task's box going from a
    // tagged row whose text is empty moved its text 22px left, and the
    // caret stood on the chip until a key moved it (your recording,
    // 2026-11-15). The parent widens as the box goes, and the caret is
    // placed in the frame it does: a resize is reported after layout and
    // before paint. Its first report, as it's watched, waits for the frame
    // the others wait for.
    let watchedParent: HTMLElement | null = null
    let parentSize: { width: number; height: number } | null = null
    const resizes = new ResizeObserver((entries) => {
      let moved = false
      for (const e of entries) {
        if (e.target !== watchedParent) continue
        const { width, height } = e.contentRect
        if (parentSize !== null && (parentSize.width !== width || parentSize.height !== height)) moved = true
        parentSize = { width, height }
      }
      if (!moved || last === null) {
        schedule()
        return
      }
      if (frame !== 0) cancelAnimationFrame(frame)
      update()
    })
    const mutations = new MutationObserver(() => {
      schedule()
    })

    const off = () => {
      caret.dataset.off = ''
    }

    const release = (el: HTMLElement) => {
      el.removeAttribute('data-caret-drawn')
      resizes.unobserve(el)
      if (watchedParent) resizes.unobserve(watchedParent)
      watchedParent = null
      parentSize = null
    }

    const adopt = (el: HTMLElement) => {
      if (drawnOn === el) return
      if (drawnOn) release(drawnOn)
      mutations.disconnect()
      drawnOn = el
      el.setAttribute('data-caret-drawn', '')
      resizes.observe(el)
      watchedParent = el.parentElement
      if (watchedParent) resizes.observe(watchedParent)
      // A value drawn by CSS in the line (a formula's, FX5) moves the text after it with no node changed.
      mutations.observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-slot', 'data-selected', 'data-formula-open', 'data-formula-value'],
      })
      // A box or an icon that comes to the row or goes moves the first line alone, and no size changes (#2363).
      const row = el.closest('.outline-item-row')
      if (row) mutations.observe(row, { childList: true })
    }

    const forget = () => {
      if (drawnOn) release(drawnOn)
      mutations.disconnect()
      drawnOn = null
      last = null
      noteDrawnLine(null)
      off()
    }

    /** The caret's places for `el`, and its position; null when it shows none. */
    const measure = (el: HTMLElement, source: CaretSource): { places: CaretPlaces; position: Position } | null => {
      if (source === 'editor') {
        const sel = window.getSelection()
        if (!sel || sel.rangeCount === 0 || !sel.isCollapsed || !sel.focusNode || !el.contains(sel.focusNode)) return null
        const position = { el, node: sel.focusNode, offset: sel.focusOffset }
        // A row whose text is one link: after it, the caret stands after its tags (D133).
        const after = soleLinkCaretSlot(el, sel.focusNode, sel.focusOffset)
        if (after) return { places: slotPlaces(el, after), position }
        return { places: editorPlaces(el, sel.focusNode, sel.focusOffset), position }
      }
      if (source === 'field') {
        const places = fieldPlaces(el as HTMLInputElement | HTMLTextAreaElement)
        if (!places) return null
        return { places, position: { el, node: null, offset: (el as HTMLInputElement).selectionEnd ?? 0 } }
      }
      const slot = pillCaretSlot(el)
      if (!slot) return null
      return { places: slotPlaces(el, slot), position: { el, node: slot, offset: 0 } }
    }

    /** Put the caret's centre on `b`'s x, wherever its containing block is. */
    const place = (b: CaretBox): boolean => {
      // Where translate(0, 0) puts it, and the scale of a parent mid-morph.
      const r = caret.getBoundingClientRect()
      if (r.width === 0) return false
      // Its own width unrounded: `offsetWidth` reads 2.5px as 3, and the
      // scale came out a fifth short.
      const width = parseFloat(getComputedStyle(caret).width)
      const scale = r.width / width
      const originX = r.left - translate.x * scale
      const originY = r.top - translate.y * scale
      const dpr = window.devicePixelRatio || 1
      const snap = (v: number) => Math.round(v * dpr) / dpr
      translate = {
        x: snap((b.x - originX) / scale - width / 2),
        y: snap((b.top - originY) / scale),
      }
      caret.style.height = `${b.height / scale}px`
      caret.style.translate = `${translate.x}px ${translate.y}px`
      return true
    }

    const shift = (places: CaretPlaces, dy: number): CaretPlaces => {
      if (dy === 0) return places
      const move = (b: CaretBox | null) => b && { ...b, top: b.top + dy }
      return { before: move(places.before), after: move(places.after) }
    }

    const update = () => {
      frame = 0
      dirty = false
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el === document.body || !document.hasFocus()) {
        if (!(el instanceof HTMLElement) || el === document.body) forget()
        else off()
        return
      }
      const source = sourceOf(el)
      const parent = el.parentElement
      if (!source || !parent) {
        forget()
        return
      }
      adopt(el)
      if (caret.parentElement !== parent || caret.nextSibling !== null) parent.appendChild(caret)

      const found = measure(el, source)
      if (!found) {
        off()
        last = null
        noteDrawnLine(null)
        return
      }
      const elTop = el.getBoundingClientRect().top
      // A re-measure keeps the line the caret was drawn on; a move takes
      // the line of whatever moved it.
      const fresh = gesture
      gesture = pointerDown
      let box: CaretBox | null
      if (!fresh && last && samePosition(last.position, found.position)) {
        const kept = last.box.top - last.elTop
        const { before, after } = found.places
        box = [after, before].find((b) => b && Math.abs(b.top - elTop - kept) < b.height / 2) ?? after ?? before
      } else {
        const moved: CaretIntent = fresh && (intentEl === null || intentEl === el) ? intent : { kind: 'none' }
        // Vertical tops are compared in the element's coordinates.
        const dy = moved.kind === 'vertical' ? elTop : 0
        box = chooseCaretBox(shift(found.places, -dy), moved)
        if (box) box = { ...box, top: box.top + dy }
      }
      if (!box) {
        off()
        last = null
        noteDrawnLine(null)
        return
      }
      delete caret.dataset.off
      if (!place(box)) {
        off()
        return
      }
      last = { position: found.position, box, elTop }
      // The line it shows, for the keys that read it (`caretLine`).
      noteDrawnLine({ ...found.position, top: box.top - elTop, height: box.height })
    }

    // The frame is asked for once the code that caused the change has run.
    // A row reached by ↑/↓ takes focus, which puts the selection at its
    // start, and has its caret placed in the next frame (OutlinerContext's
    // landing); asking during the focus itself would measure first in that
    // frame and draw the caret at the row's start for one frame.
    function schedule() {
      dirty = true
      if (frame !== 0 || asking) return
      asking = true
      queueMicrotask(() => {
        asking = false
        if (dirty && frame === 0) frame = requestAnimationFrame(update)
      })
    }

    // A move to a display of another density changes the caret's width and
    // the pixels it snaps to: measure it again there.
    let density: MediaQueryList | null = null
    function watchDensity() {
      density?.removeEventListener('change', onDensity)
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      density.addEventListener('change', onDensity)
    }
    function onDensity() {
      watchDensity()
      schedule()
    }
    watchDensity()

    // ── The hold ──────────────────────────────────────────────────────────
    let held: HTMLElement | null = null
    let holdTimer: number | undefined
    const releaseHold = () => {
      held?.removeAttribute('data-caret-hold')
      held = null
    }
    const hold = () => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el === document.body) return
      if (held !== el) releaseHold()
      el.setAttribute('data-caret-hold', '')
      held = el
      window.clearTimeout(holdTimer)
      holdTimer = window.setTimeout(releaseHold, CARET_HOLD_MS)
    }

    // ── What moved it ─────────────────────────────────────────────────────
    // Measure what the last gesture did before taking the next: a click and
    // a key inside one frame would otherwise share a measure, and ↓ would
    // count lines from where the caret was before the click. The click's
    // `selectionchange` may not have fired yet, so a gesture still unmeasured
    // counts as pending too. A gesture asks for no frame of its own: the
    // selection change it causes does.
    const flush = () => {
      if (frame === 0 && !gesture && !dirty) return
      if (frame !== 0) cancelAnimationFrame(frame)
      update()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (MODIFIERS.has(e.key)) return
      flush()
      gesture = true
      intentEl = document.activeElement
      if (e.key === 'ArrowRight' && e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey) {
        intent = { kind: 'lineEnd' }
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.metaKey && !e.shiftKey && last?.position.el === document.activeElement) {
        intent = { kind: 'vertical', dir: e.key === 'ArrowUp' ? 'up' : 'down', fromTop: last.box.top - last.elTop }
      } else {
        intent = { kind: 'none' }
      }
    }
    const onPointerDown = (e: PointerEvent) => {
      flush()
      gesture = true
      pointerDown = true
      intent = { kind: 'pointer', y: e.clientY }
      intentEl = null
    }
    const onPointerMove = (e: PointerEvent) => {
      if (pointerDown) intent = { kind: 'pointer', y: e.clientY }
    }
    const onPointerUp = () => {
      pointerDown = false
    }
    const onSelection = () => {
      hold()
      schedule()
    }

    const doc: Array<[string, EventListener]> = [
      ['selectionchange', onSelection],
      ['input', onSelection],
      ['focusin', schedule],
      ['focusout', schedule],
      ['compositionupdate', schedule],
      ['scroll', schedule],
      ['keydown', onKeyDown as EventListener],
      ['pointerdown', onPointerDown as EventListener],
      ['pointermove', onPointerMove as EventListener],
      ['pointerup', onPointerUp],
      ['pointercancel', onPointerUp],
    ]
    for (const [type, fn] of doc) document.addEventListener(type, fn, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    window.addEventListener('focus', schedule)
    window.addEventListener('blur', schedule)
    document.fonts.addEventListener('loadingdone', schedule)
    schedule()

    return () => {
      for (const [type, fn] of doc) document.removeEventListener(type, fn, { capture: true })
      window.removeEventListener('resize', schedule)
      window.removeEventListener('focus', schedule)
      window.removeEventListener('blur', schedule)
      document.fonts.removeEventListener('loadingdone', schedule)
      density?.removeEventListener('change', onDensity)
      if (frame !== 0) cancelAnimationFrame(frame)
      resizes.disconnect()
      mutations.disconnect()
      window.clearTimeout(holdTimer)
      releaseHold()
      if (drawnOn) drawnOn.removeAttribute('data-caret-drawn')
      caret.remove()
    }
  }, [])
}
