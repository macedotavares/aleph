// A gesture a shared node refuses (docs/plans/shared-node.md, D41 and step
// 8). Since SN2 step 4 a shared node takes changes to its text and to the
// rows in it from someone who can edit it, and none of what SN3 brings: the
// main process refuses a tag, a property, a note and the rest
// (`shared-guard.ts`), and refuses every change to someone who can only view.
// Whichever call it refused, the window shows its words as one toast
// (`lib/ipc.ts`). What would take a person's typing first and be refused after
// isn't offered in the window (backlog #2195): the menu's entries below, the
// fields and values under a row, `#`, a note, and what typed characters turn a
// row into.

import { SHARED_NOT_YET, SHARED_VIEW_ONLY } from '@aleph/shared'
import { ringRowBell } from './row-bell.js'
import { currentToast, showToast } from './toast.js'

/** The refusal's toast, once while it is up: for a gesture the window refuses itself, after ringing the row's bell, in the main process's words where it refused one. */
export function showSharedLock(words: string = SHARED_NOT_YET): void {
  if (currentToast()?.text !== words) showToast(words)
}

/** A gesture the window refuses itself: the bell on the row that holds `from`, and the toast. */
export function refuseInShared(from: Element | null | undefined): void {
  ringRowBell(from)
  showSharedLock()
}

/** A `#` where the row takes no tag: refused as it is typed, with no list opened, and text from then on. */
export function noTagHere(query: string, refuse: () => void): null {
  if (query === '') refuse()
  return null
}

/** The menu's entries that change more than a node's text, and `Unwrap`, which moves its rows. */
const CHANGES_THE_NODE = new Set([
  'add-tag',
  'add-field',
  'note',
  'checkbox',
  'other-names',
  'icon',
  'turn-into-search',
  'turn-into-plain',
  'turn-into-code',
  'turn-into-text',
  'language',
  'build-text',
  'unwrap',
  'view',
])

/** The entries that change where a row stands, or make a place for it. The shared node's own place is the member's. */
const CHANGES_ITS_PLACE = new Set(['move-to', 'bring-back', 'duplicate', 'wrap', 'pin'])

/** Whether the menu entry `id` can be kept on the shared node itself, or on a row `inside` one. */
export function sharedTakes(id: string, inside: boolean): boolean {
  if (CHANGES_THE_NODE.has(id) || id.startsWith('set-field-')) return false
  return !(inside && CHANGES_ITS_PLACE.has(id))
}

/** Whether `err` is a shared node's refusal. When it is, its toast shows, once while it is up. */
export function toastSharedLock(err: unknown): boolean {
  // The bridge and the service put their prefixes before the words (`error-words.ts`).
  const said = err instanceof Error ? [SHARED_NOT_YET, SHARED_VIEW_ONLY].find((words) => err.message.endsWith(words)) : undefined
  if (said === undefined) return false
  showSharedLock(said)
  return true
}
