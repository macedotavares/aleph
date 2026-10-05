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

import { pageSheet } from './page-sheet.js'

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

/** A token's duration in milliseconds, as the page computes it now. */
function tokenMs(name: string): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const n = parseFloat(raw)
  if (!Number.isFinite(n)) return 0
  return raw.endsWith('ms') ? n : n * 1000
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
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
  const height = merged ? line!.offsetHeight : el.offsetHeight
  if (height === 0) return

  const stand = document.createElement('div')
  stand.className = 'row-leave'
  stand.inert = true
  stand.setAttribute('aria-hidden', 'true')
  stand.style.cssText = `display: block; height: ${height}px; overflow: clip; pointer-events: none;`
  parent.insertBefore(stand, el)

  if (!merged) {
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

/** The row's ancestors with a class, outermost first, up to <body>. */
function ancestorsOf(el: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = []
  for (let a = el.parentElement; a !== null && a !== document.documentElement; a = a.parentElement) {
    if (a.className !== '' && typeof a.className === 'string') out.push(a)
  }
  return out.reverse()
}
