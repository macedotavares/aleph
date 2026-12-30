// Typing into an editor that does not exist yet.
//
// Some keystrokes start a row: a character beside a pill reifies a wrapper, a
// character on an empty field's + row adds a value.
// The editor that should receive the text mounts only once the new block is
// written, and a key typed in between reached whatever still had focus — the
// old pill, which acted on it a second time, or the body, which dropped it.
//
// So printable keys are held at the window, ahead of every other handler,
// until an editor that `accepts` has focus, and are then typed into it as one
// insertion. Keys still pending when no such editor arrives in time are
// dropped: typing them anywhere else would edit a block the user did not
// choose.
//
// Text that arrives with no key of its own (an input with no keydown: an
// accented letter as Playwright types it, dictation, the emoji panel) is
// held with them, in the order it came: let through, it landed before the
// keys held ahead of it, and "@Luísa" went in as "í@Lusa", its @ no longer
// starting a word (TASKS.md, Tests & tooling, 2026-10-18).
//
// A form field focus moves to while the hold lasts (the search box, a
// picker's search) takes what is typed into it: the hold outlives the new
// editor's focus by as long as the work behind it takes, and "bacalhau"
// filled into Cmd+F right after a + row press was held and dropped.
//
// For the same reason, once the editor the keys were held for has had focus,
// focus moving on to anything else that takes keys ends the hold: the user
// acted on that editor (a Backspace took its empty row and left the caret on
// the + row), and what they type next is for what has the caret now. Held
// on, "@" typed on the + row waited for an editor that had come and gone, and
// was dropped (e2e/readier-input.spec.ts, about one run in two, 2026-10-19).

import { typesCharacter } from './keys.js'

const FOCUS_TIMEOUT_MS = 1000

export async function typeHeldKeysInto(
  accepts: (editor: HTMLElement) => boolean,
  work: () => Promise<unknown>,
  first = '',
  /** `fields`: a form field takes the held text too, as a search box does. */
  { fields = false }: { fields?: boolean } = {},
): Promise<void> {
  const held: string[] = first === '' ? [] : [first]
  const origin = document.activeElement
  const inField = () => {
    const el = document.activeElement
    return el !== origin && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
  }
  const hold = (e: KeyboardEvent) => {
    if (!typesCharacter(e) || inField()) return
    e.preventDefault()
    e.stopPropagation()
    held.push(e.key)
  }
  const holdText = (e: InputEvent) => {
    if (e.inputType !== 'insertText' || !e.data || !e.cancelable || inField()) return
    e.preventDefault()
    e.stopPropagation()
    held.push(e.data)
  }
  // Whether an editor that `accepts` has had focus since the hold began.
  let arrived = false
  const moved = (e: FocusEvent) => {
    const el = e.target
    if (el instanceof HTMLElement && el.isContentEditable && accepts(el)) arrived = true
    else if (arrived && el instanceof HTMLElement && el !== document.body) {
      held.length = 0
      release()
    }
  }
  const release = () => {
    window.removeEventListener('keydown', hold, true)
    window.removeEventListener('beforeinput', holdText, true)
    window.removeEventListener('focusin', moved, true)
  }
  window.addEventListener('keydown', hold, true)
  window.addEventListener('beforeinput', holdText, true)
  window.addEventListener('focusin', moved, true)
  try {
    await work()
    const editor = await focusedEditor(accepts, fields)
    release()
    if (editor && held.length > 0) document.execCommand('insertText', false, held.join(''))
  } finally {
    release()
  }
}

function focusedEditor(accepts: (editor: HTMLElement) => boolean, fields: boolean): Promise<HTMLElement | null> {
  const deadline = performance.now() + FOCUS_TIMEOUT_MS
  return new Promise((resolve) => {
    const check = () => {
      const el = document.activeElement
      const field = fields && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
      if (el instanceof HTMLElement && (el.isContentEditable || field) && accepts(el)) resolve(el)
      else if (performance.now() > deadline) resolve(null)
      else requestAnimationFrame(check)
    }
    check()
  })
}
