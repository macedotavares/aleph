import { useCallback } from 'react'
import type { TagTaskInfo, TagTaskSetting } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { recordSetTagTask } from '../services/history/record.js'
import { useWriteFresh } from './useTagExtends.js'

// A tag's task rows (T9, docs/plans/t9-tag-driven-tasks.md): its own setting,
// what it follows, the fields its checkbox can set. Refreshed on every write,
// like the Extends row. `set` is one undo step; `null` makes the tag follow
// the nearest tag above it.

const NONE: TagTaskInfo | null = null

export function useTagTask(tagId: string | null): {
  info: TagTaskInfo | null
  set: (setting: TagTaskSetting | null) => Promise<void>
} {
  const info = useWriteFresh(tagId, NONE, id => localDataService.getTagTask(id))
  const set = useCallback(
    async (setting: TagTaskSetting | null) => {
      if (tagId !== null) await recordSetTagTask(tagId, setting)
    },
    [tagId],
  )
  return { info, set }
}
