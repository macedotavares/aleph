// A task's checkbox (O8, docs/plans/o8-task-blocks.md), between the bullet
// and the text of every rendering of a task: outline rows, references,
// search results and the hoisted title. A decoration on the row (rule §10),
// never a row of its own.

import type { TaskState } from '@aleph/shared'
import { Icon } from './Icon.js'

export function TaskCheckbox({
  state,
  onToggle,
  label,
  className,
}: {
  state: TaskState
  onToggle: () => void
  /** What the box names for a screen reader, where it ticks something other than a task (Settings › Storage's list of unused files). */
  label?: string
  /** A place's own margins, in place of the row's. */
  className?: string
}) {
  const done = state === 'done'
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label ?? (done ? 'Mark as not done' : 'Mark as done')}
      className={`task-checkbox${done ? ' is-done' : ''}${className === undefined ? '' : ` ${className}`}`}
      // Ticking leaves the caret where it was.
      onMouseDown={(e) => {
        e.preventDefault()
      }}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
    >
      {/* Always there, and clipped away while open, so a tick draws it in
          on a transition. A glyph mounted by the tick, or a row that loads
          already done, would have nothing to transition from. */}
      <Icon name="checkmark" size={12} className="task-checkbox-check" />
    </button>
  )
}
