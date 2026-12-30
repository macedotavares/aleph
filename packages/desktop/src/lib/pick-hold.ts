// An Enter pressed before its list has answered for what was typed (backlog
// #2176). The list narrows a beat after the last key, so an Enter straight
// after typing would take a row of the older list, or make something new that
// already exists. The Enter waits here for the answer.
//
// While it waits, the pause before the search ends at once, and what is typed
// next is held, then typed where the focus is once the pick has landed, so it
// can't change the query the Enter was pressed for. An Escape on the heels of
// the Enter waits with it and is pressed again after the pick: "#tag", Enter,
// Escape typed in one go tags the row and leaves it. Once the wait can be
// noticed, Escape gives up on it. That, a press of the pointer, or no answer in
// time drops the Enter and what was held.

import { typeHeldKeysInto } from './held-keys.js'
import { hurryPauses } from './typing-pause.js'

export interface PickHold {
  /** The list has answered: `act` picks from it. */
  run(act: () => unknown): void
  cancel(): void
}

/** A list that never answers stops holding the keys after this. */
const PICK_HOLD_MS = 5000

/** An Escape sooner than this after the Enter is the next key typed; later, it gives up on the wait. */
export const ESCAPE_FOLLOWS_MS = 400

/** Keys that would act on the list or the field being waited on. */
const WAITED = new Set(['Enter', 'Tab', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

/** How the hold's work ends when the Enter is dropped, which drops the held text with it. */
const DROPPED = new Error('the Enter was dropped')

export function startPickHold(onCancel: () => void = () => {}): PickHold {
  let settle: (act: (() => unknown) | null) => void = () => {}
  const waited = new Promise<(() => unknown) | null>((resolve) => {
    settle = resolve
  })
  let over = false
  const began = performance.now()
  let escapes = false
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (performance.now() - began >= ESCAPE_FOLLOWS_MS) {
        cancel()
        return
      }
      e.preventDefault()
      e.stopPropagation()
      escapes = true
      return
    }
    if (e.metaKey || e.ctrlKey || !WAITED.has(e.key)) return
    e.preventDefault()
    e.stopPropagation()
  }
  const paste = (e: Event) => {
    e.preventDefault()
    e.stopPropagation()
  }
  const end = () => {
    over = true
    clearTimeout(timer)
    window.removeEventListener('keydown', keys, true)
    window.removeEventListener('paste', paste, true)
    window.removeEventListener('pointerdown', cancel, true)
  }
  const cancel = () => {
    if (over) return
    end()
    settle(null)
    onCancel()
  }
  const timer = setTimeout(cancel, PICK_HOLD_MS)
  window.addEventListener('keydown', keys, true)
  window.addEventListener('paste', paste, true)
  window.addEventListener('pointerdown', cancel, true)
  typeHeldKeysInto(
    () => true,
    async () => {
      const act = await waited
      if (act === null) throw DROPPED
      await act()
      // The pick draws before the held text looks for where to go.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      if (escapes)
        (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }),
        )
    },
    '',
    { fields: true },
  ).catch((reason: unknown) => {
    if (reason !== DROPPED) throw reason
  })
  hurryPauses()
  return {
    run(act) {
      if (over) return
      end()
      settle(act)
    },
    cancel,
  }
}
