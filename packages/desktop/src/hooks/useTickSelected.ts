import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { historyStore, recordSetTaskState } from '../services/history/index.js'

/**
 * Tick done on the rows' toolbar (#112, docs/plans/rows-toolbar.md): every
 * selected open task ticked, one undo step. A row that is no task, or a
 * task done, is left alone; Cmd+Enter's toggle on a selection stays as it
 * is (`useSelectionActions`).
 */
export function useTickSelected(): (openTasks: readonly string[]) => Promise<void> {
  const { bump } = useDataVersion()
  return useCallback(
    async (openTasks: readonly string[]) => {
      if (openTasks.length === 0) return
      await historyStore.batch(
        'selection-tick-done',
        async () => {
          for (const blockId of openTasks) {
            await recordSetTaskState(blockId, 'todo', 'done').catch(() => {
              /* why: a block that can't be a task (an anchor, a calendar day) is refused by the main process, and stays as it was. */
            })
          }
        },
        null,
      )
      bump()
    },
    [bump],
  )
}
