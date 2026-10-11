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

import { typesCharacter } from './keys.js'

const FOCUS_TIMEOUT_MS = 1000

export async function typeHeldKeysInto(
  accepts: (editor: HTMLElement) => boolean,
  work: () => Promise<unknown>,
  first = '',
): Promise<void> {
  const held: string[] = first === '' ? [] : [first]
  const hold = (e: KeyboardEvent) => {
    if (!typesCharacter(e)) return
    e.preventDefault()
    e.stopPropagation()
    held.push(e.key)
  }
  window.addEventListener('keydown', hold, true)
  try {
    await work()
    const editor = await focusedEditor(accepts)
    window.removeEventListener('keydown', hold, true)
    if (editor && held.length > 0) document.execCommand('insertText', false, held.join(''))
  } finally {
    window.removeEventListener('keydown', hold, true)
  }
}

function focusedEditor(accepts: (editor: HTMLElement) => boolean): Promise<HTMLElement | null> {
  const deadline = performance.now() + FOCUS_TIMEOUT_MS
  return new Promise((resolve) => {
    const check = () => {
      const el = document.activeElement
      if (el instanceof HTMLElement && el.isContentEditable && accepts(el)) resolve(el)
      else if (performance.now() > deadline) resolve(null)
      else requestAnimationFrame(check)
    }
    check()
  })
}
