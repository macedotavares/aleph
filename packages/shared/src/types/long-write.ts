// A large write of your own (EA15b part 3, docs/plans/ea15-the-budgets.md):
// a write whose size a selection or a tag's use sets runs in slices, and the
// main process tells every window how far it has got.

/** What a large write does to its rows, which the window's status line words. */
export type LongWriteKind = 'add' | 'delete' | 'restore' | 'move' | 'untag' | 'tag' | 'change'

/** How far a large write has got: `done` of `total`, and whether it ended, committed or refused. */
export interface LongWriteProgress {
  /** The write's number in its session: each large write has its own. */
  id: number
  kind: LongWriteKind
  done: number
  total: number
  ended: boolean
}

/**
 * The least time between two reports of a write's progress, ms. A window
 * first hears of a write about this long after it started.
 */
export const LONG_WRITE_PROGRESS_MS = 100
