// How a removed row leaves (docs/plans/u3b-rows-undo-views.md, item 2;
// design-system D43).
//
// The live row goes from React at once, as it always has: a row kept mounted
// through its exit would keep its editor focusable, its blur cleanup armed,
// its hooks fetching a block that is gone, and its `layoutId` alive beside a
// moved copy, the duplicates `AnimatePresence` around rows caused in May.
// What stays is a stand-in, put in the row's place in its list while React
// removes the row: it holds the row's height, so nothing moves in that
// commit, then closes on the row spring and pushes the rows below up, the
// way a collapse pushes them. Inside it a picture of the row fades over
// `quick`.
//
// The picture lives in a closed shadow root, so no lookup finds it:
// `querySelector`, the focus keeper, the marquee and a Playwright locator
// all see the row gone at once. The root carries the page's rules, and wraps
// the copy in boxes that repeat the classes of the row's ancestors with
// `display: contents`, so a rule that names an ancestor still matches.
// Inherited values (ink, type, the theme's tokens) reach it through the
// stand-in, which sits where the row sat.
//
// A list an edit brings that no list's rows travel past (a field's own rows
// under Values, D13) arrives the same way played forwards: its space opens
// on the row spring and pushes what is below (`arriveAsSpace`).

import { pageSheet } from './page-sheet.js'
import { token, tokenMs } from './css-tokens.js'
import { present } from '@aleph/shared'

// The longest leave is the row spring's run to rest. The stand-in goes when
// its animation ends, or after this at the latest, should it never run (a
// window macOS reports as covered stops producing frames).
const LEAVE_FALLBACK_MS = 1000

let chainSheet: CSSStyleSheet | null = null

/** The ancestors' boxes lay out nothing and draw nothing of their own. */
function chainRules(): CSSStyleSheet {
  if (chainSheet === null) {
    chainSheet = new CSSStyleSheet()
    chainSheet.replaceSync(`
      .row-leave-chain { display: contents !important; }
      .row-leave-chain::before, .row-leave-chain::after { content: none !important; }
    `)
  }
  return chainSheet
}

/** A picture of the row `el`, in a shadow root of `stand` with the ancestors' own classes around it, that fades out. */
function fadePicture(stand: HTMLElement, el: HTMLElement): void {
  const root = stand.attachShadow({ mode: 'closed' })
  root.adoptedStyleSheets = [pageSheet(), chainRules()]
  let into: ParentNode = root
  for (const ancestor of ancestorsOf(el)) {
    const box = document.createElement('div')
    box.className = `${ancestor.className} row-leave-chain`
    for (const attr of ancestor.attributes) {
      if (attr.name.startsWith('data-')) box.setAttribute(attr.name, attr.value)
    }
    into.appendChild(box)
    into = box
  }
  const copy = el.cloneNode(true) as HTMLElement
  copy.removeAttribute('data-row-leaving')
  // motion's travel and an arrival's fade, mid-flight when the row went.
  copy.style.transform = 'none'
  copy.style.opacity = ''
  into.appendChild(copy)
  copy.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: tokenMs('--motion-quick'),
    easing: token('--ease-out') || 'ease-out',
    fill: 'forwards',
  })
}

/**
 * Leaves a stand-in for the row `el` (its `.outline-item`) that closes over
 * the row spring while a picture of the row fades. Call it while React is
 * removing the row (a layout effect's cleanup), when the element is still
 * whole and in place.
 */
