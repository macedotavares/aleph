// "Attach file…" from a block's menu (A2, docs/plans/attachments.md). Each
// pick is copied into assets/ and its chip appended to the block's text:
// through the editor's DOM while it is mounted, the block's authority then,
// whose input path makes it one ordinary edit; through the service when it
// isn't. A row and the hoisted title share it, so the two menus offer the
// same entry (`e2e/title-row.spec.ts`).
//
// The picker's panel takes the window's focus, and the row with the caret
// hears a blur: an empty row went to the trash before its file came back.
// The pick holds that row (`lib/row-hold.ts`), so its blur waits for it.

import { useCallback, type RefObject } from 'react'
import { formatOrgFileLink } from '@aleph/shared'
import { appendFileChip } from '../lib/editor-dom.js'
import { holdRow, releaseRow } from '../lib/row-hold.js'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

/**
 * The menu's action for `blockId`. `content` is the block's text as last
 * read, for the write made with no editor mounted; `topics` are the lists
 * that write bumps.
 */
export function useAttachFiles(
  editorRef: RefObject<HTMLElement | null>,
  blockId: string,
  content: string,
  topics: readonly string[],
): () => Promise<void> {
  const { bump } = useDataVersion()
  const topicKey = topics.join('\n')
  return useCallback(async () => {
    const caretRow = document.activeElement === editorRef.current ? editorRef.current : null
    if (caretRow !== null) holdRow(caretRow)
    try {
      const saved = await localDataService.pickAttachments()
      if (saved.length === 0) return
      const el = editorRef.current
      if (el) {
        for (const f of saved) appendFileChip(el, f.relPath, f.fileName)
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }))
        return
      }
      const links = saved.map(f => formatOrgFileLink(f.relPath, f.fileName)).join(' ')
      const base = content.trim()
      await localDataService.updateBlock(blockId, base === '' ? links : `${base} ${links}`, null)
      bump(topicKey.split('\n'))
    } finally {
      // With the window back, the caret is in the row again; a caret that
      // went elsewhere meanwhile lets the row's blur run now.
      if (caretRow !== null) releaseRow(caretRow, document.activeElement !== caretRow)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorRef, blockId, content, topicKey, bump])
}
