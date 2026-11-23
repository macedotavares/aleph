// The tags whose blocks are tasks by them (T9), by name, as the main process
// reads them (`list_task_tags`): what a Duplicate at the key needs to tell a
// row its tags make a task, with its box taken off, which it leaves to the
// main process (`copyEdit`, docs/plans/every-paste-at-the-key.md). Read
// ahead as the window starts, and again when a change set names a tag's
// settings, lineage, name or trash ('tag-settings'); null until then, which
// leaves every tagged row with no box to the main process.

import type { Changes } from './land-changes.js'
import { localDataService } from '../services/local-data-service.js'

let known: ReadonlySet<string> | null = null
/** The read in flight, by number: a read a change made stale lands nothing. */
let reading = 0
let pending = false

/** The tags that make tasks, as read; null before the read. */
export function taskTagsKnown(): ReadonlySet<string> | null {
  return known
}

/** Read them, unless they're held or a read is in flight. */
export function readTaskTags(): void {
  if (known !== null || pending) return
  pending = true
  const mine = ++reading
  localDataService.listTaskTags().then(
    (tags) => {
      if (mine !== reading) return
      known = new Set(tags)
      pending = false
    },
    () => { if (mine === reading) pending = false },
  )
}

/** A landing's changes: a tag's settings changed, and the read goes and is made again. */
export function forgetTaskTags(changes: Pick<Changes, 'all' | 'tagNames' | 'globals'>): void {
  if (!changes.all && !changes.globals.has('tag-settings') && changes.tagNames.size === 0) return
  known = null
  pending = false
  reading++
  readTaskTags()
}
