// A gesture a shared node refuses (docs/plans/shared-node.md, D41 and step
// 8). In SN1 a shared node takes changes to its text alone: the main process
// refuses a row added, moved or deleted in one (`shared-guard.ts`), and the
// window, which rang the row's bell, shows the refusal's words as one toast.
// Enter in a bound row is refused in the window, before the row is cut.

import { SHARED_TEXT_ONLY } from '@aleph/shared'
import { currentToast, showToast } from './toast.js'

/** The refusal's toast, once while it is up: for a gesture the window refuses itself, after ringing the row's bell. */
export function showSharedLock(): void {
  if (currentToast()?.text !== SHARED_TEXT_ONLY) showToast(SHARED_TEXT_ONLY)
}

/** Whether `err` is a shared node's refusal. When it is, its toast shows, once while it is up. */
export function toastSharedLock(err: unknown): boolean {
  // The bridge and the service put their prefixes before the words (`error-words.ts`).
  if (!(err instanceof Error) || !err.message.endsWith(SHARED_TEXT_ONLY)) return false
  showSharedLock()
  return true
}
