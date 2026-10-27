import { useEffect, useState } from 'react'
import { useTopicVersion, childrenTopic } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'

const NO_TASKS = { done: 0, total: 0 }

/**
 * A list's count of its tasks, done and all (O8's "2/5" after a title),
 * counted by the main process from its facts' read, so a long list held in
 * part counts every row (EA10, docs/plans/ea10-long-lists-by-window.md).
 * Read again when the list changes, or a row in it: a landing that reads one
 * of its rows names the list's topic.
 */
export function useListTasks(blockId: string): { done: number; total: number } {
  const version = useTopicVersion(childrenTopic(blockId))
  const [read, setRead] = useState<{ blockId: string; tasks: { done: number; total: number } } | null>(null)
  useEffect(() => {
    let current = true
    void localDataService.getListCounts([blockId]).then((counts) => {
      if (current) setRead({ blockId, tasks: counts[blockId]?.tasks ?? NO_TASKS })
    })
    return () => { current = false }
  }, [blockId, version])
  return read?.blockId === blockId ? read.tasks : NO_TASKS
}
