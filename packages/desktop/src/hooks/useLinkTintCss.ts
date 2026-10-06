import { useEffect, useMemo, useRef, useState } from 'react'
import type { TaggedBlock } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { useTagColorsContext } from '../contexts/TagColorsContext.js'
import { GRAPH_CHANGED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { linkTintCss } from '../lib/link-tints.js'

/** How long a run of writes settles before the tagged list is read again. */
const REFRESH_MS = 400

/**
 * The stylesheet that tints links to tagged nodes (lib/link-tints.ts). The
 * tagged list is read again after the main process writes (every write bumps
 * `GRAPH_CHANGED_TOPIC`), once a run of writes settles, since typing saves
 * every 300 ms and changes no tag.
 */
export function useLinkTintCss(): string {
  const { byName, byId } = useTagColorsContext()
  const graphVersion = useTopicVersion(GRAPH_CHANGED_TOPIC)
  const [tagged, setTagged] = useState<readonly TaggedBlock[]>([])
  const first = useRef(true)
  useEffect(() => {
    let cancelled = false
    const read = () => {
      localDataService
        .listTaggedBlocks()
        .then((list) => { if (!cancelled) setTagged(list) })
        .catch(() => {
          // The links keep the tints they have.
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
  return useMemo(() => linkTintCss(tagged, byName, byId), [tagged, byName, byId])
}
