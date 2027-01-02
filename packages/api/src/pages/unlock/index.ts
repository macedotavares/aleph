// The page that unlocks a private link (docs/plans/network-2-links.md, 2b). The instance sends it at every
// address of a person's that holds no published node, since it can't know which are links: what stands after
// the `#` never leaves the browser. With no link's part there, the page stays as it came.

import { parseLinkFragment, type LinkFragment } from '@aleph/shared'
import { openLink, type Opened, type Seen } from './ask.js'
import { show } from './dom.js'
import { nodeView, shelve, stateView, type About, type Shelf } from './view.js'

const fragment = (): LinkFragment | null => parseLinkFragment(location.hash.slice(1))

/** What this browser keeps of the links it opened. A browser that keeps nothing still opens them. */
const seen: Seen = {
  read(room) {
    try {
      const [turn, seq] = (localStorage.getItem(`link-${room}`) ?? '').split('.').map(Number)
      return turn === undefined || seq === undefined || Number.isNaN(turn) || Number.isNaN(seq) ? null : [turn, seq]
    } catch {
      // why: a browser set to keep nothing for a site throws here.
      return null
    }
  },
  write(room, standing) {
    try {
      localStorage.setItem(`link-${room}`, standing.join('.'))
    } catch {
      // why: the same, and a full store. The link opens, and an older answer goes unnoticed next time.
    }
  },
}

/** Asks for every face the page's sheet names before the node is known: a browser asks only for those its text needs, which would tell the instance about the text. */
const askForFaces = (): void => {
  for (const face of document.fonts) {
    face.load().catch(() => {
      // why: a face that doesn't arrive leaves the text in the browser's own.
    })
  }
}

/**
 * Where a place was read: the first row in view, and how far its top stands from the window's. A browser guesses the
 * height of a long list's rows that are out of view, so a distance from the top means another row each time.
 */
interface Read {
  row: number
  top: number
}
const rowsOf = (main: HTMLElement): HTMLElement[] => [...main.querySelectorAll<HTMLElement>('ul.outline > li')]

/** The row at the window's top, or null above the first one. */
function readNow(main: HTMLElement): Read | null {
  const rows = rowsOf(main)
  let [low, high] = [0, rows.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if ((rows[middle]?.getBoundingClientRect().bottom ?? 0) > 0) high = middle
    else low = middle + 1
  }
  const top = rows[low]?.getBoundingClientRect().top
  return top === undefined || (low === 0 && top > 0) ? null : { row: low, top }
}

/** The place is kept with the browser's own history, so that Back and a reload return there. */
let keeping: ReturnType<typeof setTimeout> | undefined
function keepPlace(main: HTMLElement): void {
  clearTimeout(keeping)
  history.replaceState({ read: readNow(main) }, '')
}

/**
 * Keeps the place once the reader stops, and as they leave it: a long list goes on moving for a while after a jump, as
 * the browser measures its rows, and some browsers take only so many writes of their history.
 */
function keepPlaces(main: HTMLElement): void {
  const now = (): void => {
    keepPlace(main)
  }
  addEventListener(
    'scroll',
    () => {
      clearTimeout(keeping)
      keeping = setTimeout(now, 100)
    },
    { passive: true },
  )
  main.addEventListener('click', now, { capture: true })
  addEventListener('pagehide', now)
}

function returnToPlace(main: HTMLElement): void {
  const read = (history.state as { read?: Read | null } | null)?.read
  const row = read == null ? undefined : rowsOf(main)[read.row]
  if (read == null || row === undefined) {
    scrollTo(0, 0)
    return
  }
  row.scrollIntoView({ block: 'start', behavior: 'instant' })
  scrollBy(0, -read.top)
}

/** The link whose node the page shows, and what draws it at the place the address names. */
let drawn: { text: string; draw: () => void } | null = null

/** Opens the link of `first`, and shows its node or what came of it. */
async function unlock(main: HTMLElement, first: LinkFragment): Promise<void> {
  const { person = '', node = '', name, handle = '', domain = '' } = main.dataset
  const about: About = { name, handle, domain }
  const address = `${location.origin}${location.pathname}#${first.text}`
  const opened: Opened = await openLink({ part: first.part, person, node, origin: location.origin, seen }).catch((error: unknown) => {
    // why: a fault in the page's own code must not read as an address with no node, which is what the page came with.
    console.error(error)
    return { is: 'refused' }
  })
  document.documentElement.classList.remove('is-unlocking')
  if (opened.is !== 'release' && opened.is !== 'reading') {
    show(main, stateView(opened, about, address))
    return
  }
  const shelf: Shelf = shelve(opened)
  const draw = (): void => {
    show(main, nodeView(shelf, fragment() ?? first, about, address))
    returnToPlace(main)
  }
  draw()
  drawn = { text: first.text, draw }
  history.scrollRestoration = 'manual'
  keepPlaces(main)
}

function start(first: LinkFragment): void {
  const main = document.querySelector('main')
  if (main === null) return
  askForFaces()
  main.tabIndex = -1
  void unlock(main, first)
}

const first = fragment()
if (first !== null) {
  // Before the page is drawn, so that the sentence for an address with no link never shows for one with a link.
  document.documentElement.classList.add('is-unlocking')
  addEventListener('DOMContentLoaded', () => {
    start(first)
  })
}
addEventListener('hashchange', () => {
  clearTimeout(keeping)
  const now = fragment()
  if (drawn !== null && now?.text === drawn.text) {
    drawn.draw()
    document.querySelector('main')?.focus({ preventScroll: true })
  } else if (now !== null || first !== null) location.reload() // why: another link pasted over this one changes the part alone, which loads no page.
})
