// The state a page has to be in before it is printed or made a PDF (#2243):
// its calls answered, a long list read whole, its faces and pictures loaded,
// and nothing on it still moving. A page asked for as it opens is otherwise
// printed with its title part of the way from the row it was opened from
// (`BlockTitleText`). It waits for that state and for no length of time; a
// page that never reaches it within the limit is refused, never printed.

import { callsInFlight, callsLanded } from './calls-in-flight.js'

/** The longest a page is waited for before the print or export is refused. */
const PAGE_WAIT_MS = 30_000

/** The frames in a row the page stands unchanged: a motion just mounted writes its first values a frame late. */
const STILL_FRAMES = 3

export class PageNotReadyError extends Error {}

const frame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve()
    })
  })

/** A CSS animation or transition on its way to an end; a breathing caret and a scroll's fade are not. */
function moving(el: Element): boolean {
  if (typeof el.getAnimations !== 'function') return false
  return el
    .getAnimations({ subtree: true })
    .some((a) => a.playState === 'running' && a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity)
}

async function picturesLoaded(el: Element): Promise<void> {
  const pictures = [...el.querySelectorAll('img')]
  // A picture below the view is not asked for until it is wanted.
  for (const picture of pictures) if (picture.loading === 'lazy') picture.loading = 'eager'
  await Promise.allSettled(pictures.map((picture) => picture.decode()))
}

/** True when `el` stays as it is for `STILL_FRAMES` frames, with nothing asked for and nothing moving. */
async function standsStill(el: Element, busy: () => boolean): Promise<boolean> {
  const changes: MutationRecord[] = []
  const watch = new MutationObserver((records) => {
    changes.push(...records)
  })
  watch.observe(el, { subtree: true, childList: true, characterData: true, attributes: true })
  try {
    for (let i = 0; i < STILL_FRAMES; i++) {
      await frame()
      // `view-fading`: a switch of view is cross-fading (`NavigationContext`).
      if (changes.length > 0 || busy() || callsInFlight() > 0 || moving(el) || document.documentElement.classList.contains('view-fading')) return false
    }
    return true
  } finally {
    watch.disconnect()
  }
}

async function settle(page: () => Element | null, busy: () => boolean, over: () => boolean): Promise<void> {
  while (!over()) {
    await callsLanded()
    await document.fonts.ready
    const el = page()
    if (el === null) {
      await frame()
      continue
    }
    await picturesLoaded(el)
    if (await standsStill(el, busy)) return
  }
}

/**
 * Resolves once the page `page` finds is at rest, `busy` saying whether a long
 * list is still being read; rejects with `PageNotReadyError` after `within` ms.
 */
export async function pageAtRest(page: () => Element | null, busy: () => boolean, within = PAGE_WAIT_MS): Promise<void> {
  let over = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      over = true
      reject(new PageNotReadyError('The page did not come to rest.'))
    }, within)
  })
  try {
    await Promise.race([settle(page, busy, () => over), limit])
  } finally {
    clearTimeout(timer)
  }
}
