import { useContext, useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { DataVersionContext, useTopicVersion } from '../contexts/DataVersion.js'

interface CachedChildren {
  parentId: string | null
  items: BlockWithPlacement[]
}

export function useChildren(parentId: string | null) {
  const topic = `children:${parentId ?? 'null'}`
  const version = useTopicVersion(topic)
  const { consumeChildrenOverride } = useContext(DataVersionContext)
  // Items are tagged with the parentId they belong to so a render where
  // `parentId` has just changed doesn't leak the previous parent's
  // children for one frame. That stale frame caused the hoist morph to
  // briefly mount the same block both as a row (in the old view's
  // children) and as a title — two motion participants with the same
  // `hoist:<id>` layoutId, which motion resolved by teleporting the
  // morph and overlapping rows visibly.
  const [cached, setCached] = useState<CachedChildren>({ parentId: null, items: [] })

  useEffect(() => {
    // Move ops (Tab/Shift+Tab) and hoist/un-hoist prefetch the relevant
    // children list and stash it via `setChildrenOverride` before bumping.
    // Reading the override here makes the affected useChildren hooks
    // update in the same React commit.
    const overrideKey = parentId ?? 'null'
    const override = consumeChildrenOverride(overrideKey)
    if (override !== undefined) {
      setCached({ parentId, items: override })
      return
    }
    localDataService.getChildren(parentId).then((children) => {
      setCached({ parentId, items: children })
    })
  }, [parentId, version, consumeChildrenOverride])

  const isCurrent = cached.parentId === parentId
  return {
    items: isCurrent ? cached.items : [],
    loading: !isCurrent,
  }
}
