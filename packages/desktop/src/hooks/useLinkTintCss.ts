import { useEffect, useMemo, useRef, useState } from 'react'
import type { TaggedBlock } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { useTagColorsContext } from '../contexts/TagColorsContext.js'
import { localDataService } from '../services/local-data-service.js'
import { linkTintCss } from '../lib/link-tints.js'
import { TAGGED_BLOCKS_TOPIC } from '../lib/land-changes.js'
import { useShownCheck } from '../lib/shown-check.js'

/** How long a run of writes settles before the tagged list is read again. */
const REFRESH_MS = 400

/**
 * The stylesheet that tints links to tagged nodes (lib/link-tints.ts). The
 * tagged list is read again when a change set names a tag taken or lost, or
 * the trash (EA6), once a run of writes settles: typing changes no tag.
 */
export function useLinkTintCss(): string {
  const { byName, byId } = useTagColorsContext()
  const graphVersion = useTopicVersion(TAGGED_BLOCKS_TOPIC)
  const [read, setRead] = useState(false)
  const [tagged, setTagged] = useState<readonly TaggedBlock[]>([])
  const first = useRef(true)
  useEffect(() => {
    let cancelled = false
    const read = () => {
      localDataService
        .listTaggedBlocks()
        .then((list) => {
          if (cancelled) return
          setTagged(list)
          setRead(true)
        })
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
  useShownCheck(read ? 'the tagged blocks' : null, () => localDataService.listTaggedBlocks(), tagged)
  return useMemo(() => linkTintCss(tagged, byName, byId), [tagged, byName, byId])
}
