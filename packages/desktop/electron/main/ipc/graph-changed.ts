// Tell the window the graph changed.
//
// Every write asks the flusher to rewrite the org file (`requestOrgSync`),
// so that call is the one place that knows the graph moved, whoever moved
// it. A search node on screen listens for this and runs its query again
// (docs/plans/live-search-results.md). A handler that writes several times
// sends one message.

import { BrowserWindow } from 'electron'

/** The preload listens on the same name. */
export const GRAPH_CHANGED_CHANNEL = 'aleph:graph-changed'

let pending = false

export function notifyGraphChanged(): void {
  if (pending) return
  pending = true
  queueMicrotask(() => {
    pending = false
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send(GRAPH_CHANGED_CHANNEL)
  })
}
