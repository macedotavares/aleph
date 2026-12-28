// The files the chooser hands over, copied into `assets/` (A2, docs/plans/attachments.md) with the windows told while
// it takes a while. Reading a file a sync service keeps online only downloads it, and holds the reader meanwhile: the
// copy reads off the main process, so the window goes on working (backlog #1901). The quiet line of
// `LongWriteProgress` says how far it is, every `LONG_WRITE_PROGRESS_MS`; a copy that ends sooner tells nothing.

import { LONG_WRITE_PROGRESS_MS, type LongWriteOutcome, type LongWriteProgress } from '@aleph/shared'
import { copyAssetIntoWorkspace, type SavedAsset } from './assets.js'

/** Counts down, where a session's large writes count up: the windows tell the lines apart by their number. */
let lastLine = 0

/** Copy each of `paths` into `workspaceDir`'s `assets/`, in order; `tell` hears how many are in. */
export async function attachFiles(workspaceDir: string, paths: readonly string[], tell: (progress: LongWriteProgress) => void): Promise<SavedAsset[]> {
  const id = --lastLine
  const saved: SavedAsset[] = []
  /** Whether the windows heard of it: only then do they hear the end. */
  const line = { told: false }
  const say = (ended?: LongWriteOutcome): void => {
    line.told = true
    tell({
      id,
      kind: 'attach',
      done: saved.length,
      total: paths.length,
      ended: ended !== undefined,
      cancellable: false,
      blocking: false,
      ...(ended === undefined ? {} : { outcome: ended }),
    })
  }
  const ticks = setInterval(() => {
    say()
  }, LONG_WRITE_PROGRESS_MS)
  let outcome: LongWriteOutcome = 'failed'
  try {
    for (const path of paths) saved.push(await copyAssetIntoWorkspace(workspaceDir, path))
    outcome = 'done'
    return saved
  } finally {
    clearInterval(ticks)
    if (line.told) say(outcome)
  }
}
