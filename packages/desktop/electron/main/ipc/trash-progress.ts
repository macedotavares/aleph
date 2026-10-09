// Tell the windows how far the Trash's read back from history has got (TV1,
// docs/plans/trash-view.md, your third look of 2026-10-09): the view shows
// "Reading N of M back from history…" while its list is read, in place of
// nothing, which read as an empty trash. Sent to every window, as the
// graph's changes are; a window not reading its trash ignores it.

import { BrowserWindow } from 'electron'
import type { TrashProgress } from '@aleph/shared'

/** The preload listens on the same name. */
export const TRASH_PROGRESS_CHANNEL = 'aleph:trash-progress'

export function notifyTrashProgress(progress: TrashProgress): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(TRASH_PROGRESS_CHANNEL, progress)
}
