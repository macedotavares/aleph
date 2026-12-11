import { useEffect, useState } from 'react'
import { useTopicVersion, childrenTopic } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { localDataService } from '../services/local-data-service.js'
import { countTasks } from '../lib/task.js'
import { useBlock } from './useBlock.js'
import { useSearchQuery } from './useSearchQuery.js'
import { useSearchResults } from './useSearchResults.js'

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
  // A search node's list is its results, which its row counts, so its hoisted title counts them too (#1404).
  // The results share the read the page's own list makes, held within the page as the page holds them:
  // a result ticked there counts while it stays on screen.
  const { block } = useBlock(blockId)
  const { containerRef } = useOutlinerContext()
  const isSearch = block?.kind === 'search'
  const { query } = useSearchQuery(isSearch ? blockId : '')
  const { items } = useSearchResults(blockId, isSearch ? query : null, { holdWithin: containerRef })
  if (isSearch) return countTasks(items)
  return read?.blockId === blockId ? read.tasks : NO_TASKS
}
