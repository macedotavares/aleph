// Enter's hold (`enter-hold.ts`): the text typed between Enter and the
// caret's arrival in the new row goes into the new row, typed on the row
// being left or on the page once focus has fallen there (the row being left
// mounted again, 2026-11-24) or in that row's editor mounted again, where the
// focus keeper put the caret, and back into the row being left when the Enter
// is refused. A paste in that wait goes the same way, in its place among the
// letters (backlog #2247), also once focus has fallen to the page (backlog
// #2274), and so does a Tab or Shift+Tab (backlog #2273).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { present } from '@aleph/shared'
import { enterHoldOpen, holdEnterTyping } from './enter-hold.js'

/** A contenteditable row editor, as jsdom has no `isContentEditable` of its own. */
function editor(blockId: string): HTMLDivElement {
  const el = document.createElement('div')
  el.contentEditable = 'true'
  Object.defineProperty(el, 'isContentEditable', { value: true })
  el.tabIndex = -1
  el.dataset.blockId = blockId
  document.body.appendChild(el)
  return el
}

/** A letter typed in an editor: the input it would make, and whether a handler took it. */
function typeIn(el: HTMLElement, data: string): boolean {
  const e = new InputEvent('beforeinput', { inputType: 'insertText', data, bubbles: true, cancelable: true })
  el.dispatchEvent(e)
  return e.defaultPrevented
}

/** A keydown at the focused element, and whether a handler ahead of it took it. */
function press(key: string, mods: Partial<KeyboardEventInit> = {}): boolean {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods })
  ;(document.activeElement ?? document.body).dispatchEvent(e)
  return e.defaultPrevented
}

const tick = () =>
  new Promise<void>((r) => {
    queueMicrotask(r)
  })

/** A focused row being left, its Enter held, and the stand-in for the insertion jsdom's `execCommand` lacks. */
function begin() {
  const insert = vi.fn<(command: string, ui: boolean, text: string) => boolean>(() => true)
  document.execCommand = (command, ui = false, text = '') => insert(command, ui, text)
  const left = editor('left')
  left.focus()
  return { insert, left, hold: holdEnterTyping(left) }
}

/** As `begin`, the insertion noting the text and the element holding focus when it lands. */
function beginRecording() {
  const into: Array<{ text: string; at: Element | null }> = []
  document.execCommand = (_: string, __: boolean, text: string) => {
    const last = into.at(-1)
    if (last?.at === document.activeElement) last.text += text
    else into.push({ text, at: document.activeElement })
    return true
  }
  const left = editor('left')
  left.focus()
  return { into, left, hold: holdEnterTyping(left) }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

/** jsdom has neither: a clipboard with its text and files, and the paste event that carries it. */
class Clipboard {
  readonly data = new Map<string, string>()
  readonly files: File[] = []
  readonly items = { add: (file: File) => this.files.push(file) }
  get types(): string[] {
    return [...this.data.keys(), ...(this.files.length > 0 ? ['Files'] : [])]
  }
  setData(type: string, value: string) {
    this.data.set(type, value)
  }
  getData(type: string) {
    return this.data.get(type) ?? ''
  }
}
class PasteEvent extends Event {
  readonly clipboardData: Clipboard | null
  constructor(type: string, init: EventInit & { clipboardData?: Clipboard }) {
    super(type, init)
    this.clipboardData = init.clipboardData ?? null
  }
}

/**
 * A paste in an editor, and whether a handler ahead of the row's own took
 * it. The clipboard empties once the event is over, as a browser's does.
 */
function pasteIn(el: HTMLElement, text: string, html = ''): boolean {
  const clipboard = new Clipboard()
  clipboard.setData('text/plain', text)
  if (html !== '') clipboard.setData('text/html', html)
  clipboard.items.add(new File(['x'], 'list.txt'))
  const e = new PasteEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true })
  el.dispatchEvent(e)
  clipboard.data.clear()
  clipboard.files.length = 0
  return e.defaultPrevented
}

/** The pastes that reach `el`'s own handler: the editor each landed in, its text, HTML and files. */
function pastesReaching(el: HTMLElement) {
  const seen: Array<{ text: string; html: string; files: string[]; at: Element | null }> = []
  el.addEventListener('paste', (e) => {
    const data = e instanceof PasteEvent ? e.clipboardData : null
    seen.push({
      text: data?.getData('text/plain') ?? '',
      html: data?.getData('text/html') ?? '',
      files: (data?.files ?? []).map((f) => f.name),
      at: document.activeElement,
    })
  })
  return seen
}

