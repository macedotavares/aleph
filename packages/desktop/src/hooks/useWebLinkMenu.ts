// A web link's own group in the block menu, in a row and in a page's title
// (#1795): one hook builds it, so the two menus cannot drift. Its toolbar
// (`LinkToolbar`) holds the same.
import { useCallback, useState } from 'react'
import type { RefObject } from 'react'
import { present, type KeptPageRef } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { keptPagesOf, openUrl } from '../lib/ipc.js'
import type { LineIcon } from '../lib/line-icon.js'
import { showToast } from '../lib/toast.js'
import { MENU } from '../lib/remote-words.js'
import { useReadAsNode, useReadsAsNode } from './useReadAsNode.js'
import { useRemoteLink, type RemoteLink } from './useRemoteLink.js'
import { removableLink, useRemoveLink } from './useRemoveLink.js'
import type { WebLinkPill } from './useWebLinkPill.js'

const PILL = '.web-link[data-href], .auto-link[data-href]'

interface WebLinkMenuArgs {
  divRef: RefObject<HTMLElement | null>
  /** The block whose text holds the link, which Read as a node rewrites. */
  blockId: string
  /** The address when the whole text is one link: a press anywhere on the line acts on it. */
  soleLink: string | null
  keepLink: WebLinkPill['keepLink']
  editLink: WebLinkPill['setWebLabelAnchor']
  /** The card's switch, where the surface shows cards (a title has none). */
  preview?: { of: (href: string) => 'show' | 'remove' | null; switchOf: (href: string) => void } | undefined
  /** The kept page shown in place, where the surface has a place for it (a title has none). */
  inPlace?: { shownPage: string | null; toggle: (pageId: string) => void } | undefined
}

/**
 * The web link the menu acts on: its address, the pill pressed (null for the
 * line's one link), and its kept pages, the newest first.
 */
interface MenuLink {
  url: string
  pill: HTMLElement | null
  kept: KeptPageRef[]
}

/** One entry of the menu, as `BlockMenu` takes them (`linkItems`). Its icon is the link toolbar's for the
 * same action, but for Open page: the toolbar draws Show page or Open page with one icon, and the menu lists both. */
const entry = (icon: LineIcon, label: string, onSelect: () => void) => ({ icon, label, onSelect })

/** The preview's switch, by what it does now. */
const PREVIEW = { show: { icon: 'eye', label: 'Show preview' }, remove: { icon: 'eye_off', label: 'Remove preview' } } as const

/** Open link and Copy address, the group's first two entries, a reference's too. */
const openAndCopy = (url: string) => [
  // The page itself, in the browser: a kept page's Archived at too (your Inbox of 2026-11-17).
  entry('open', 'Open link', () => void openUrl(url)),
  // The address itself; Copy link, further down, is the node's own aleph:// link.
  entry('copy', 'Copy address', () => void navigator.clipboard.writeText(url).then(() => showToast('Address copied'))),
]

/**
 * Keep page…, or once the address has a kept page, Show page or Hide page
 * where the surface has a place for it, Open page and Keep today's version….
 */
function keptItems(kept: KeptPageRef[], inPlace: WebLinkMenuArgs['inPlace'], keep: () => void, openPage: (id: string) => void) {
  if (kept.length === 0) return [entry('archive', 'Keep page…', keep)]
  const newest = present(kept[0]).id
  const items = []
  // The kept page, in place under the row, as a link to a node's Alt+click shows it.
  if (inPlace !== undefined) {
    items.push(
      entry('document_arrow_right', inPlace.shownPage === newest ? 'Hide page' : 'Show page', () => {
        inPlace.toggle(newest)
      }),
    )
  }
  items.push(
    entry('document', 'Open page', () => {
      openPage(newest)
    }),
    entry('archive', 'Keep today’s version…', keep),
  )
  return items
}

/**
 * A reference's group, while reading is on (docs/plans/n5-remote-nodes.md,
 * 4.6), in the toolbar's order: Open link, Copy address, Show node or Hide
 * node where the surface has a portal, Check for changes, Update name while
 * the file's name differs from the node's, and Remove link. A row that is the
 * node itself (`usePlacedNode`) takes two: Open on the web and Check for changes.
 */
