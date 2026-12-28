import { useCallback } from 'react'
import { emptyRowText, formatOrgLink, formatOrgWebLink, linkPage, parseInviteLink } from '@aleph/shared'
import { serializeEditorDOM, setCursorAt, setEditorContent } from '../lib/editor-dom.js'
import { sharedLinkLabel } from '../lib/sharing-words.js'
import { settleTextEdit, updateTextEdit } from '../services/history/index.js'
import { heldNode, openLinkAtRow } from './useJoinDialog.js'
import type { UsePasteAddressProps } from './usePasteAddress.js'

// A shared node's link (docs/plans/network.md, rule 16), pasted alone on an
// empty row: the live node comes to the row, and the link, which lets
// whoever holds it in, is never written. Until the node is there the row
// reads as whose node it is, a link to its page alone, and says under itself
// what it waits for (`PastedLinkLine`). In a sentence it stays a link.
export function usePasteSharedLink({ blockId, closeTypingRun, saveContent, saveTimer, handlersRef, singleRowRef }: UsePasteAddressProps) {
  return useCallback(
    (el: HTMLElement, pasted: string): boolean => {
      const paste = handlersRef.current.onRowsPaste
      const label = sharedLinkLabel(pasted) ?? ''
      const room = parseInviteLink(pasted)?.node
      const held = heldNode(pasted)
      if ((room === undefined && held === undefined) || paste === undefined || singleRowRef.current || !emptyRowText(serializeEditorDOM(el))) return false
      closeTypingRun()
      const write = (text: string): Promise<boolean> => {
        setEditorContent(el, text)
        setCursorAt(el, el.textContent.length)
        if (saveTimer.current !== null) clearTimeout(saveTimer.current)
        saveTimer.current = null
        updateTextEdit(blockId, text, null)
        settleTextEdit(blockId, text)
        return saveContent(text)
      }
      const here = async (text: string): Promise<boolean> => (await paste({ payload: null, text, asClones: true, at: 'replace' })) === true
      if (held !== undefined) {
        // Where it can't stand, beside another place of it or inside itself, the row links to it.
        void here(formatOrgLink(held.node, held.title, 'ref')).then((placed) => {
          if (!placed && emptyRowText(serializeEditorDOM(el))) void write(formatOrgLink(held.node, held.title))
        })
        return true
      }
      if (room === undefined) return false
      const page = linkPage(pasted)
      const typed = page === null ? label : formatOrgWebLink(page.address, label)
      void write(typed).then(() =>
        openLinkAtRow(pasted, {
          blockId,
          typed,
          room,
          pasteHere: (text) => (document.activeElement === el ? here(text) : undefined),
          show: (text) => {
            if (el.isConnected && serializeEditorDOM(el) === typed) setEditorContent(el, text)
          },
        }),
      )
      return true
    },
    [blockId, closeTypingRun, saveContent, saveTimer, handlersRef, singleRowRef],
  )
}
