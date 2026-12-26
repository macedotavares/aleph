// A gesture a shared node refuses (docs/plans/shared-node.md, D41 and step
// 8). In SN1 a shared node takes changes to its text alone: the main process
// refuses a row added, moved or deleted in one (`shared-guard.ts`), and the
// window, which rang the row's bell, shows the refusal's words as one toast.

import { SHARED_TEXT_ONLY } from '@aleph/shared'
import { currentToast, showToast } from './toast.js'

/** Whether `err` is a shared node's refusal. When it is, its toast shows, once while it is up. */
export function toastSharedLock(err: unknown): boolean {
  // The bridge and the service put their prefixes before the words (`error-words.ts`).
  if (!(err instanceof Error) || !err.message.endsWith(SHARED_TEXT_ONLY)) return false
  if (currentToast()?.text !== SHARED_TEXT_ONLY) showToast(SHARED_TEXT_ONLY)
  return true
}