function stubClipboard() {
  vi.stubGlobal('DataTransfer', Clipboard)
  vi.stubGlobal('ClipboardEvent', PasteEvent)
}

describe('holdEnterTyping', () => {
  it('types what was typed on the row being left into the new row', async () => {
    // jsdom has no execCommand: the insertion is what's checked.
    const { insert, left, hold } = begin()
    expect(typeIn(left, 'a')).toBe(true)
    expect(typeIn(left, 'b')).toBe(true)
    const made = editor('made')
    hold.landIn('made')
    made.focus()
    await tick()
    expect(insert.mock.calls.map(([, , text]) => text).join('')).toBe('ab')
  })

  it('types what was held a character at a time, as the keys were pressed (backlog #1753)', async () => {
    const { insert, left, hold } = begin()
    for (const char of '=sum') typeIn(left, char)
    const made = editor('made')
    hold.landIn('made')
    made.focus()
    await tick()
    expect(insert.mock.calls.map(([, , text]) => text)).toEqual(['=', 's', 'u', 'm'])
  })

  it('holds a letter typed once focus fell to the page, and the keeper behind it never sees it', async () => {
    const { insert, left, hold } = begin()
    expect(typeIn(left, 'm')).toBe(true)
    // The row being left is mounted again: its editor goes, and focus falls to the page.
    left.remove()
    left.blur()
    expect(document.activeElement).toBe(document.body)
    const keeper = vi.fn()
    window.addEventListener('keydown', keeper)
    try {
      expect(press('a')).toBe(true)
      expect(press(' ')).toBe(true)
      expect(press('d')).toBe(true)
      // Not typing: the page's.
      expect(press('ArrowDown')).toBe(false)
      expect(press('z', { metaKey: true })).toBe(false)
      expect(keeper).toHaveBeenCalledTimes(2)
    } finally {
      window.removeEventListener('keydown', keeper)
    }
    const made = editor('made')
    hold.landIn('made')
    made.focus()
    await tick()
    expect(insert.mock.calls.map(([, , text]) => text).join('')).toBe('ma d')
    // The hold is over: a letter on the page is the keeper's again.
    made.blur()
    expect(press('x')).toBe(false)
  })

  it('puts the letters typed on the page back into the row being left when the Enter is refused', () => {
    // The insertion lands where focus is at the call: the row being left.
    const { into, left, hold } = beginRecording()
    expect(typeIn(left, 'm')).toBe(true)
    left.blur()
    expect(document.activeElement).toBe(document.body)
    expect(press('a')).toBe(true)
    expect(press('p')).toBe(true)
    hold.release()
    expect(into).toEqual([{ text: 'map', at: left }])
  })

  it('puts them into the row being left mounted again, when its first editor is gone', () => {
    const { into, left, hold } = beginRecording()
    left.remove()
    left.blur()
    const again = editor('left')
    expect(press('o')).toBe(true)
    expect(press('k')).toBe(true)
    hold.release()
    expect(into).toEqual([{ text: 'ok', at: again }])
  })

  it('holds letters typed once the focus keeper put the caret in the row being left mounted again', async () => {
    const { insert, left, hold } = begin()
    expect(typeIn(left, 'm')).toBe(true)
    // The row being left is mounted again, and the keeper's restore puts the
    // caret in its new editor before the new row takes it.
    left.remove()
    left.blur()
    const again = editor('left')
    again.focus()
    expect(typeIn(again, 'a')).toBe(true)
    expect(typeIn(again, 'p')).toBe(true)
    const made = editor('made')
    hold.landIn('made')
    made.focus()
    await tick()
    expect(insert.mock.calls.map(([, , text]) => text).join('')).toBe('map')
    // The hold is over: typing in the row is its own again.
    expect(typeIn(again, 'x')).toBe(false)
  })

  it('puts them back into the editor the keeper restored when the Enter is refused', () => {
    const { into, left, hold } = beginRecording()
    left.remove()
    left.blur()
    const again = editor('left')
    again.focus()
    expect(typeIn(again, 'o')).toBe(true)
    expect(typeIn(again, 'k')).toBe(true)
    hold.release()
    expect(into).toEqual([{ text: 'ok', at: again }])
  })

  it('presses an Enter held among the letters in the new row, and types what follows in the row it makes (backlog #1991)', async () => {
    const { into, left, hold } = beginRecording()
    const enterOnLeft = vi.fn()
    left.addEventListener('keydown', enterOnLeft)
    typeIn(left, 'a')
    expect(press('Enter')).toBe(true)
    typeIn(left, 'b')
    // The row being left never sees the second Enter.
    expect(enterOnLeft).not.toHaveBeenCalled()
    const made = editor('made')
    let next: ReturnType<typeof holdEnterTyping> | null = null
    made.addEventListener('keydown', () => {
      next = holdEnterTyping(made)
    })
    hold.landIn('made')
    made.focus()
    await tick()
    expect(into).toEqual([{ text: 'a', at: made }])
    const third = editor('third')
    present(next as ReturnType<typeof holdEnterTyping> | null).landIn('third')
    third.focus()
    await tick()
    expect(into).toEqual([
      { text: 'a', at: made },
      { text: 'b', at: third },
    ])
  })

  it('types on in the row when a held Enter makes none, and leaves an Enter with a modifier alone', () => {
    const { into, left, hold } = beginRecording()
    typeIn(left, 'a')
    expect(press('Enter', { shiftKey: true })).toBe(false)
    press('Enter')
    typeIn(left, 'b')
    hold.release()
    expect(into).toEqual([{ text: 'ab', at: left }])
  })

  it('leaves typing in another row with an editor of its own to that row', () => {
    const left = editor('left')
    const other = editor('other')
    left.focus()
    const hold = holdEnterTyping(left)
    other.focus()
    expect(typeIn(other, 'q')).toBe(false)
    hold.release()
  })

  it('leaves a key pressed in another editor to that editor', () => {
    const left = editor('left')
    const other = editor('other')
    left.focus()
    const hold = holdEnterTyping(left)
    other.focus()
    expect(press('q')).toBe(false)
    hold.release()
  })

  it('holds a paste in the row being left, and pastes it in the new row after the letters typed before it (backlog #2247)', async () => {
    stubClipboard()
    const { into, left, hold } = beginRecording()
    const onLeft = pastesReaching(left)
    typeIn(left, 'a')
    expect(pasteIn(left, '12.40\n8.15', '<p>12.40</p>')).toBe(true)
    typeIn(left, 'b')
    // The row being left's own paste never sees it.
    expect(onLeft).toEqual([])
    const made = editor('made')
    const onMade = pastesReaching(made)
    // The paste lands between the letters, in the order the keys came.
    const order: string[] = []
    made.addEventListener('paste', () => order.push('paste'))
    document.execCommand = (_: string, __: boolean, text: string) => {
      order.push(text)
      into.push({ text, at: document.activeElement })
      return true
    }
    hold.landIn('made')
    made.focus()
    await tick()
    expect(onMade).toEqual([{ text: '12.40\n8.15', html: '<p>12.40</p>', files: ['list.txt'], at: made }])
    expect(order).toEqual(['a', 'paste', 'b'])
    expect(onLeft).toEqual([])
  })

  it('pastes a held paste back in the row being left when the Enter is refused', () => {
    stubClipboard()
    const { left, hold } = beginRecording()
    expect(pasteIn(left, 'ok')).toBe(true)
    const onLeft = pastesReaching(left)
    hold.release()
    expect(onLeft).toEqual([{ text: 'ok', html: '', files: ['list.txt'], at: left }])
    // The hold is over: a paste in the row is its own again.
    expect(pasteIn(left, 'more')).toBe(false)
  })

  it('pastes a paste held after a second Enter in the row that Enter makes', async () => {
    stubClipboard()
    const { into, left, hold } = beginRecording()
    typeIn(left, 'a')
    press('Enter')
    expect(pasteIn(left, 'b')).toBe(true)
    const made = editor('made')
    const onMade = pastesReaching(made)
    let next: ReturnType<typeof holdEnterTyping> | null = null
    made.addEventListener('keydown', () => {
      next = holdEnterTyping(made)
    })
    hold.landIn('made')
    made.focus()
    await tick()
    expect(into).toEqual([{ text: 'a', at: made }])
    expect(onMade).toEqual([])
    const third = editor('third')
    const onThird = pastesReaching(third)
    present(next as ReturnType<typeof holdEnterTyping> | null).landIn('third')
    third.focus()
    await tick()
    expect(onThird).toEqual([{ text: 'b', html: '', files: ['list.txt'], at: third }])
  })

  it('leaves a paste in another editor to that editor', () => {
    stubClipboard()
    const left = editor('left')
    const other = editor('other')
    left.focus()
    const hold = holdEnterTyping(left)
    other.focus()
    expect(pasteIn(other, 'q')).toBe(false)
    hold.release()
  })

  it('presses a Tab and a Shift+Tab held in the wait in the new row, never in the row being left (backlog #2273)', async () => {
    const { into, left, hold } = beginRecording()
    const onLeft = vi.fn()
    left.addEventListener('keydown', onLeft)
    expect(press('Tab')).toBe(true)
    expect(press('Tab', { shiftKey: true })).toBe(true)
    // Tab with another modifier is not a row's move: left alone.
    expect(press('Tab', { metaKey: true })).toBe(false)
    expect(onLeft).toHaveBeenCalledTimes(1)
    // Each Tab moves the row: its editor mounts again, and the next key waits for it.
    const keys: Array<{ key: string; at: Element }> = []
    const moving = (el: HTMLDivElement): HTMLDivElement => {
      el.addEventListener('keydown', (e) => {
        keys.push({ key: e.shiftKey ? 'Shift+Tab' : e.key, at: el })
        queueMicrotask(() => {
          el.remove()
          moving(editor('made')).focus()
        })
      })
      return el
    }
    const made = moving(editor('made'))
    hold.landIn('made')
    made.focus()
    await tick()
    await tick()
    await tick()
    expect(keys.map((k) => k.key)).toEqual(['Tab', 'Shift+Tab'])
    expect(keys[1]?.at).not.toBe(made)
    expect(into).toEqual([])
  })

  it('types what was held after a Tab once the new row mounts again under its new place, with the caret in it', async () => {
    stubClipboard()
    const { into, left, hold } = beginRecording()
    typeIn(left, 'a')
    press('Tab')
    typeIn(left, 'b')
    expect(pasteIn(left, '12.40')).toBe(true)
    const made = editor('made')
    const onMade = pastesReaching(made)
    // The row's Tab moves it: its editor goes, and one mounted under the new place takes the caret.
    let moved: HTMLDivElement | null = null
    made.addEventListener('keydown', () => {
      queueMicrotask(() => {
        made.remove()
        made.blur()
        moved = editor('made')
      })
    })
    hold.landIn('made')
    made.focus()
    await tick()
    // The letter before the Tab went into the new row; the rest waits for its move.
    expect(into).toEqual([{ text: 'a', at: made }])
    await tick()
    // A letter typed while the row moves is held with the rest.
    expect(press('c')).toBe(true)
    const again = present(moved as HTMLDivElement | null)
    const onMoved = pastesReaching(again)
    again.focus()
    await tick()
    expect(into).toEqual([
      { text: 'a', at: made },
      { text: 'bc', at: again },
    ])
    expect(onMade).toEqual([])
    expect(onMoved).toEqual([{ text: '12.40', html: '', files: ['list.txt'], at: again }])
  })

  it('types on in the new row after a Tab it refuses with its bell', async () => {
    const { into, left, hold } = beginRecording()
    press('Tab')
    typeIn(left, 'b')
    const row = document.createElement('div')
    row.className = 'outline-item-row'
    document.body.appendChild(row)
    const made = editor('made')
    row.appendChild(made)
    made.addEventListener('keydown', () => {
      row.setAttribute('data-bell', '')
    })
    hold.landIn('made')
    made.focus()
    await tick()
    expect(into).toEqual([{ text: 'b', at: made }])
  })

  it('presses a held Tab in the row being left when the Enter is refused', () => {
    const { left, hold } = beginRecording()
    const onLeft: string[] = []
    left.addEventListener('keydown', (e) => onLeft.push(e.shiftKey ? 'Shift+Tab' : e.key))
    press('Tab', { shiftKey: true })
    expect(onLeft).toEqual([])
    hold.release()
    expect(onLeft).toEqual(['Shift+Tab'])
  })

  it('holds a Tab pressed once focus fell to the page', async () => {
    const { left, hold } = begin()
    left.remove()
    left.blur()
    expect(press('Tab')).toBe(true)
    const made = editor('made')
    const onMade: string[] = []
    made.addEventListener('keydown', (e) => onMade.push(e.key))
    hold.landIn('made')
    made.focus()
    await tick()
    expect(onMade).toEqual(['Tab'])
  })

  it('holds a paste pressed once focus fell to the page, and says the hold is open until it ends (backlog #2274)', async () => {
    stubClipboard()
    expect(enterHoldOpen()).toBe(false)
    const { left, hold } = begin()
    expect(enterHoldOpen()).toBe(true)
    left.remove()
    left.blur()
    expect(document.activeElement).toBe(document.body)
    expect(pasteIn(document.body, '12.40\n8.15')).toBe(true)
    const made = editor('made')
    const onMade = pastesReaching(made)
    hold.landIn('made')
    made.focus()
    await tick()
    expect(onMade).toEqual([{ text: '12.40\n8.15', html: '', files: ['list.txt'], at: made }])
    expect(enterHoldOpen()).toBe(false)
    // The hold is over: a paste on the page is the page's again.
    made.blur()
    expect(pasteIn(document.body, 'more')).toBe(false)
  })
})
