import { useCallback, useEffect, useState } from 'react'
import type { Block } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'

// A block read ahead of its row's mount (a field's value in the continuous
// calendar's days, `useDayPreload`): a value's row waits for its block, and
// a read ahead lets it show in the day's first frame. Read while the
// block's topic hasn't moved; dropped once a fresh read arrives, or after a
// while unread.
const PRIME_TTL_MS = 30_000

/** Notified by nothing: a hook reading nothing listens to nothing. */
const IDLE_TOPIC = 'block-idle'
const primed = new Map<string, { block: Block; at: number; version: number }>()

function primedBlock(id: string, version: number): Block | null {
  const p = primed.get(id)
  if (p === undefined) return null
  if (performance.now() - p.at > PRIME_TTL_MS || p.version !== version) {
    primed.delete(id)
    return null
  }
  return p.block
}

/** A block, read ahead and primed if nothing moved it meanwhile. */
export async function preloadBlock(id: string, versionOf: (topic: string) => number): Promise<void> {
  const topic = `block:${id}`
  const at = versionOf(topic)
  const block = await localDataService.getBlock(id)
  if (versionOf(topic) === at) primed.set(id, { block, at: performance.now(), version: at })
}

/**
 * A block, read and kept current. `enabled: false` reads nothing: a row its
 * list brought draws its list's copy, which the landing keeps current (EA6).
 */
export function useBlock(id: string, enabled = true) {
  const version = useTopicVersion(enabled ? `block:${id}` : IDLE_TOPIC)
  const [block, setBlock] = useState<Block | null>(() => (enabled ? primedBlock(id, version) : null))
  // The read came back with no block: gone, or not in the past version in view.
  const [missing, setMissing] = useState(false)

  const load = useCallback(() => {
    // An empty id is a caller with no block to read (a page that is no
    // tag's, no day), which asked the main process for one and got an error.
    if (id === '' || !enabled) {
      setBlock(null)
      return
    }
    localDataService.getBlock(id).then((b) => {
      primed.delete(id)
      setBlock(b)
      setMissing(false)
    }).catch(() => {
      setBlock(null)
      setMissing(true)
    })
  }, [id, version, enabled])

  useEffect(() => {
    load()
  }, [load])

  useShownCheck(enabled && block !== null && block.id === id ? `the block ${id}` : null, () => localDataService.getBlock(id), block)
  return { block, reload: load, missing }
}
