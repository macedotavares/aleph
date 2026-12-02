// A large write of your own (EA15b part 3, docs/plans/ea15-the-budgets.md):
// a write whose size a selection or a tag's use sets runs in slices, and the
// main process tells every window how far it has got. So does a change of
// many headings made outside Aleph, as its reload lands (part 4, step 7),
// from its first turn when it goes in turns (part 4b, step 7).

/**
 * What a large write does to its rows, which the window's status line
 * words. `outside`: the reload of a file changed outside Aleph.
 */
export type LongWriteKind = 'add' | 'delete' | 'restore' | 'move' | 'untag' | 'tag' | 'change' | 'outside'

/** How far a large write has got: `done` of `total`, and whether it ended, committed or refused. */
export interface LongWriteProgress {
  /** The write's number in its session: each large write has its own. */
  id: number
  kind: LongWriteKind
  done: number
  /** `0` while a reload from outside is still reading and comparing, its count not known yet. */
  total: number
  ended: boolean
  /**
   * How it ended, with `ended` (EA15d, docs/plans/ea15d-waiting-screens.md,
   * §4.2): `done` committed, `failed` rolled back after a step threw. The
   * window's line says the one in the past tense and holds the other.
   */
  outcome?: LongWriteOutcome
}

/** How a large write ended. */
export type LongWriteOutcome = 'done' | 'failed'

/**
 * The least time between two reports of a write's progress, ms. A window
 * first hears of a write about this long after it started.
 */
export const LONG_WRITE_PROGRESS_MS = 100
