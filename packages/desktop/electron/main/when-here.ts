// The open job's wait for files a sync service keeps online only
// (macedotavares/aleph-backlog#1420, docs/plans/files-kept-online-only.md).
//
// A rebuild that can't go on without a file that is away gives up its open,
// before it reads the folder, and opens again once every such file is
// here. The wait counts from the last file that arrived, so the first open
// on a new computer, where every file is online only, goes on for as long as
// they come. It never holds the process: a download is a process of its own,
// whose end is heard here, and what is left is asked for again.

import { join } from 'node:path'
import { now } from '@aleph/shared/clock'
import type { OpenedWorkspace, OpenOptions } from './open-workspace.js'
import { onDownloaded } from './platform.js'
import type { AwayFiles } from './rebuild-files.js'
import { fetchKeptOnline, whereFileIs } from './workspace-folder.js'

/** How often the files are looked at. */
const LOOK_MS = 500
/** How soon what is left is asked for again, once the read that downloads it ended with none here: a read fails at once offline. */
const ASK_AFTER_MS = 5_000
/** How often iCloud is asked again for a placeholder: its answer is heard by no one. */
const ASK_AGAIN_MS = 60_000

/** What one try of the open takes from the one before it. */
export type OpenStep = Pick<OpenOptions, 'away' | 'recorded'>

/**
 * `open` run until it serves or fails for good: while files it can't go on
 * without are away it waits for them, and opens again. Once `quietMs` pass
 * with none arriving, a last try takes what Aleph holds, or fails with the
 * code of a file still away.
 */
export async function openWhenHere(folder: string, open: (step: OpenStep) => OpenedWorkspace, quietMs: number): Promise<OpenedWorkspace> {
  let step: OpenStep = { away: 'wait' }
  for (;;) {
    const opened = open(step)
    if (opened.ok || opened.away === undefined || step.away === 'waited') return opened
    const here = await untilHere(folder, opened.away, quietMs)
    step = { away: here ? 'wait' : 'waited', ...(opened.recorded === true ? { recorded: true } : {}) }
  }
}

/** Waits until every file of `away` is here, true, or until `quietMs` pass with none arriving, false. Each is asked for at once, and what is left again whenever a read that downloads ends. */
export async function untilHere(folder: string, away: AwayFiles, quietMs: number): Promise<boolean> {
  const left = new Map([...away].map(([path, code]) => [join(folder, path), code]))
  console.warn(
    `[org] ${[...away.keys()].join(', ')} ${away.size === 1 ? 'is' : 'are'} kept online only; Aleph asked, and waits until ${String(Math.round(quietMs / 1000))} s pass with none arriving`,
  )
  let ended = false
  const stop = onDownloaded(() => {
    ended = true
  })
  let asked = now()
  let arrived = asked
  try {
    fetchKeptOnline(left)
    while (left.size > 0) {
      await new Promise((resolve) => setTimeout(resolve, LOOK_MS))
      if (takeArrived(left)) arrived = now()
      else if (now() - arrived >= quietMs) return false
      if (left.size === 0 || !askAgain(ended, arrived, asked)) continue
      ended = false
      asked = now()
      fetchKeptOnline(left)
    }
    return true
  } finally {
    stop()
  }
}

/** Whether what is left is asked for again: a read ended, and files came since the last ask or a moment has passed; or a minute has. */
function askAgain(ended: boolean, arrived: number, asked: number): boolean {
  const since = now() - asked
  return (ended && (arrived > asked || since >= ASK_AFTER_MS)) || since >= ASK_AGAIN_MS
}

/** The files here now, out of `left`; whether there were any. */
function takeArrived(left: Map<string, string>): boolean {
  const before = left.size
  for (const file of [...left.keys()]) {
    if (whereFileIs(file).kind !== 'away') left.delete(file)
  }
  return left.size < before
}
