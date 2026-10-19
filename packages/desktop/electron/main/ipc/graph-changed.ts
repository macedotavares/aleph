// Tell the windows the graph changed.
//
// Every write asks the flusher to rewrite the org file (`requestOrgSync`),
// so that call is the one place that knows the graph moved, whoever moved
// it. A search node on screen listens for this and runs its query again
// (docs/plans/live-search-results.md). A handler that writes several times
// sends one message.
//
// The message names the windows whose calls wrote (W1,
// docs/plans/tabs-and-windows.md): a window that didn't write refreshes
// what it shows, since its lists don't know of a write made in another.
// A write with no known window (one finishing after an await, the flusher's
// own) names none, and a window refreshes for it as before, by topic.

import { BrowserWindow } from 'electron'

/** The preload listens on the same name. */
export const GRAPH_CHANGED_CHANNEL = 'aleph:graph-changed'

/** The index reloaded from the file (LR1); the preload listens on the same name. */
export const WORKSPACE_RELOADED_CHANNEL = 'aleph:workspace-reloaded'

let pending = false
const writers = new Set<number>()
let current: number | null = null

/** Runs `fn` as a call from the window `webContentsId`: its writes name it. */
export function asWindow<T>(webContentsId: number, fn: () => T): T {
  const before = current
  current = webContentsId
  try {
    return fn()
  } finally {
    current = before
  }
}

export function notifyGraphChanged(): void {
  if (current !== null) writers.add(current)
  if (pending) return
  pending = true
  queueMicrotask(() => {
    pending = false
    const from = [...writers]
    writers.clear()
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send(GRAPH_CHANGED_CHANNEL, { from })
  })
}
