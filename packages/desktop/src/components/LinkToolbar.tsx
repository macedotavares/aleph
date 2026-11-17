import { useEffect, useMemo, useState } from 'react'
import type { KeptPageRef } from '@aleph/shared'
import { keptPagesOf, openUrl } from '../lib/ipc.js'
import { AUTO_LINK_HINT } from '../lib/render-links.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { FloatingToolbar, ToolbarButton, type ToolbarAnchor } from './FloatingToolbar.js'

/**
 * A web link's toolbar (docs/plans/web-link-pill.md, design-system D131),
 * over its pill while it is selected: Open link; Keep page, or Open page
 * once the address has a kept page; the card's switch, Remove or Show
 * preview, while previews show from its site, the row's own card or one
 * amid the text; Edit link.
 * Icons with their names in the tooltips, as the formatting toolbar's (your
 * answer, 2026-11-17). Each press hands on to what it opens, so the toolbar
 * goes with it (`onDone`), the caret left after the pill.
 *
 * It shows once it knows whether the address was kept: one read on a
 * press, a few milliseconds, so nothing is read per row on screen.
 */
export function LinkToolbar({
  pill,
  preview,
  onKeep,
  onPreview,
  onEdit,
  onDone,
}: {
  pill: HTMLElement
  /** The card's switch: `remove` while it shows, `show` once taken off, null where no card belongs. */
  preview: 'show' | 'remove' | null
  onKeep: (url: string) => void
  onPreview: () => void
  onEdit: () => void
  onDone: () => void
}) {
  const url = pill.dataset['href'] ?? ''
  const [kept, setKept] = useState<KeptPageRef[] | null>(null)
  const { jumpToBlock } = useNavigationContext()
  useEffect(() => {
    let live = true
    setKept(null)
    void keptPagesOf(url).then(
      (pages) => live && setKept(pages),
      () => live && setKept([]),
    )
    return () => {
      live = false
    }
  }, [url])
  const anchor = useMemo<ToolbarAnchor>(() => ({ contextElement: pill, getBoundingClientRect: () => pill.getBoundingClientRect() }), [pill])
  if (kept === null || url === '') return null

  const press = (act: () => void) => () => {
    onDone()
    act()
  }
  const newest = kept[0]
  return (
    <FloatingToolbar anchor={anchor} label="Link" onGone={onDone}>
      <ToolbarButton icon="open" name="Open link" keys={AUTO_LINK_HINT.replace(/ to open$/u, '')} action="link.open" onRun={press(() => void openUrl(url))} />
      {newest === undefined ? (
        <ToolbarButton icon="archive" name="Keep page" action="link.keep" onRun={press(() => onKeep(url))} />
      ) : (
        <ToolbarButton icon="document_arrow_right" name="Open page" action="link.open-page" onRun={press(() => void jumpToBlock(newest.id, 'link'))} />
      )}
      {preview !== null && (
        <ToolbarButton
          icon={preview === 'remove' ? 'eye_off' : 'eye'}
          name={preview === 'remove' ? 'Remove preview' : 'Show preview'}
          action="link.preview"
          onRun={press(onPreview)}
        />
      )}
      <ToolbarButton icon="edit" name="Edit link" keys="↩" action="link.edit" onRun={press(onEdit)} />
    </FloatingToolbar>
  )
}
