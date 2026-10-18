import { useCallback, useContext } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { childrenTopic, DataVersionContext } from '../contexts/DataVersion.js'
import { historyScope } from '../lib/history-scope.js'
import { localDataService } from '../services/local-data-service.js'
import { primeBlockProperties } from './useBlockProperties.js'

/**
 * A page's children and properties, read before the view opens it and
 * primed, so its outline and its Properties section land with the view: a
 * hoist, a crumb, a jump, a trail's step. Returns the children read.
 *
 * A read that a bump overtook primes nothing: its rows may be from before
 * the change. Nor does one a step through a node's history overtook: it read
 * another version (2026-10-18).
 */
export function usePrefetchPage(): (blockId: string, options?: { arrive?: boolean }) => Promise<BlockWithPlacement[] | null> {
  // The context itself: reading versions and priming need no render at every bump.
  const { getVersion, primeChildren } = useContext(DataVersionContext)
  return useCallback(async (blockId: string, options?: { arrive?: boolean }) => {
    const childrenAt = getVersion(childrenTopic(blockId))
    const propertiesAt = getVersion(`properties:${blockId}`)
    const scopeAt = historyScope()
    const [children, properties] = await Promise.allSettled([
      localDataService.getChildren(blockId),
      localDataService.getBlockProperties(blockId),
    ])
    if (historyScope() !== scopeAt) return children.status === 'fulfilled' ? children.value : null
    if (children.status === 'fulfilled') {
      primeChildren(blockId, children.value, { readAt: childrenAt, ...(options?.arrive === true ? { arrive: true } : {}) })
    }
    if (properties.status === 'fulfilled' && getVersion(`properties:${blockId}`) === propertiesAt) {
      primeBlockProperties(blockId, properties.value)
    }
    return children.status === 'fulfilled' ? children.value : null
  }, [getVersion, primeChildren])
}
