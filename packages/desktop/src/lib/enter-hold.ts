// Enter makes a row, and the caret reaches it only once the writes and the
// list's refetch are done, a few frames after the key. Text typed in that
// wait used to land in the row the Enter left: at the end of the head, or
// between head and tail once a split holds its tail
// (docs/plans/u3a-one-commit-edits.md §3), where the cut would drop it.
//
// The hold keeps every edit out of the row from the key on, collects the
// typed text, and types it into the new row once the caret is there. A
// paste in that wait is held too, its clipboard's contents kept, and pasted
// in the new row through the row's own paste, in its place among the
// letters: it went through the editor's `paste` handler, which comes before
// any `beforeinput`, so the hold never saw it, and its first line joined the
// row being left (backlog #2247). Other edits (a deletion) in that wait are
// dropped: they would act on the row being left.
//
// Focus can fall to the page in that wait: the row being left mounted again
// (a long page's window, 2026-11-24) takes its editor away. A character
// typed then is held too, so the focus keeper (`useFocusKeeper`) never sees
// it and starts no second row at the page's end with it. A paste then is
// held as well: the canvas's paste on the window, which pastes at the page's
// end when nothing has focus, asks `enterHoldOpen` first and leaves it to
// the hold (backlog #2274). If the Enter is
// refused or its write fails, that text goes back into the row being left
// with the rest, at the caret the key left there: its editor mounted again
// when the first one is gone.
//
// The focus keeper can also bring focus back itself: 60 ms after it fell, it
// puts the caret in the row being left's editor mounted again
// (`useFocusKeeper`). Typing there is held as it is in the first editor, so
// letters typed from then on still reach the new row.
//
// A second Enter in that wait is held in its place among the letters, and
// pressed in the new row after them; what follows it goes to the row that
// Enter makes. Taken by the row being left, it made a third row and took the
// caret there, and the text held for the first was lost (backlog #1991).
// A paste held after it goes there too.
//
// A Tab or Shift+Tab in that wait is held the same way, in its place among
// the rest, and pressed in the new row through the row's own key path, so it
// moves the new row. The Enter at the key leaves the row being left free for
// its next key at once, so the Tab moved that row instead (backlog #2273).
// The row's editor mounts again under its new place, so what was held after
// the Tab waits for the caret there, in a hold of its own. If the Enter makes
// no row, the Tab goes back as a key in the row being left, as text does.

import { getCursorOffsetWithin, setCursorAt } from './editor-dom.js'
import { typesCharacter } from './keys.js'
import { isRinging } from './row-bell.js'

export interface EnterHold {
  /** The new row's block. The text goes there once its editor has the caret. */
  landIn(blockId: string): void
  /** No new row after all (refused, or a write failed): the text goes back into this row. */
  release(): void
}

/** An Enter held among the typed letters, which never hold a line break. */
const ENTER = '\n'

/** A Tab (`in`) or a Shift+Tab (`out`) held in the wait. */
interface HeldTab {
  readonly tab: 'in' | 'out'
}

/** What the wait held, in the order it came: typed text (with its Enters), a paste's clipboard, or a Tab. */
type Held = string | DataTransfer | HeldTab

function isTab(step: Held): step is HeldTab {
  return typeof step === 'object' && 'tab' in step
}

/** The hold open now, and how it takes what the one before it held. */
let taking: ((held: readonly Held[]) => void) | null = null

/** Adds `steps` to `held`, a letter joining the text before it. */
function push(held: Held[], ...steps: readonly Held[]): void {
  for (const step of steps) {
    const last = held.at(-1)
    if (typeof step === 'string' && typeof last === 'string') held[held.length - 1] = last + step
    else held.push(step)
  }
}

/**
 * The clipboard of a paste, kept past its event: the event's own empties
 * once its handlers have run.
 */
function keepClipboard(from: DataTransfer): DataTransfer {
  const kept = new DataTransfer()
  for (const type of from.types) if (type !== 'Files') kept.setData(type, from.getData(type))
  for (const file of Array.from(from.files)) kept.items.add(file)
  return kept
}

/**
 * What was held, put in where the caret is, in `into`: the text typed, the
 * Enters and Tabs pressed, and each paste pasted through the row's own paste.
 */
function replay(held: readonly Held[], into: HTMLElement): void {
  for (const [i, step] of held.entries()) {
    if (replayStep(step, held.slice(i + 1), into)) return
  }
}

