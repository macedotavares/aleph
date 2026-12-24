import type { TaskState } from '@aleph/shared'
import { TaskCheckbox } from '../TaskCheckbox.js'
import { NodeIcon } from '../NodeIcon.js'

/**
 * What stands between a row's bullet and its text: a task's box (O8) and the
 * node's icon (docs/plans/page-icons-and-covers.md), each a decoration of the
 * row, outside its editor.
 */
export function RowLead({ blockId, taskState, onToggle }: { blockId: string; taskState: TaskState | null; onToggle: () => void }) {
  return (
    <>
      {taskState !== null && <TaskCheckbox blockId={blockId} state={taskState} onToggle={onToggle} />}
      <NodeIcon id={blockId} className="node-icon--row" />
    </>
  )
}
