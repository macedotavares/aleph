import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { flushTextEdit, historyStore } from '../services/history/index.js'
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
 * A label that is one of the target's other names follows that name.
 */
export function useEditLinkLabel(
  editorRef: React.RefObject<HTMLElement | null>,
  blockId: string,
  parentBlockId: string | null | undefined,
): (pill: HTMLElement, label: string, opts?: { asName?: boolean }) => Promise<void> {
  const { bump } = useDataVersion()
  const edit = useCallback(async (pill: HTMLElement, label: string) => {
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

  // With `asName`, the label also becomes one of the target's other names
  // (docs/plans/other-names.md): one undo step for the two.
  return useCallback(async (pill, label, opts = {}) => {
    const targetId = pill.dataset.linkId
    const name = label.trim()
    if (opts.asName !== true || !targetId || name === '') return edit(pill, label)
    await historyStore.batch('label-as-name', async () => {
      await edit(pill, name)
      const names = (await localDataService.getBlock(targetId)).aliases ?? []
      if (!names.includes(name)) await localDataService.setOtherNames(targetId, [...names, name], [])
    }, blockId)
    bump([`block:${targetId}`])
  }, [edit, blockId, bump])
}
