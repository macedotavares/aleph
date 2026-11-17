import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { flushTextEdit, historyStore } from '../services/history/index.js'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { WEB_LINK_END, contentToPlainText, normalizeAutoLinkUrl, webLinkHtml } from '../lib/render-links.js'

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
 *
 * A web link's too (your Inbox of 2026-11-17): its label is its text, an
 * empty one going back to its address, and its address may change with it
 * (Edit link); a bare address becomes a link with the label, in place. The
 * same edit of the block, one undo step.
 */
export function useEditLinkLabel(
  editorRef: React.RefObject<HTMLElement | null>,
  blockId: string,
): (pill: HTMLElement, label: string, opts?: { asName?: boolean; href?: string }) => Promise<void> {
  const { bump } = useDataVersion()
  const editWeb = useCallback(async (link: HTMLElement, label: string, newHref?: string) => {
    const editor = editorRef.current
    if (!editor || !editor.contains(link)) return
    const bare = link.classList.contains('auto-link')
    const was = bare ? normalizeAutoLinkUrl(link.textContent ?? '') : (link.dataset.href ?? '')
    // A new address, as a typed one reads (a scheme added); empty keeps the old.
    const typedHref = newHref?.trim() ?? ''
    const href = typedHref === '' ? was : normalizeAutoLinkUrl(typedHref)
    if (href === '') return
    const shown = (link.textContent ?? '').replaceAll(WEB_LINK_END, '')
    // An empty label is the address; a label that was the old address follows the new one.
    const next = label.trim() === '' || label.trim() === was ? href : label.trim()
    if (next === shown && href === was && !(bare && next !== href)) return
    flushTextEdit()
    if (bare || href !== was) {
      const holder = document.createElement('span')
      holder.innerHTML = webLinkHtml(href, next, true)
      link.replaceWith(holder.firstElementChild!)
    } else {
      link.textContent = `${next}${WEB_LINK_END}`
    }
    await localDataService.updateBlock(blockId, serializeEditorDOM(editor), null)
    bump()
  }, [editorRef, blockId, bump])

  const edit = useCallback(async (pill: HTMLElement, label: string, href?: string) => {
    if (pill.classList.contains('web-link') || pill.classList.contains('auto-link')) return editWeb(pill, label, href)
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
    bump()
  }, [editorRef, blockId, bump, editWeb])

  // With `asName`, the label also becomes one of the target's other names
  // (docs/plans/other-names.md): one undo step for the two.
  return useCallback(async (pill, label, opts = {}) => {
    const targetId = pill.dataset.linkId
    const name = label.trim()
    if (opts.asName !== true || !targetId || name === '') return edit(pill, label, opts.href)
    await historyStore.batch('label-as-name', async () => {
      await edit(pill, name)
      const names = (await localDataService.getBlock(targetId)).aliases ?? []
      if (!names.includes(name)) await localDataService.setOtherNames(targetId, [...names, name], [])
    }, blockId)
    bump()
  }, [edit, blockId, bump])
}
