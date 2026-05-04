import { useContext, useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { DataVersionContext, useTopicVersion } from '../contexts/DataVersion.js'

export function useChildren(parentId: string | null) {
  const topic = `children:${parentId ?? 'null'}`
  const version = useTopicVersion(topic)
  const { consumeChildrenOverride } = useContext(DataVersionContext)
  const [items, setItems] = useState<BlockWithPlacement[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Move ops (Tab indent / Shift+Tab dedent) prefetch the new children
    // for both the source and destination parents and stash them as
    // overrides before bumping. Reading the override here makes the two
    // affected useChildren hooks update in the same React commit, so the
    // moved row never appears in neither (or both) lists between renders.
    const overrideKey = parentId ?? 'null'
    const override = consumeChildrenOverride(overrideKey)
    if (override !== undefined) {
      setItems(override)
      setLoading(false)
      return
    }
    setLoading(true)
    localDataService.getChildren(parentId).then((children) => {
      setItems(children)
      setLoading(false)
    })
  }, [parentId, version, consumeChildrenOverride])

  return { items, loading }
}
