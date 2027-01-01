import { serializeEditorDOM, setEditorContent } from '../../lib/editor-dom.js'
import { parseSoleFileLink } from '../../lib/render-links.js'
import { updateFileNodes } from '../../lib/file-nodes.js'

/**
 * Block texts written outside the editors (a rename's links): every open
 * editor of each block shows its new text, which is the baseline the typing
 * after it is measured from.
 */
export function mirrorBlockTexts(texts: ReadonlyArray<{ id: string; content: string }>, rebase: (id: string, content: string) => void): void {
  // A file node's chip is drawn from the registry: it learns the new file
  // first, or the redrawn editors would write the old name back.
  updateFileNodes(texts.map((t) => ({ id: t.id, file: parseSoleFileLink(t.content) })))
  for (const t of texts) {
    rebase(t.id, t.content)
    setBlockDomContent(t.id, t.content)
  }
}

export function cssEscape(s: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(s)
  return s.replace(/"/g, '\\"')
}

/** The text each `input` event below carries, one the store has already: the editor saves none of it. */
const storedInputs = new WeakMap<Event, string>()

/** The stored text `event` shows, or undefined for typing and every other input. */
export function storedTextOf(event: Event): string | undefined {
  return storedInputs.get(event)
}

/** What each open editor waits to save, sent now (`onReplay`). */
const waitingSaves = new Set<() => void>()

/**
 * Registers an editor's `send` of its pending save, asked for as a replay
 * begins, as a key that acts on the row asks (`closeTypingRun`): the older
 * text then lands before the replay's write and never on top of it.
 */
export function onReplay(send: () => void): () => void {
  waitingSaves.add(send)
  return () => {
    waitingSaves.delete(send)
  }
}

export function sendPendingSaves(): void {
  for (const send of waitingSaves) send()
}

/**
 * The editors typed into since the last hold began. Text typed while a replay
 * runs may have been saved over the replay's write, so such an editor saves
 * the text put back into it.
 */
let typedInto = new WeakSet<EventTarget>()

function noteTyping(event: Event): void {
  if (!storedInputs.has(event) && event.target !== null) typedInto.add(event.target)
}

/** Tells `el`'s listeners its text is now `text`, which the store has unless `el` was `typed` into meanwhile. */
function showInput(el: HTMLElement, text: string, typed: boolean): void {
  const event = new Event('input', { bubbles: true })
  if (!typed) storedInputs.set(event, text)
  el.dispatchEvent(event)
}

/** While a replay runs, its editor writes wait here for `land`. */
let heldDomWrites: Array<() => void> | null = null

/** Start holding the editor writes `setBlockDomContent` and `setNoteDomContent` make; `releaseDomWrites` stops. */
export function holdDomWrites(writes: Array<() => void>): void {
  heldDomWrites = writes
  typedInto = new WeakSet()
  document.addEventListener('input', noteTyping, true)
}

export function releaseDomWrites(): void {
  heldDomWrites = null
}

/** The held writes landed: typing is no longer watched. */
export function forgetTyping(): void {
  document.removeEventListener('input', noteTyping, true)
  typedInto = new WeakSet()
}

export function setBlockDomContent(blockId: string, content: string): void {
  if (heldDomWrites !== null) {
    heldDomWrites.push(() => {
      setBlockDomContent(blockId, content)
    })
    return
  }
  // An editor: a clone at rest is a pill widget, which draws its text from
  // the block, and whose DOM is React's (docs/plans/clones-pills-links.md).
  const el = document.querySelector<HTMLDivElement>(`[data-block-id="${cssEscape(blockId)}"]:not([data-pill-widget])`)
  if (!el) return
  // Rebuild the DOM via setEditorContent so `[[id:UUID][label]]` segments
  // become atomic pill spans again. A plain `textContent = content` dump
  // worked for trivial text-only blocks but exposed the raw link syntax
  // inside any block whose content held a mention — most visible during
  // undo in pill edit mode, where the freshly-undone content lost its
  // pill structure.
  const typed = typedInto.has(el)
  setEditorContent(el, content)
  // What follows the text hears it, and the editor drops a save of older
  // text and sends none of this one. Don't focus here: the store focuses the
  // primary block once at the end of the batch.
  showInput(el, content, typed)
}

/**
 * An at-key replay refused: each editor still showing the text the replay put
 * there takes back the stored one. Typing since is left, with its own save.
 */
export function revertBlockDomContent(blockId: string, shown: string, stored: string): void {
  const el = document.querySelector<HTMLDivElement>(`[data-block-id="${cssEscape(blockId)}"]:not([data-pill-widget])`)
  if (el && serializeEditorDOM(el) === shown) setBlockDomContent(blockId, stored)
}

export function revertNoteDomContent(blockId: string, shown: string, stored: string): void {
  const editors = document.querySelectorAll<HTMLTextAreaElement>(`textarea[data-note-for="${cssEscape(blockId)}"]`)
  if ([...editors].some((el) => el.value === shown)) setNoteDomContent(blockId, stored)
}

/**
 * The note twin of `setBlockDomContent`: every open note editor of the block.
 * Each is a textarea, whose shown text is its `value`: once typed into, it
 * no longer follows `textContent`, and the input event below would save the
 * old note straight back. The event carries the note as stored, so the editor
 * drops a save of older text and sends none of this one.
 */
export function setNoteDomContent(blockId: string, note: string): void {
  if (heldDomWrites !== null) {
    heldDomWrites.push(() => {
      setNoteDomContent(blockId, note)
    })
    return
  }
  document.querySelectorAll<HTMLTextAreaElement>(`textarea[data-note-for="${cssEscape(blockId)}"]`).forEach((el) => {
    const typed = typedInto.has(el)
    el.value = note
    showInput(el, note, typed)
  })
}