/** Puts one held step in `into`: whether it took what follows it (`rest`), for a row it made or moved. */
function replayStep(step: Held, rest: readonly Held[], into: HTMLElement): boolean {
  if (isTab(step)) return pressTab(step, into, rest)
  if (typeof step !== 'string') {
    into.dispatchEvent(new ClipboardEvent('paste', { clipboardData: step, bubbles: true, cancelable: true }))
    return false
  }
  if (!typeAndPressEnter(step, into)) return false
  const after = step.slice(step.indexOf(ENTER) + 1)
  const left = [...(after === '' ? [] : [after]), ...rest]
  if (left.length === 0) return true
  // The Enter opened a hold of its own, unless it made no row (refused).
  if (taking !== null) taking(left)
  else replay(left, into)
  return true
}

/**
 * Presses a held Tab in `into`, through the row's own key path: the row moves,
 * and its editor mounts again under its new place a few microtasks on. What
 * was held after the Tab (`rest`) waits for the caret there, in a hold of its
 * own, as what follows a held Enter waits for that Enter's row: typed in the
 * editor that is going, it would be lost. Whether it took `rest`; a Tab the
 * row refuses (its bell) moves nothing, and the rest goes on in `into`.
 */
function pressTab(step: HeldTab, into: HTMLElement, rest: readonly Held[]): boolean {
  const rang = isRinging(into)
  into.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', shiftKey: step.tab === 'out', bubbles: true, cancelable: true }))
  const blockId = into.dataset.blockId
  if (rest.length === 0 || blockId === undefined || (!rang && isRinging(into))) return false
  const next = holdEnterTyping(into)
  taking?.(rest)
  next.landIn(blockId)
  return true
}

/** Types `text` up to its first held Enter, and presses that Enter: whether there was one. */
function typeAndPressEnter(text: string, into: HTMLElement): boolean {
  const at = text.indexOf(ENTER)
  const line = at === -1 ? text : text.slice(0, at)
  // `insertText` goes through the editor's own input path, so the text
  // autosaves and undoes like any typing. A character at a time, as typed:
  // `=` makes a formula only as an input of its own (backlog #1753).
  for (const char of line) document.execCommand('insertText', false, char)
  if (at === -1) return false
  into.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))
  return true
}

/**
 * Whether an Enter's hold is open now. A paste with focus on the page is then
 * the hold's, and the canvas's own paste at the page's end leaves it alone
 * (backlog #2274): its listener on the window runs before the hold's.
 */
export function enterHoldOpen(): boolean {
  return taking !== null
}

/**
 * Takes a paste in the row being left (`el`), or on the page once focus has
 * fallen there, into `held`, ahead of the editor's own paste handler, which
 * would act on that row.
 */
function pasteHolder(el: HTMLElement, held: Held[]): (e: ClipboardEvent) => void {
  return (e) => {
    if (!(focusOnPage() || inRowBeingLeft(el, e.target)) || e.clipboardData === null) return
    e.preventDefault()
    e.stopPropagation()
    push(held, keepClipboard(e.clipboardData))
  }
}

/**
 * Takes a key into `held`, ahead of the keeper's own listener on the window,
 * which skips a key already taken: a character typed with focus on the page
 * (Space too: there it would scroll). An Enter and a Tab are held in the row
 * being left as well, ahead of the row's own handler, which would act on
 * that row: the Enter at the key left it free for its next key (backlog #2273).
 */
function keyHolder(el: HTMLElement, held: Held[]): (e: KeyboardEvent) => void {
  return (e) => {
    const enter = isPlainEnter(e)
    if ((enter || isRowTab(e)) && (focusOnPage() || inRowBeingLeft(el, e.target))) {
      e.preventDefault()
      e.stopPropagation()
      push(held, enter ? ENTER : { tab: e.shiftKey ? 'out' : 'in' })
      return
    }
    if (!focusOnPage() || !typesCharacter(e)) return
    e.preventDefault()
    e.stopPropagation()
    push(held, e.key)
  }
}

/** Enter alone, which makes a row; with a modifier it does something else. */
function isPlainEnter(e: KeyboardEvent): boolean {
  return e.key === 'Enter' && !e.isComposing && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
}

/** Tab or Shift+Tab, which move a row; with another modifier it does something else. */
function isRowTab(e: KeyboardEvent): boolean {
  return e.key === 'Tab' && !e.isComposing && !e.metaKey && !e.ctrlKey && !e.altKey
}

