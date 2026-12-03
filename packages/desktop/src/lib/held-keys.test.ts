// The hold that types keys into an editor still being made (`held-keys.ts`):
// held until an editor that accepts them has focus, and let go once that
// editor has had focus and the caret moves on to something else.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { typeHeldKeysInto } from './held-keys.js'

/** A contenteditable row editor, as jsdom has no `isContentEditable` of its own. */
function editor(): HTMLDivElement {
  const el = document.createElement('div')
  el.contentEditable = 'true'
  Object.defineProperty(el, 'isContentEditable', { value: true })
  el.tabIndex = -1
  el.dataset.blockId = 'b1'
  document.body.appendChild(el)
  return el
}

/** A + row: focusable, and takes keys of its own. */
function addRow(): HTMLDivElement {
  const el = document.createElement('div')
  el.tabIndex = -1
  document.body.appendChild(el)
  return el
}

/** A keydown at the focused element, and whether a handler ahead of it took it. */
function press(key: string): boolean {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  ;(document.activeElement ?? document.body).dispatchEvent(e)
  return e.defaultPrevented
}

const accepts = (el: HTMLElement) => el.dataset.blockId !== undefined

// A clock the cases move, running on beside them, with the frames and `performance` the hold's deadline reads: the
// second case waited out the real deadline of a second (RB5, docs/test-audit.md).
beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'],
  })
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

/** How long the hold waits for an editor to take focus (`FOCUS_TIMEOUT_MS` in held-keys.ts). */
const FOCUS_TIMEOUT = 1000

describe('typeHeldKeysInto', () => {
  it('holds a key typed before the editor has focus, and types it there', async () => {
    // jsdom has no execCommand: the insertion is what's checked.
    const insert = vi.fn()
    document.execCommand = insert
    let made!: () => void
    const done = typeHeldKeysInto(accepts, () => new Promise<void>((r) => { made = r }))
    expect(press('a')).toBe(true)
    made()
    editor().focus()
    await done
    expect(insert).toHaveBeenCalledWith('insertText', false, 'a')
  })

  it("lets go once the editor has had focus and the caret moved on to the + row", async () => {
    const row = editor()
    const plus = addRow()
    let made!: () => void
    const done = typeHeldKeysInto(accepts, () => new Promise<void>((r) => { made = r }))
    row.focus()
    // A Backspace takes the empty row; the caret lands on the + row.
    plus.focus()
    row.remove()
    // The key is the + row's, not held for the editor that went.
    expect(press('@')).toBe(false)
    let ended = false
    void done.then(() => { ended = true })
    made()
    // No editor takes focus again: the hold ends at its deadline, and not before.
    await vi.advanceTimersByTimeAsync(FOCUS_TIMEOUT - 50)
    expect(ended).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    expect(ended).toBe(true)
    await done
  })
})
