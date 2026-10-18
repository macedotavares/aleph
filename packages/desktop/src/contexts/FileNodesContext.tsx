import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useTopicVersion } from './DataVersion.js'
import { GRAPH_CHANGED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { setFileNodes } from '../lib/file-nodes.js'
import { setClippingIds } from '../lib/clipping-ids.js'

/** How long a run of writes settles before the file nodes are read again. */
const REFRESH_MS = 400

/**
 * Fills the file-node registry (lib/file-nodes.ts) and the clippings
 * (lib/clipping-ids.ts) before the outline paints, and again once a run of
 * writes settles: an editor draws its first paint from its text alone, so a
 * mention of an image has to know it is one by then, and a link to a
 * clipping that it ends in a quote mark (docs/plans/clones-pills-links.md).
 * A failed first read paints anyway, with mentions as links.
 */
export function FileNodesProvider({ children }: { children: ReactNode }) {
  const graphVersion = useTopicVersion(GRAPH_CHANGED_TOPIC)
  const [ready, setReady] = useState(false)
  const first = useRef(true)
  useEffect(() => {
    let cancelled = false
    const read = () => {
      Promise.all([localDataService.listFileNodes(), localDataService.listClippingIds()])
        .then(([nodes, clippings]) => {
          if (cancelled) return
          setFileNodes(nodes)
          setClippingIds(clippings)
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
  return ready ? <>{children}</> : null
}
