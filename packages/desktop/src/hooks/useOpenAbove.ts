// The node a page sits inside that says something of its readers, whose mark ends the page's path: one everyone can
// view, while its readers have an older version (backlog #2170), and one of this person's that anyone with its link
// can open, for as long as they can (backlog #2193), so that someone writing deep in it sees that others may read it.
// The page's own ancestors say which node that is, so a page jumped to from a search, which shows no path, says it
// too. A page that is open itself speaks for itself, by the mark beside its title. They are read only while some node
// is open by a link or has readers behind.

import { useEffect, useState, useSyncExternalStore } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes, type SharedNodesStore } from '../services/shared-nodes.js'
import { useBlock } from './useBlock.js'
import { usePublishedView } from './usePublished.js'

/** A node others can open: with the instance it is public on, or with none where its link opens it. */
export interface OpenAbove {
  blockId: string
  domain?: string
}

const openByLink = (store: SharedNodesStore, id: string): boolean => {
  const node = store.detailsOf(id)
  return node !== undefined && node.owner === node.you && node.link !== undefined
}

/** The nearest node above `page` that others can open: its release is the one the page goes out with. */
async function openAbove(page: string, store: SharedNodesStore): Promise<OpenAbove | null> {
  const above = await localDataService.getBlockAncestors(page)
  const blocks = await Promise.all(above.map((id) => localDataService.getBlock(id)))
  // They come outermost first.
  return (
    blocks
      .flatMap(({ id, published }): OpenAbove[] =>
        published !== undefined ? [{ blockId: id, domain: published }] : openByLink(store, id) ? [{ blockId: id }] : [],
      )
      .at(-1) ?? null
  )
}

/** The node that `page` sits in whose mark ends its path, else null. */
export function useOpenAbove(page: string): OpenAbove | null {
  const { changed } = usePublishedView()
  const { version } = useDataVersion()
  const inPast = useHistoryInView()
  const store = windowSharedNodes()
  useSyncExternalStore(store.subscribe, store.changes)
  /** The nodes open by a link, as one text, so that the ancestors are read again only when one opens or closes. */
  const byLink = store
    .nodes()
    .filter(({ node }) => openByLink(store, node))
    .map(({ node }) => node)
    .join(' ')
  const asked = (changed.length > 0 || byLink !== '') && !inPast
  const { block } = useBlock(page, asked)
  const asks = asked && block !== null && block.published === undefined && !openByLink(store, page)
  const [read, setRead] = useState<{ page: string; above: OpenAbove | null }>({ page: '', above: null })
  useEffect(() => {
    if (!asks) return
    let live = true
    void openAbove(page, store).then(
      (above) => {
        if (live) setRead({ page, above })
      },
      () => {
        // why: a page whose place can't be read says nothing of its readers.
      },
    )
    return () => {
      live = false
    }
  }, [asks, page, version, byLink, store])
  const { above } = read
  if (!asks || read.page !== page || above === null) return null
  return above.domain === undefined ? (openByLink(store, above.blockId) ? above : null) : changed.includes(above.blockId) ? above : null
}
