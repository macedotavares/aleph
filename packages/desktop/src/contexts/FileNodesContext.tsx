import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { FileNode } from '@aleph/shared'
import { useShowBlocks, useTopicVersions } from './DataVersion.js'
import { FILE_LINKS_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { setFileNodes } from '../lib/file-nodes.js'
import { redrawMentionsOf } from '../lib/redraw-mentions.js'
import { setClippingIds } from '../lib/clipping-ids.js'
import { CLIPPINGS_TOPIC } from '../lib/land-changes.js'
import { useShownCheck } from '../lib/shown-check.js'

/** How long a run of writes settles before the file nodes are read again. */
const REFRESH_MS = 400

/** What the file nodes and the clippings show, for a change set to land on them. */
const LINK_NODES_TOPIC = 'link-nodes'

/**
 * Fills the file-node registry (lib/file-nodes.ts) and the clippings
 * (lib/clipping-ids.ts) before the outline paints, and again once a run of
 * writes that changes them settles (EA6: a file link, a clipping, or one of
 * them changed): an editor draws its first paint from its text alone, so a
 * mention of an image has to know it is one by then, and a link to a
 * clipping that it ends in a quote mark (docs/plans/clones-pills-links.md).
 * A failed first read paints anyway, with mentions as links.
 */
export function FileNodesProvider({ children }: { children: ReactNode }) {
  const graphVersion = useTopicVersions(TOPICS)
  const [ready, setReady] = useState(false)
  const [read, setRead] = useState<{ nodes: FileNode[]; clippings: string[] } | null>(null)
  const first = useRef(true)
  useEffect(() => {
    let cancelled = false
    const read = () => {
      Promise.all([localDataService.listFileNodes(), localDataService.listClippingIds()])
        .then(([nodes, clippings]) => {
          if (cancelled) return
          const changed = setFileNodes(nodes)
          setClippingIds(clippings)
          void redrawMentionsOf(changed, (id) => localDataService.getBlock(id).then((b) => b.content))
          setRead({ nodes, clippings })
          setReady(true)
        })
        .catch(() => {
          if (!cancelled) setReady(true)
        })
    }
    if (first.current) {
      first.current = false
      read()
      return () => { cancelled = true }
    }
    const timer = setTimeout(read, REFRESH_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [graphVersion])
  useShowBlocks(read === null ? null : LINK_NODES_TOPIC, read === null ? [] : [...read.nodes.map((n) => n.id), ...read.clippings])
  useShownCheck(
    read === null ? null : 'the file nodes and the clippings',
    () => Promise.all([localDataService.listFileNodes(), localDataService.listClippingIds()]).then(([nodes, clippings]) => ({ nodes, clippings })),
    read,
  )
  return ready ? <>{children}</> : null
}

const TOPICS = [FILE_LINKS_TOPIC, CLIPPINGS_TOPIC, LINK_NODES_TOPIC]