/** Past this, the hold gives up and puts the text back, so a row can't stay locked. */
const HOLD_LIMIT_MS = 2000

function focusOnPage(): boolean {
  const a = document.activeElement
  return a === null || a === document.body || a === document.documentElement
}

/** Whether `node` is the row being left's editor mounted again in place of `el`. */
function mountedAgain(el: HTMLElement, node: Element): node is HTMLElement {
  return (
    !el.isConnected &&
    node instanceof HTMLElement &&
    node.isContentEditable &&
    el.dataset.blockId !== undefined &&
    node.dataset.blockId === el.dataset.blockId &&
    (node.dataset.titleRow !== undefined) === (el.dataset.titleRow !== undefined)
  )
}

/** Whether `target` is in `el`, or in the editor mounted again in its place. */
function inRowBeingLeft(el: HTMLElement, target: EventTarget | null): boolean {
  if (!(target instanceof Node)) return false
  if (el.contains(target)) return true
  for (let n: Element | null = target instanceof Element ? target : target.parentElement; n !== null; n = n.parentElement) {
    if (mountedAgain(el, n)) return true
  }
  return false
}

/** The row being left's editor now: `el`, or the one mounted in its place. */
function editorNow(el: HTMLElement): HTMLElement | null {
  if (el.isConnected) return el
  for (const node of document.querySelectorAll<HTMLElement>('[data-block-id]')) {
    if (mountedAgain(el, node)) return node
  }
  return null
}

export function holdEnterTyping(el: HTMLElement): EnterHold {
  // Where the key left the caret, for text going back once focus has left the row.
  const at = getCursorOffsetWithin(el)
  const typed: Held[] = []
  let target: string | null = null
  let done = false
  const take = (held: readonly Held[]) => {
    push(typed, ...held)
  }
  taking = take

  // On the document, ahead of the editor's own listeners: the input may come
  // from the editor mounted in `el`'s place, where the keeper put the caret.
  const hold = (e: InputEvent) => {
    if (!inRowBeingLeft(el, e.target)) return
    e.preventDefault()
    if (e.inputType === 'insertText' && e.data) push(typed, e.data)
  }
  const holdPaste = pasteHolder(el, typed)

  const holdKey = keyHolder(el, typed)

  /**
   * Text going back into the row being left. When focus fell to the page, or
   * the keeper put it in the editor mounted again (at its end), the caret goes
   * back to where the key left it first.
   */
  const backInto = (): HTMLElement | null => {
    if (typed.length === 0) return el
    const active = document.activeElement
    const restored = active !== null && mountedAgain(el, active)
    if (!restored && !focusOnPage()) return el
    const editor = restored ? active : editorNow(el)
    if (editor === null) return el
    if (!restored) editor.focus()
    const length = editor.textContent.length
    setCursorAt(editor, Math.min(at ?? length, length))
    return editor
  }

  const finish = (into: HTMLElement | null) => {
    if (done) return
    done = true
    document.removeEventListener('beforeinput', hold, true)
    document.removeEventListener('paste', holdPaste, true)
    window.removeEventListener('keydown', holdKey, true)
    document.removeEventListener('focusin', onFocusIn)
    window.clearTimeout(timer)
    if (taking === take) taking = null
    if (typed.length > 0 && into !== null && document.activeElement === into) replay(typed, into)
  }

  // Never `el` itself: after a held Tab, the target is the row being left,
  // and the caret lands in its editor mounted again under its new place.
  const isTarget = (node: EventTarget | Element | null): node is HTMLElement =>
    node instanceof HTMLElement && node !== el && target !== null && node.isContentEditable && node.dataset.blockId === target

  // The focus call puts the caret after focusing, so the text waits for it.
  const onFocusIn = (e: FocusEvent) => {
    const t = e.target
    if (isTarget(t))
      queueMicrotask(() => {
        finish(t)
      })
  }

  document.addEventListener('beforeinput', hold, true)
  document.addEventListener('paste', holdPaste, true)
  window.addEventListener('keydown', holdKey, true)
  document.addEventListener('focusin', onFocusIn)
  const timer = window.setTimeout(() => {
    finish(backInto())
  }, HOLD_LIMIT_MS)

  return {
    landIn(blockId) {
      target = blockId
      const active = document.activeElement
      if (isTarget(active))
        queueMicrotask(() => {
          finish(active)
        })
    },
    release() {
      if (!done) finish(backInto())
    },
  }
}
