// A large write of your own (EA15b part 3, docs/plans/ea15-the-budgets.md):
// a write whose size a selection or a tag's use sets runs in slices, and the
// main process tells every window how far it has got. So does a change of
// many headings made outside Aleph, as its reload lands (part 4, step 7),
// from its first turn when it goes in turns (part 4b, step 7). Another
// device's large change lands the same way, in a quiet line the window works
// beside (EA15d part 5, docs/plans/ea15d-waiting-screens.md, §4.3).

/**
 * What a large write does to its rows, which the window's status line
 * words. `outside`: the reload of a file changed outside Aleph. `device`:
 * another device's large change, taken in from its log (EA15d part 5); the
 * only kind that is not yours. `build`: the text of many rows built from
 * their tag's formula (docs/plans/built-text.md, D9), Aleph's upkeep of
 * your edit. These two block nothing. `share`: a node of many nodes shared
 * with other people (docs/plans/shared-node.md, step 6), whose document is
 * built in the jobs process while the write waits; its count is not known
 * until its nodes are read (`total: 0`). `join`: the nodes of a shared node
 * you joined, made in your workspace once its owner let you in (step 6 too);
 * it blocks as a write of your own does, and has no Cancel, since nobody
 * asked for it at that moment and a join rolled back would start again.
 * `attach`: files you picked, copied into `assets/`, which a sync service may
 * have to download first; it counts files, and blocks nothing. `keep`: the
 * copy you keep of a shared node that is no longer shared with you, made as
 * your own node with ids of its own (docs/plans/kept-copy.md, step 2); it
 * blocks as a join does, and nobody asked for it at that moment either.
 */
export type LongWriteKind =
  | 'add'
  | 'delete'
  | 'restore'
  | 'move'
  | 'untag'
  | 'tag'
  | 'change'
  | 'outside'
  | 'device'
  | 'build'
  | 'share'
  | 'join'
  | 'attach'
  | 'keep'

/** How far a large write has got: `done` of `total`, and whether it ended, committed or refused. */
export interface LongWriteProgress {
  /** The write's number in its session: each large write has its own. */
  id: number
  kind: LongWriteKind
  done: number
  /** `0` while a reload from outside is still reading and comparing, or a share still reading its nodes: the count is not known yet. */
  total: number
  ended: boolean
  /**
   * Whether a cancel can still roll it back (EA15d part 4,
   * docs/plans/ea15d-waiting-screens.md, §4.2): true from its first slice to
   * its last for a write of your own; false for a join's nodes, for a reload
   * from outside, whose files changed already, once its last slice ran and
   * its commit is next, and at its end. The window's line shows `Cancel` while it is true.
   */
  cancellable: boolean
  /**
   * How it ended, with `ended` (EA15d, §4.2): `done` committed, `cancelled`
   * rolled back at your word, `failed` rolled back after a step threw. The
   * window's line says the first in the past tense, the second as nothing
   * changed, and holds the third.
   */
  outcome?: LongWriteOutcome
  /**
   * Whether the window shuts while it runs (EA15d part 5, §4.3): true for
   * every kind but `device`, `build` and `attach`, whose lines are quiet and
   * leave the window editable.
   */
  blocking: boolean
  /**
   * For a `device` take, the name of the device whose change it is, as
   * Settings › Workspace shows it; absent when the take holds several
   * devices' changes or a name is not known yet.
   */
  from?: string
  /**
   * For a `device` line: this computer keeps what you write away from the
   * files until the workspace's base arrives (#1378), a state with no end
   * time that a take from the base follows under the same id.
   */
  held?: boolean
}

/** How a large write ended. */
export type LongWriteOutcome = 'done' | 'cancelled' | 'failed'

/**
 * The least time between two reports of a write's progress, ms. A window
 * first hears of a write about this long after it started.
 */
export const LONG_WRITE_PROGRESS_MS = 100

/**
 * The words a cancelled large write's call is refused with: the window
 * tells a cancel from a failure by them (`isLongWriteCancelled`).
 */
export const LONG_WRITE_CANCELLED = 'The large write was cancelled, and rolled back'

/** Whether a call's refusal is a large write cancelled at your word: its words reach the window inside the IPC's own. */
export function isLongWriteCancelled(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err)
  return message.includes(LONG_WRITE_CANCELLED)
}
