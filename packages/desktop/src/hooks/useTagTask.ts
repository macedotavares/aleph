import { useCallback } from 'react'
import type { TagTaskInfo, TagTaskSetting } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { recordSetTagTask } from '../services/history/record.js'
import { useShowBlocks } from '../contexts/DataVersion.js'
import { PROPERTY_DEFINITIONS_TOPIC, TAG_SETTINGS_TOPIC } from '../services/data-version-bridge.js'
import { useWriteFresh } from './useTagExtends.js'

// A tag's task rows (T9, docs/plans/t9-tag-driven-tasks.md): its own setting,
// what it follows, the fields its checkbox can set. Refreshed when the tags'
// settings or a definition change, or a field or option it shows does (EA6),
// like the Extends row. `set` is one undo step; `null` makes the tag follow
// the nearest tag above it.

const NONE: TagTaskInfo | null = null

const readTask = (id: string) => localDataService.getTagTask(id)

export function useTagTask(tagId: string | null): {
  info: TagTaskInfo | null
  set: (setting: TagTaskSetting | null) => Promise<void>
} {
  const topic = tagId === null ? null : `tag-task:${tagId}`
  const info = useWriteFresh(tagId, NONE, readTask, topic === null ? undefined : [TAG_SETTINGS_TOPIC, PROPERTY_DEFINITIONS_TOPIC, topic])
  // Its fields and their options: a rename, an option added or moved.
  const shown = info?.fields.flatMap(f => [f.id, ...f.options.map(o => o.id)]) ?? []
  useShowBlocks(topic, shown, shown)
  const set = useCallback(
    async (setting: TagTaskSetting | null) => {
      if (tagId !== null) await recordSetTagTask(tagId, setting)
    },
    [tagId],
  )
  return { info, set }
}
