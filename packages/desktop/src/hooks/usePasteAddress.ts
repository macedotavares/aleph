import { useCallback, type MutableRefObject } from 'react'
import { formatOrgLink, formatOrgWebLink, linkPage, parseInviteLink, sharedLinkLabel, soleReference } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { recordAddressAsClone, settleTextEdit, updateTextEdit } from '../services/history/index.js'
import { getCursorOffset, getSelectionRange, insertPillAtCursor, serializeEditorDOM, setCursorAt, setEditorContent } from '../lib/editor-dom.js'
import { contentToPlainText } from '../lib/render-links.js'
import { mayNameNode, withResolvedText } from '../lib/remote-paste.js'
import { resolveFailure } from '../lib/remote-words.js'
import { selectionTakesLink } from '../lib/selection-takes-link.js'
import { showToast } from '../lib/toast.js'
import { publishedDataService } from '../services/published-data-service.js'

/** What the row's editor lends a paste of an address. */
export interface UsePasteAddressProps {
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

/** `content` with the link to `text` labelled by its address, where Aleph's words for a shared node stood, so it takes the node's name. */
function unnamed(content: string, text: string): string {
  const words = sharedLinkLabel(text)
  return words === null ? content : content.replaceAll(formatOrgWebLink(text, words), formatOrgWebLink(text, ''))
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
  const pasteNodeAddress = useCallback(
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
      // Alone on its row, the node is placed: its rows are read now, so the whole of it stays if its author stops sharing it.
      const placed = soleReference(linked)
      if (placed !== null) void publishedDataService.remoteUnder(placed, placed.id, 0)
    },
    [blockId, closeTypingRun, saveContent, saveTimer, handlersRef, singleRowRef],
  )

  // Another person's node, named by a page address, a reference's address or
  // the typed form `@ana@pub.alephweb.org/<id>` (docs/plans/n5-remote-nodes.md,
  // 4.1). The paste has landed as today's paste leaves it, a web link or
  // words, and that is a step of its own; then the main process reads the
  // node, and the text becomes the reference, named with the node's name, as
  // a second step. Cmd+Z right after leaves the plain link. Typing that lands
  // meanwhile keeps the text as it is, and a failure says why in a toast. The
  // link of a node someone shares names its page, which is read the same way:
  // a public node takes its name, and any other keeps the link as it is.
  const resolvePasted = useCallback(
    async (el: HTMLElement, text: string) => {
      if (!publishedDataService.remoteView().on || !(mayNameNode(text) || linkPage(text) !== null)) return
      closeTypingRun()
      const typed = serializeEditorDOM(el)
      // Which time the text stands in the row: the one the caret is after, as the paste or the pick left it.
      const nth = el.textContent.slice(0, getCursorOffset(el)).split(text).length - 1
      let resolved
      try {
        resolved = await publishedDataService.resolveRemote(linkPage(text)?.address ?? text)
      } catch {
        return // why: a window with no reading bridge leaves the text as it landed.
      }
      if (!resolved.ok) {
        if (parseInviteLink(text) === null) showToast(resolveFailure(resolved), [], { failed: true })
        return
      }
      if (serializeEditorDOM(el) !== typed) return
      const linked = withResolvedText(unnamed(typed, text), text, resolved, Math.max(1, nth))
      if (linked === typed) return
      const shown = el.textContent.length
      const caret = document.activeElement === el ? getCursorOffset(el) : null
      setEditorContent(el, linked)
      // The caret stays after the link, which is now as long as the node's name.
      if (caret !== null) setCursorAt(el, Math.min(el.textContent.length, Math.max(0, caret + el.textContent.length - shown)))
      updateTextEdit(blockId, linked, null)
      settleTextEdit(blockId, linked)
      void saveContent(linked)
    },
    [blockId, closeTypingRun, saveContent],
  )

  return { pasteNodeAddress, resolvePasted }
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
