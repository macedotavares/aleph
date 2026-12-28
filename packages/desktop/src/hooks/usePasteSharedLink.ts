import { useCallback } from 'react'
import { emptyRowText, formatOrgLink, parseInviteLink } from '@aleph/shared'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { openLinkAtRow } from './useJoinDialog.js'
import type { UsePasteAddressProps } from './usePasteAddress.js'

// A shared node's link (docs/plans/network.md, rule 16), pasted alone on an
// empty row: the live node comes to the row, and the link, which lets
// whoever holds it in, is never written. In a sentence it stays a link.
export function usePasteSharedLink({
  closeTypingRun,
  handlersRef,
  singleRowRef,
}: Pick<UsePasteAddressProps, 'closeTypingRun' | 'handlersRef' | 'singleRowRef'>) {
  return useCallback(
    (el: HTMLElement, link: string): boolean => {
      const placed = handlersRef.current.onRowsPaste
      if (parseInviteLink(link) === null || placed === undefined || singleRowRef.current || !emptyRowText(serializeEditorDOM(el))) return false
      closeTypingRun()
      void openLinkAtRow(link, async (node, title) => {
        // A row written in meanwhile keeps its words, and the node comes after it.
        const at = emptyRowText(serializeEditorDOM(el)) ? 'replace' : 'after'
        try {
          return (await placed({ payload: null, text: formatOrgLink(node, title, 'ref'), asClones: true, at })) === true
        } catch {
          // why: an empty row goes when it is left, as it is for the window that asks a name; the node opens on its own page then.
          return false
        }
      })
      return true
    },
    [closeTypingRun, handlersRef, singleRowRef],
  )
}
