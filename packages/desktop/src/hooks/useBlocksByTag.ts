import { useEffect, useState } from 'react'
import type { ReferenceEntry } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { linkTargetsOf, useShowBlocks, useTopicVersion } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'
import { keepUnchangedRows } from '../lib/keep-rows.js'

/**
 * A tag's page: the blocks carrying it, or a tag extending it. Read again
 * when a carrier comes or goes (the change set names the tag), and when an
 * entry's block changes or moves (EA6, `lib/land-changes.ts`).
 */
export function useBlocksByTag(tag: string) {
  const topic = `blocks-by-tag:${tag}`
  const version = useTopicVersion(topic)
  const [read, setRead] = useState<{ tag: string; blocks: ReferenceEntry[] } | null>(null)

  useEffect(() => {
    let current = true
    localDataService.getBlocksByTag(tag).then((blocks) => {
      // An entry as it was keeps its object, so only those that changed
      // render again (EA6).
      if (current) setRead((prev) => (prev?.tag === tag ? keepRead(prev, blocks) : { tag, blocks }))
    })
    return () => { current = false }
  }, [tag, version])

  // The last read shows until the next lands, as a page switches tags.
  const blocks = read?.blocks ?? NONE
  useShowBlocks(topic, blocks.map((e) => e.block.id), [], linkTargetsOf(blocks))
  useShownCheck(read?.tag === tag ? `the page of #${tag}` : null, () => localDataService.getBlocksByTag(tag), blocks)
  return { blocks }
}

const NONE: ReferenceEntry[] = []

function keepRead(prev: { tag: string; blocks: ReferenceEntry[] }, next: ReferenceEntry[]): { tag: string; blocks: ReferenceEntry[] } {
  const blocks = keepUnchangedRows(prev.blocks, next)
  return blocks === prev.blocks ? prev : { tag: prev.tag, blocks }
}
