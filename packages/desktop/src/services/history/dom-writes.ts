import { setEditorContent } from '../../lib/editor-dom.js'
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

/** While a replay runs, its editor writes wait here for `land`. */
let heldDomWrites: Array<() => void> | null = null

/** Start holding the editor writes `setBlockDomContent` and `setNoteDomContent` make; `releaseDomWrites` stops. */
export function holdDomWrites(writes: Array<() => void>): void {
  heldDomWrites = writes
}

export function releaseDomWrites(): void {
  heldDomWrites = null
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
  setEditorContent(el, content)
  // Reset autosave timer with the new content. Don't focus here — the store
  // focuses the primary block once at the end of the batch.
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * The note twin of `setBlockDomContent`: every open note editor of the block.
 * Each is a textarea, whose shown text is its `value`: once typed into, it
 * no longer follows `textContent`, and the input event below would save the
 * old note straight back.
 */
export function setNoteDomContent(blockId: string, note: string): void {
  if (heldDomWrites !== null) {
    heldDomWrites.push(() => {
      setNoteDomContent(blockId, note)
    })
    return
  }
  document.querySelectorAll<HTMLTextAreaElement>(`textarea[data-note-for="${cssEscape(blockId)}"]`).forEach((el) => {
    el.value = note
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