function remoteItems(
  url: string,
  remote: RemoteLink,
  inPlace: WebLinkMenuArgs['inPlace'],
  unlinkable: HTMLElement | null,
  removeLink: (pill: HTMLElement) => Promise<void>,
): Array<{ icon: LineIcon; label: string; onSelect: () => void }> {
  // A row that is the node draws no pill and has the node's rows under it, and its Copy link copies this address.
  if (unlinkable === null) return [entry('open', MENU.openNode, () => void openUrl(url)), entry('arrow_sync', MENU.check, remote.check)]
  const items = openAndCopy(url)
  if (inPlace !== undefined) {
    items.push(
      entry('document_arrow_right', inPlace.shownPage === remote.rowId ? MENU.hide : MENU.show, () => {
        inPlace.toggle(remote.rowId)
      }),
    )
  }
  items.push(entry('arrow_sync', MENU.check, remote.check))
  if (remote.newName !== null) items.push(entry('rename', MENU.updateName, () => void remote.updateName()))
  if (removableLink(unlinkable)) items.push(entry('link_dismiss', MENU.remove, () => void removeLink(unlinkable)))
  return items
}

/** The reference the menu's link is, while reading is on; the file's name is read from the pill pressed, or the line's one link. */
function useMenuRemote(divRef: RefObject<HTMLElement | null>, blockId: string, pressed: MenuLink | null): RemoteLink | null {
  const pill = pressed === null ? null : (pressed.pill ?? divRef.current?.querySelector<HTMLElement>(PILL) ?? null)
  return useRemoteLink(divRef, blockId, pressed?.url ?? null, pill)
}

/**
 * The group (your Inbox of 2026-11-17), for the pill pressed or the line
 * whose whole text is one link (docs/plans/web-link-pill.md): Open link, in
 * the browser; Keep page…, or once the address has a kept page, Open page and
 * Keep today's version…, which adds a dated one beside it (your answer,
 * 2026-11-17); Show preview, which opens its card, the page read afresh, or
 * Remove preview, which closes it, whatever Settings › Previews says; Show
 * page, once kept, which opens the kept page in place; Edit link…, its label
 * and address in one panel, an empty label going back to the address.
 * With reading on, a page address, or a reference whose instance has no yes
 * yet, adds Read as a node, as the toolbar does (docs/plans/n5-remote-nodes.md, 4.1).
 * A reference whose instance has a yes takes a group of its own (`remoteItems`).
 */
export function useWebLinkMenu({ divRef, blockId, soleLink, keepLink, editLink, preview, inPlace }: WebLinkMenuArgs) {
  const [pressed, setPressed] = useState<MenuLink | null>(null)
  const removeLink = useRemoveLink()
  const { jumpToBlock } = useNavigationContext()
  const readAsNode = useReadAsNode(divRef, blockId)
  const readsAsNode = useReadsAsNode(pressed?.url ?? null)
  const remote = useMenuRemote(divRef, blockId, pressed)

  /** Reads the link under the press, its kept pages with it, then opens the menu. */
  const readLink = useCallback(
    (target: EventTarget, openMenu: () => void): void => {
      const under = target instanceof Element ? target.closest<HTMLElement>(PILL) : null
      const pill = under !== null && divRef.current?.contains(under) ? under : null
      const url = pill?.dataset['href'] ?? soleLink
      const open = (kept: KeptPageRef[]) => {
        setPressed(url === null ? null : { url, pill, kept })
        openMenu()
      }
      if (url === null) open([])
      else
        void keptPagesOf(url).then(open, () => {
          open([])
        })
    },
    [divRef, soleLink],
  )

  const link = pressed !== null && (pressed.pill !== null || pressed.url === soleLink) ? pressed : null
  if (link === null) return { readLink, linkItems: [] }

  const { url, kept } = link
  const pillNow = () => link.pill ?? divRef.current?.querySelector<HTMLElement>(PILL) ?? null
  const keep = () => {
    keepLink(url, pillNow())
  }
  // Read only while the menu is open on a web link.
  const unlinkable = pillNow()
  if (remote !== null) return { readLink, linkItems: remoteItems(url, remote, inPlace, unlinkable, removeLink) }
  const shown = preview?.of(url) ?? null
  const linkItems = openAndCopy(url)
  if (readsAsNode) linkItems.push(entry('document', MENU.read, () => void readAsNode(url)))
  linkItems.push(...keptItems(kept, inPlace, keep, (id) => void jumpToBlock(id, 'link')))
  if (shown !== null) linkItems.push({ ...PREVIEW[shown], onSelect: () => preview?.switchOf(url) })
  linkItems.push(
    entry('edit', 'Edit link…', () => {
      const pill = pillNow()
      if (pill !== null) editLink(pill)
    }),
  )
  // A link with a label, back to plain text (#113), as the toolbar's Remove link.
  if (removableLink(unlinkable)) linkItems.push(entry('link_dismiss', 'Remove link', () => void removeLink(unlinkable)))
  return { readLink, linkItems }
}
