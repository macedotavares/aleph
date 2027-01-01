// The window's half of a take-out (docs/plans/moved-out-row.md, section 6.8): a row that left a shared node has ids of
// its own once the main process answers, and the window shows it as the same row. Its held rows and its list take the
// new ids with no fade, the caret goes to the new row at the offset it had, a letter typed meanwhile comes with it,
// and a save that still names the old id reaches the new one for a moment. The landing is a spy bridge.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TakenOut } from '@aleph/shared'
import { setBumpBridge } from './data-version-bridge.js'
import { resolveRow, ROW_RENAMED_EVENT, takenBackLanded, takenOutLanded, type RowRenamed } from './taken-out-rows.js'
import { serializeEditorDOM, setCursorAt, setEditorContent } from '../lib/editor-dom.js'

// Ana's Trip plan shares "Book the ferry" and the row under it with Bea, who moves it into her Notebook.
const TRIP = '0190c000-0000-7000-8000-000000000001'
const FERRY = '0190c000-0000-7000-8000-000000000002'
const TIDES = '0190c000-0000-7000-8000-000000000003'
const FERRY_OWN = '0190c000-0000-7000-8000-0000000000a2'
const TIDES_OWN = '0190c000-0000-7000-8000-0000000000a3'

const TAKEN: TakenOut = {
  node: TRIP,
  root: [FERRY, FERRY_OWN],
  place: ['p-ferry', 'p-ferry-own'],
  blocks: [
    [FERRY, FERRY_OWN],
    [TIDES, TIDES_OWN],
  ],
  places: [
    ['p-ferry', 'p-ferry-own'],
    ['p-tides', 'p-tides-own'],
  ],
  others: [],
  unwrapped: null,
}

type Bump = (topics?: string[], afterNotify?: () => void, options?: { still?: string[]; swapped?: Array<readonly [string, string]> }) => void

let bumps: Array<Parameters<Bump>>
let renamed: RowRenamed[]
const hear = (e: Event) => {
  renamed.push((e as CustomEvent<RowRenamed>).detail)
}

/** A row's editor on the page, showing `text`. */
function editor(blockId: string, text: string): HTMLDivElement {
  const el = document.createElement('div')
  el.dataset['blockId'] = blockId
  el.tabIndex = 0
  setEditorContent(el, text)
  document.body.appendChild(el)
  return el
}

beforeEach(() => {
  bumps = []
  renamed = []
  const bump: Bump = (...args) => {
    bumps.push(args)
    args[1]?.()
  }
  setBumpBridge({
    bump,
    hear: () => {},
    notify: () => {},
    landEdit: () => null,
    settleEdit: () => {},
    editRows: () => undefined,
    shownList: () => undefined,
  })
  window.addEventListener(ROW_RENAMED_EVENT, hear)
})

afterEach(() => {
  takenBackLanded(TAKEN)
  window.removeEventListener(ROW_RENAMED_EVENT, hear)
  setBumpBridge(null)
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('a save that names a row a take-out renamed', () => {
  it('goes to the new id for 3 s, then to the id it names', () => {
    vi.useFakeTimers()
    expect(resolveRow(FERRY)).toBe(FERRY)
    takenOutLanded(TAKEN)
    expect(resolveRow(FERRY)).toBe(FERRY_OWN)
    expect(resolveRow(TIDES)).toBe(TIDES_OWN)
    // A new id, and an id no take-out named, stay as they are.
    expect(resolveRow(FERRY_OWN)).toBe(FERRY_OWN)
    expect(resolveRow(TRIP)).toBe(TRIP)
    vi.advanceTimersByTime(2999)
    expect(resolveRow(FERRY)).toBe(FERRY_OWN)
    vi.advanceTimersByTime(2)
    expect(resolveRow(FERRY)).toBe(FERRY)
  })

  it('goes to the id it names once an undo took the rows back', () => {
    takenOutLanded(TAKEN)
    takenBackLanded(TAKEN)
    expect(resolveRow(FERRY)).toBe(FERRY)
    expect(resolveRow(TIDES)).toBe(TIDES)
  })
})

describe('the rows on screen', () => {
  it('take the new ids as the same rows, with no fade, and the old ones again after the take-back', () => {
    takenOutLanded(TAKEN)
    expect(bumps.at(-1)?.[2]).toEqual({ swapped: TAKEN.places, still: [FERRY_OWN, TIDES_OWN] })
    takenBackLanded(TAKEN)
    expect(bumps.at(-1)?.[2]).toEqual({
      swapped: [
        ['p-ferry-own', 'p-ferry'],
        ['p-tides-own', 'p-tides'],
      ],
      still: [FERRY, TIDES],
    })
  })

  it('send the caret to the new row at the offset it had, and no caret when no renamed row held it', () => {
    const old = editor(FERRY, 'Book the ferry')
    old.focus()
    setCursorAt(old, 4)
    takenOutLanded(TAKEN)
    expect(renamed).toEqual([{ from: FERRY, to: FERRY_OWN, col: 4 }])
    renamed.length = 0
    editor(TRIP, 'Trip plan').focus()
    takenOutLanded(TAKEN)
    expect(renamed).toEqual([])
  })

  it('give the new row the letters typed in the old one before it mounted, as typing the row saves', async () => {
    const old = editor(FERRY, 'Book the ferry soon')
    old.focus()
    setCursorAt(old, 'Book the ferry soon'.length)
    takenOutLanded(TAKEN)
    expect(renamed).toEqual([{ from: FERRY, to: FERRY_OWN, col: 'Book the ferry soon'.length }])
    // The old row goes, and the new one mounts with the text the main process renamed.
    old.remove()
    const inputs: string[] = []
    document.body.addEventListener('input', (e) => {
      inputs.push(serializeEditorDOM(e.target as HTMLElement))
    })
    const mounted = editor(FERRY_OWN, 'Book the ferry')
    await Promise.resolve()
    expect(serializeEditorDOM(mounted)).toBe('Book the ferry soon')
    expect(inputs).toEqual(['Book the ferry soon'])
  })

  it('leave a new row that mounts with the old row’s text as it is', async () => {
    const old = editor(FERRY, 'Book the ferry')
    old.focus()
    takenOutLanded(TAKEN)
    old.remove()
    const inputs: string[] = []
    document.body.addEventListener('input', () => {
      inputs.push('input')
    })
    editor(FERRY_OWN, 'Book the ferry')
    await Promise.resolve()
    expect(inputs).toEqual([])
  })
})
