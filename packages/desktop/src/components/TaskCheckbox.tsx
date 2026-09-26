// A task's checkbox (O8, docs/plans/o8-task-blocks.md), between the bullet
// and the text of every rendering of a task: outline rows, references,
// search results and the hoisted title. A decoration on the row (rule §10),
// never a row of its own.

import type { TaskState } from '@aleph/shared'

export function TaskCheckbox({ state, onToggle }: { state: TaskState; onToggle: () => void }) {
  const done = state === 'done'
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? 'Mark as not done' : 'Mark as done'}
      className={`task-checkbox${done ? ' is-done' : ''}`}
      // Ticking leaves the caret where it was.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
    >
      {done && <span className="material-symbols-rounded task-checkbox-check" aria-hidden>check</span>}
    </button>
  )
}
