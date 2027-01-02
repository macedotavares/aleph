import { useMemo } from 'react'
import { removableLink, useRemoveLink } from '../hooks/useRemoveLink.js'
import type { RemoteLink } from '../hooks/useRemoteLink.js'
import { MENU } from '../lib/remote-words.js'
import { FloatingToolbar, ToolbarButton, type ToolbarAnchor } from './FloatingToolbar.js'
import { OpenAndCopy } from './LinkToolbar.js'

/**
 * The toolbar of a reference to another person's node (docs/plans/n5-remote-nodes.md,
 * 4.6), over its pill while it is selected and reading is on, in place of a
 * web link's: Open link, the public page in the browser; Copy address; Show
 * node or Hide node, the node in place under the row, in the portal a link
 * to a node of your own opens, left out where no portal can show (a page's
 * title); Check for changes; Update name, only while the name in the file
 * differs from the node's current name (D32); and Remove link. Keep page,
 * the preview's switch and Edit link are left out. Each press hands on to
 * what it runs, so the toolbar goes with it (`onDone`).
 */
export function RemoteLinkToolbar({
  pill,
  link,
  inPlace,
  onDone,
}: {
  pill: HTMLElement
  link: RemoteLink
  /** The row's portal and its switch; left out where nothing can show in place. */
  inPlace?: { shownPage: string | null; toggle: (id: string) => void } | undefined
  onDone: () => void
}) {
  const removeLink = useRemoveLink()
  const anchor = useMemo<ToolbarAnchor>(() => ({ contextElement: pill, getBoundingClientRect: () => pill.getBoundingClientRect() }), [pill])
  const url = pill.dataset['href'] ?? ''
  const press = (act: () => void) => () => {
    onDone()
    act()
  }
  const shown = inPlace?.shownPage === link.rowId
  return (
    <FloatingToolbar anchor={anchor} label="Link" onGone={onDone} anchorIsOwn>
      <OpenAndCopy url={url} press={press} />
      {inPlace !== undefined && (
        <ToolbarButton
          icon="document_arrow_right"
          name={shown ? MENU.hide : MENU.show}
          pressed={shown}
          action="link.node"
          onRun={press(() => {
            inPlace.toggle(link.rowId)
          })}
        />
      )}
      <ToolbarButton icon="arrow_sync" name={MENU.check} action="link.check" onRun={press(link.check)} />
      {link.newName !== null && <ToolbarButton icon="rename_a" name={MENU.updateName} action="link.update-name" onRun={press(() => void link.updateName())} />}
      {removableLink(pill) && <ToolbarButton icon="link_dismiss" name={MENU.remove} action="link.remove" onRun={press(() => void removeLink(pill))} />}
    </FloatingToolbar>
  )
}
