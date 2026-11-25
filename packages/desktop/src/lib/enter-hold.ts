// Enter makes a row, and the caret reaches it only once the writes and the
// list's refetch are done, a few frames after the key. Text typed in that
// wait used to land in the row the Enter left: at the end of the head, or
// between head and tail once a split holds its tail
// (docs/plans/u3a-one-commit-edits.md §3), where the cut would drop it.
//
// The hold keeps every edit out of the row from the key on, collects the
// typed text, and types it into the new row once the caret is there. Edits
// other than typing (a deletion, a paste) in that wait are dropped: they
// would act on the row being left.
//
// Focus can fall to the page in that wait: the row being left mounted again
// (a long page's window, 2026-11-24) takes its editor away. A character
// typed then is held too, so the focus keeper (`useFocusKeeper`) never sees
// it and starts no second row at the page's end with it. If the Enter is
// refused or its write fails, that text goes back into the row being left
// with the rest, at the caret the key left there: its editor mounted again
// when the first one is gone.

import { getCursorOffsetWithin, setCursorAt } from './editor-dom.js'
import { typesCharacter } from './keys.js'

export interface EnterHold {
  /** The new row's block. The text goes there once its editor has the caret. */
  landIn(blockId: string): void
  /** No new row after all (refused, or a write failed): the text goes back into this row. */
  release(): void
}

/** Past this, the hold gives up and puts the text back, so a row can't stay locked. */
const HOLD_LIMIT_MS = 2000

function focusOnPage(): boolean {
  const a = document.activeElement
  return a === null || a === document.body || a === document.documentElement
}

/** The row being left's editor now: `el`, or the one mounted in its place. */
function editorNow(el: HTMLElement): HTMLElement | null {
  if (el.isConnected) return el
  const id = el.dataset.blockId
  if (id === undefined) return null
  const title = el.dataset.titleRow !== undefined
  for (const node of document.querySelectorAll<HTMLElement>('[data-block-id]')) {
    if (node.dataset.blockId === id && node.isContentEditable && (node.dataset.titleRow !== undefined) === title) return node
  }
  return null
}

export function holdEnterTyping(el: HTMLElement): EnterHold {
  // Where the key left the caret, for text going back once focus has left the row.
  const at = getCursorOffsetWithin(el)
  let typed = ''
  let target: string | null = null
  let done = false

  const hold = (e: InputEvent) => {
    e.preventDefault()
    if (e.inputType === 'insertText' && e.data) typed += e.data
  }

  // Ahead of the keeper's own listener on the window, which skips a key
  // already taken. Space too: on the page it would scroll.
  const holdOnPage = (e: KeyboardEvent) => {
    if (!focusOnPage() || !typesCharacter(e)) return
    e.preventDefault()
    e.stopPropagation()
    typed += e.key
  }

  /** Text going back into the row being left: focus fell to the page, so the caret goes back to it first. */
  const backInto = (): HTMLElement | null => {
    if (typed === '' || !focusOnPage()) return el
    const editor = editorNow(el)
    if (editor === null) return el
    editor.focus()
    const length = editor.textContent?.length ?? 0
    setCursorAt(editor, Math.min(at ?? length, length))
    return editor
  }

  const finish = (into: HTMLElement | null) => {
    if (done) return
    done = true
    el.removeEventListener('beforeinput', hold)
    window.removeEventListener('keydown', holdOnPage, true)
    document.removeEventListener('focusin', onFocusIn)
    window.clearTimeout(timer)
    // `insertText` goes through the editor's own input path, so the text
    // autosaves and undoes like any typing.
    if (typed !== '' && into !== null && document.activeElement === into) {
      document.execCommand('insertText', false, typed)
    }
  }

  const isTarget = (node: EventTarget | Element | null): node is HTMLElement =>
    node instanceof HTMLElement && target !== null && node.isContentEditable && node.dataset.blockId === target

  // The focus call puts the caret after focusing, so the text waits for it.
  const onFocusIn = (e: FocusEvent) => {
    const t = e.target
    if (isTarget(t)) queueMicrotask(() => finish(t))
  }

  el.addEventListener('beforeinput', hold)
  window.addEventListener('keydown', holdOnPage, true)
  document.addEventListener('focusin', onFocusIn)
  const timer = window.setTimeout(() => finish(backInto()), HOLD_LIMIT_MS)

  return {
    landIn(blockId) {
      target = blockId
      const active = document.activeElement
      if (isTarget(active)) queueMicrotask(() => finish(active))
    },
    release() {
      if (!done) finish(backInto())
    },
  }
}
