// A task's keyword on its heading (O8, docs/plans/o8-task-blocks.md).
//
// Org's own keywords, and only its two defaults: `TODO` and `DONE`, upper
// case, first on the heading, followed by a space or the end of the line.
// `todo`, a keyword later in the text, and other keywords (`NEXT`, `WAIT`,
// a `#+TODO:` line's set) stay text. Richer states belong to a tag's field.

import type { TaskState } from '@aleph/shared'

const KEYWORDS: ReadonlyArray<readonly [string, TaskState]> = [
  ['TODO', 'todo'],
  ['DONE', 'done'],
]

/**
 * Split a leading keyword off a heading's text (its tags already removed).
 * Exactly one space after the keyword is consumed; any more are the text's.
 */
export function parseTaskKeyword(text: string): { task: TaskState | null; content: string } {
  for (const [keyword, task] of KEYWORDS) {
    if (text === keyword) return { task, content: '' }
    if (text.startsWith(`${keyword} `)) return { task, content: text.slice(keyword.length + 1) }
  }
  return { task: null, content: text }
}

/** What goes between the stars and the text: the keyword and its space. */
export function taskKeywordPrefix(task: TaskState | null | undefined): string {
  if (task === 'todo') return 'TODO '
  if (task === 'done') return 'DONE '
  return ''
}
