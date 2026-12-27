import { useCallback, type MutableRefObject } from 'react'
import { formatOrgLink } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { recordAddressAsClone, settleTextEdit, updateTextEdit } from '../services/history/index.js'
import {
  getCursorOffset,
  getSelectionRange,
  insertPillAtCursor,
  serializeEditorDOM,
  serializeSelection,
  setCursorAt,
  setEditorContent,
} from '../lib/editor-dom.js'
import { contentToPlainText } from '../lib/render-links.js'

/** What the row's editor lends a paste of an address. */
interface UsePasteAddressProps {
  blockId: string
  closeTypingRun: () => void
  saveContent: (content: string) => Promise<boolean>
  saveTimer: MutableRefObject<ReturnType<typeof setTimeout> | null>
  handlersRef: {
    readonly current: {
      onRowsPaste?: ((params: { payload: string | null; text: string; asClones: boolean; at: 'before' | 'after' | 'replace' }) => unknown) | undefined
    }
  }
  singleRowRef: { readonly current: boolean }
}

export function usePasteAddress({ blockId, closeTypingRun, saveContent, saveTimer, handlersRef, singleRowRef }: UsePasteAddressProps) {
  // An `aleph://` address pasted alone names a node (TASKS.md, Outliner,
  // your answers of 2026-10-16 and 18). It lands first as the address, as
  // a plain paste leaves it, a step of its own; then it becomes the link
  // to the node, the node's name its label (over selected text, the text),
  // or, pasted as clones, a clone of the node where Paste as Clones puts
  // rows: the row itself when it's empty, a row before or after it
  // otherwise. Cmd+Z right after takes the second step back and leaves the
  // address. A node the address no longer names (gone, or in the Trash)
  // leaves it an address, and so does a selection a link can't hold.
  return useCallback(
    async (el: HTMLElement, address: string, nodeId: string, asClones: boolean) => {
      closeTypingRun()
      const before = serializeEditorDOM(el)
      const visible = el.textContent.replace(/[\u200b\ufeff]/gu, '')
      const at = visible.trim() === '' ? 'replace' : getCursorOffset(el) === 0 ? 'before' : 'after'
      const range = getSelectionRange(el)
      const selected = range !== null && range.start !== range.end ? range : null
      const label = selected === null ? null : selected.label.trim() !== '' && selectionTakesLink(el) ? selected.label : undefined
      const start = selected?.start ?? getCursorOffset(el)
      document.execCommand('insertText', false, address)
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
      const typed = serializeEditorDOM(el)
      updateTextEdit(blockId, typed, null)
      settleTextEdit(blockId, typed)
      void saveContent(typed)
      if (label === undefined) return
      const name = await nodeName(nodeId)
      // Typing that landed meanwhile keeps the address as it is.
      if (name === null || serializeEditorDOM(el) !== typed) return
      const rowsPaste = handlersRef.current.onRowsPaste
      if (asClones && rowsPaste && !singleRowRef.current) {
        // One step, the clone and the row's text as it was
        // (`recordAddressAsClone`). A clone refused leaves the address.
        await recordAddressAsClone({ blockId, typed, before }, at, async () => {
          const placed = await rowsPaste({ payload: null, text: formatOrgLink(nodeId, name, 'ref'), asClones: true, at })
          if (placed === true) setEditorContent(el, before)
          return placed === true
        })
        return
      }
      setCursorAt(el, start + address.length)
      insertPillAtCursor(el, nodeId, label ?? name, start)
      const linked = serializeEditorDOM(el)
      updateTextEdit(blockId, linked, null)
      settleTextEdit(blockId, linked)
      void saveContent(linked)
    },
    [blockId, closeTypingRun, saveContent, saveTimer, handlersRef, singleRowRef],
  )
}

/** The name a link to `id` takes, as a mention's: its text as plain text; null when no live node has it. */
async function nodeName(id: string): Promise<string | null> {
  try {
    if (await localDataService.isBlockTrashed(id)) return null
    const name = contentToPlainText((await localDataService.getBlock(id)).content).trim()
    return name === '' ? null : name
  } catch {
    // why: a node that is gone or unreadable has no name to show.
    return null
  }
}

/** Whether the selection in `el` is plain text a link can take: no link, chip or code in it or around it. */
function selectionTakesLink(el: HTMLElement): boolean {
  if (serializeSelection(el) !== null) return false
  const range = window.getSelection()?.getRangeAt(0)
  if (!range) return false
  const inside = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest('.web-link, .inline-link, .file-chip, code') != null
  return !inside(range.startContainer) && !inside(range.endContainer) && !(range.cloneContents().querySelector('code') ?? null)
}
