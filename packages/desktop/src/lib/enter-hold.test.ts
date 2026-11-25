// Enter's hold (`enter-hold.ts`): the text typed between Enter and the
// caret's arrival in the new row goes into the new row, typed on the row
// being left or on the page once focus has fallen there (the row being left
// mounted again, 2026-11-24).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { holdEnterTyping } from './enter-hold.js'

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

const tick = () => new Promise<void>((r) => queueMicrotask(r))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('holdEnterTyping', () => {
  it('types what was typed on the row being left into the new row', async () => {
    // jsdom has no execCommand: the insertion is what's checked.
    const insert = vi.fn()
    document.execCommand = insert
    const left = editor('left')
    left.focus()
    const hold = holdEnterTyping(left)
    expect(typeIn(left, 'a')).toBe(true)
    expect(typeIn(left, 'b')).toBe(true)
    const made = editor('made')
    hold.landIn('made')
    made.focus()
    await tick()
    expect(insert).toHaveBeenCalledWith('insertText', false, 'ab')
  })

  it('holds a letter typed once focus fell to the page, and the keeper behind it never sees it', async () => {
    const insert = vi.fn()
    document.execCommand = insert
    const left = editor('left')
    left.focus()
    const hold = holdEnterTyping(left)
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
    expect(insert).toHaveBeenCalledWith('insertText', false, 'ma d')
    // The hold is over: a letter on the page is the keeper's again.
    made.blur()
    expect(press('x')).toBe(false)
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
})
