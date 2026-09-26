// Task blocks (O8, docs/plans/o8-task-blocks.md): what each gesture does to
// a block's checkbox, and how a row counts the tasks under it.

import type { TaskState } from '@aleph/shared'

/**
 * Cmd+Enter cycles, as Org's own TODO key does: a plain row gets an
 * unticked box, an unticked box is ticked, a ticked one is taken off.
 * (User, 2026-09-26, replacing "add, then tick".)
 */
export function afterCmdEnter(state: TaskState | null): TaskState | null {
  if (state === null) return 'todo'
  if (state === 'todo') return 'done'
  return null
}

/** A click on the box ticks or unticks it. */
export function afterClick(state: TaskState): TaskState {
  return state === 'done' ? 'todo' : 'done'
}

/**
 * Typed first on a row, each makes it a task, as `? ` makes a search node.
 * `TODO ` is Org's own keyword, so the row reads as the file will reload it.
 */
const TASK_PREFIXES = ['[] ', '[ ] ', 'TODO '] as const

/**
 * The length of the task prefix the caret has just finished typing at the
 * start of the row's visible text, or 0.
 */
export function typedTaskPrefix(visible: string, caret: number): number {
  for (const prefix of TASK_PREFIXES) {
    if (caret === prefix.length && visible.startsWith(prefix)) return prefix.length
  }
  return 0
}

/** The tasks directly under a row: how many there are, how many are done. */
export function countTasks(children: ReadonlyArray<{ block: { task?: TaskState } }>): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const child of children) {
    if (child.block.task === undefined) continue
    total += 1
    if (child.block.task === 'done') done += 1
  }
  return { done, total }
}
