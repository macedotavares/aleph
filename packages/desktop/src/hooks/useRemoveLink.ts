import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { flushTextEdit } from '../services/history/index.js'
import { isWebPill, serializeEditorDOM, unlinkSelection } from '../lib/editor-dom.js'
import { ringRowBell } from '../lib/row-bell.js'

/**
 * Remove link on a web link's pill (#113), from its toolbar or the row's
 * menu: the pill becomes its label as plain text, its styles kept, the way
 * the selection's Remove link turns it (`unlinkSelection`), the caret after
 * it. An address, written bare or as the label, becomes code, since as plain
 * text it would be a link again (#2292). One undoable edit of the block whose
 * editor holds it, as Edit link is (`useEditLinkLabel`).
 *
 * A link to a node, from the menu opened on it (#2217): the pill becomes what
 * it read, as plain text. The node keeps its places; one that nothing else
 * names stays in the Library.
 */
export function useRemoveLink(): (pill: HTMLElement) => Promise<void> {
  const { bump } = useDataVersion()
  return useCallback(
    async (pill: HTMLElement) => {
      // A row's editor or a page's title, the pair show-outside-text.ts uses.
      const editor = pill.closest<HTMLElement>('.block-editor-input[data-block-id], .hoist-title[data-block-id]')
      const blockId = editor?.dataset['blockId']
      if (editor === null || blockId === undefined) return
      // Typing still being coalesced is its own undo step, not part of this.
      flushTextEdit()
      editor.focus()
      const range = document.createRange()
      range.selectNode(pill)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      if (pill.dataset['linkId'] !== undefined) {
        const text = document.createTextNode(pill.textContent)
        pill.replaceWith(text)
        selection?.collapse(text, text.length)
      } else if (unlinkSelection(editor) === 'refused') {
        ringRowBell(editor)
        return
      } else selection?.collapseToEnd()
      await localDataService.updateBlock(blockId, serializeEditorDOM(editor), null)
      bump()
    },
    [bump],
  )
}

/**
 * Whether `pill` is a web link, which Remove link turns to text: every one,
 * an address written bare and a link whose label is an address included,
 * which become code (#2292, where #1517 had left them out because the press
 * seemed to do nothing).
 */
export function removableLink(pill: HTMLElement | null): pill is HTMLElement {
  return pill !== null && isWebPill(pill)
}
