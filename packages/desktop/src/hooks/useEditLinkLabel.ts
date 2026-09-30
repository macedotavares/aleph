import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { flushTextEdit } from '../services/history/index.js'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { contentToPlainText } from '../lib/render-links.js'

/**
 * Edit the label of one inline link pill (O2, [151]), as one undoable edit
 * of the block holding it.
 *
 * A label that differs from the target's text is custom, and
 * `useAutoRenamePills` leaves custom labels alone when the target is
 * renamed; that is how an edit survives a rename. An empty label, or one
 * equal to the target's text, goes back to tracking it. Brackets are kept,
 * escaped the way Org writes a label, so none closes the link early.
 */
export function useEditLinkLabel(
  editorRef: React.RefObject<HTMLElement | null>,
  blockId: string,
  parentBlockId: string | null | undefined,
): (pill: HTMLElement, label: string) => Promise<void> {
  const { bump } = useDataVersion()
  return useCallback(async (pill, label) => {
    const editor = editorRef.current
    const targetId = pill.dataset.linkId
    if (!editor || !targetId || !editor.contains(pill)) return
    const target = await localDataService.getBlock(targetId)
    const targetText = contentToPlainText(target?.content ?? '')
    // Brackets are kept: the label is escaped the way Org writes one
    // (`formatOrgLink`), so a `]` can't end the link early.
    const cleaned = label.trim()
    const next = cleaned === '' ? targetText : cleaned
    if (next === '' || next === pill.textContent) return
    // Typing still being coalesced is its own undo step, not part of this.
    flushTextEdit()
    pill.textContent = next
    pill.dataset.labelTracksTarget = next === targetText ? 'true' : 'false'
    await localDataService.updateBlock(blockId, serializeEditorDOM(editor), null)
    const topics = [`block:${blockId}`]
    if (parentBlockId) topics.push(`children:${parentBlockId}`)
    bump(topics)
  }, [editorRef, blockId, parentBlockId, bump])
}