export function leaveAsSpace(el: HTMLElement): void {
  // Nothing to play where nothing animates (jsdom).
  if (typeof el.animate !== 'function') return
  const parent = el.parentNode
  if (parent === null) return
  // A row inside a leaving row goes with its picture.
  if (el.parentElement?.closest('[data-row-leaving]')) return
  // Under reduced motion travel is 0: the rows below are in place in the
  // next frame, and a picture fading over them would cover them.
  const travel = tokenMs('--motion-travel')
  if (travel <= 0) return
  el.setAttribute('data-row-leaving', '')

  // A merge hid its leaving row's line at the key (`hideLeavingRow`), and its
  // children moved into the surviving row in this same commit: the line's
  // space is what goes, with no picture, or the children would show twice.
  const line = el.querySelector<HTMLElement>(':scope > .outline-item-row')
  const merged = line?.hasAttribute('data-leaving') === true
  const height = merged ? present(line).offsetHeight : el.offsetHeight
  if (height === 0) return

  const stand = document.createElement('div')
  stand.className = 'row-leave'
  stand.inert = true
  stand.setAttribute('aria-hidden', 'true')
  stand.style.cssText = `display: block; height: ${height}px; overflow: clip; pointer-events: none;`
  parent.insertBefore(stand, el)

  if (!merged) fadePicture(stand, el)

  let removed = false
  const remove = () => {
    if (removed) return
    removed = true
    stand.remove()
  }
  const closing = stand.animate([{ height: `${height}px` }, { height: '0px' }], {
    duration: travel,
    easing: token('--ease-spring') || 'ease-out',
    fill: 'forwards',
  })
  void closing.finished.then(remove, remove)
  window.setTimeout(remove, Math.max(LEAVE_FALLBACK_MS, travel + 200))

  // After the commit that removes the row. If it is still in place, the
  // unmount was StrictMode's rehearsal, which mounts it again at once.
  queueMicrotask(() => {
    if (!el.isConnected) return
    el.removeAttribute('data-row-leaving')
    remove()
  })
}

/**
 * Brings a list an edit adds, the leave played forwards: `el`, just mounted
 * at its full height, fades in over `base` while its space grows from
 * nothing on the row spring and pushes what is below it down, clipped while
 * it grows (design-system D13, a field's own rows under Values). Call it in
 * a layout effect, before the first paint. The space opens to
 * `calc-size(auto)`, so rows inside that load while it grows are in the
 * space it ends at. Under reduced motion the space is there at once and the
 * fade runs at `quick`, as a row's arrival does (D43). Returns what stops
 * both, for a rehearsal's unmount.
 */
export function arriveAsSpace(el: HTMLElement): () => void {
  // Nothing to play where nothing animates (jsdom).
  if (typeof el.animate !== 'function') return noop
  // Played here, beside the space: motion's `initial` is skipped under a
  // body that mounted at rest, which a field's page is.
  const fading = el.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: tokenMs('--motion-base'),
    easing: token('--ease-out') || 'ease-out',
  })
  const travel = tokenMs('--motion-travel')
  if (travel <= 0) return () => { fading.cancel() }
  // `CollapsibleBody`'s clip: `clip`, never `hidden`, which would make it a
  // scroll container that a row focused inside scrolls; and `flow-root`, so
  // the last row's bottom margin, which collapses through the list at rest,
  // is inside the space it grows, and the space ends where the rest begins.
  const rest = { overflow: el.style.overflow, display: el.style.display }
  el.style.overflow = 'clip'
  el.style.display = 'flow-root'
  const opening = el.animate([{ height: '0px' }, { height: 'calc-size(auto, size)' }], {
    duration: travel,
    easing: token('--ease-spring') || 'ease-out',
  })
  let done = false
  const finish = () => {
    if (done) return
    done = true
    el.style.overflow = rest.overflow
    el.style.display = rest.display
  }
  void opening.finished.then(finish, finish)
  // A window macOS reports as covered produces no frames: the space is
  // whole by then anyway.
  const fallback = window.setTimeout(() => {
    if (opening.playState !== 'finished') opening.finish()
  }, Math.max(LEAVE_FALLBACK_MS, travel + 200))
  return () => {
    window.clearTimeout(fallback)
    fading.cancel()
    opening.cancel()
    finish()
  }
}

function noop(): void { /* a handler that deliberately does nothing */ }

/** The row's ancestors with a class, outermost first, up to <body>. */
function ancestorsOf(el: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = []
  for (let a = el.parentElement; a !== null && a !== document.documentElement; a = a.parentElement) {
    if (a.className !== '' && typeof a.className === 'string') out.push(a)
  }
  return out.reverse()
}
