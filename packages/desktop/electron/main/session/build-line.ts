// The line the builds' steps tell the windows (docs/plans/built-text.md,
// D9, stage 3): how many rows are built of how many, quiet, with no Cancel,
// as another device's take is told (`../document/take-line.ts`): a count at
// most every `LONG_WRITE_PROGRESS_MS`, the first one a step past the first
// step, and the end at once. A rebuild that ends inside its first step tells
// nothing, and nor does its end.

import { LONG_WRITE_PROGRESS_MS, type LongWriteOutcome, type LongWriteProgress } from '@aleph/shared'

/** The steps' line to the windows: how many rows are built of how many, quiet, with no Cancel. */
export class BuildLine {
  private id: number | null = null
  private told = -Infinity
  /** Whether the windows heard a count: only then do they hear the end. */
  private heard = false
  private done = 0
  private total = 0

  constructor(
    private readonly send: (p: LongWriteProgress) => void,
    private readonly nextId: () => number,
    private readonly clock: () => number = () => performance.now(),
  ) {}

  /** A step settled `settled` rows, `left` still to build: the count, at most every `LONG_WRITE_PROGRESS_MS`. */
  counting(settled: number, left: number): void {
    if (this.id === null) {
      this.id = this.nextId()
      this.told = this.clock()
      this.done = 0
    }
    this.done += settled
    this.total = this.done + left
    const now = this.clock()
    if (now - this.told < LONG_WRITE_PROGRESS_MS) return
    this.told = now
    this.tell(false)
  }

  /** The steps ended, or the session stopped them: the windows hear the end once. */
  end(outcome: LongWriteOutcome): void {
    if (this.id === null) return
    if (this.heard) this.tell(true, outcome)
    this.id = null
    this.heard = false
  }

  private tell(ended: boolean, outcome?: LongWriteOutcome): void {
    if (this.id === null) return
    const progress: LongWriteProgress = {
      id: this.id,
      kind: 'build',
      done: ended && outcome === 'done' ? this.total : this.done,
      total: this.total,
      ended,
      cancellable: false,
      blocking: false,
    }
    if (outcome !== undefined) progress.outcome = outcome
    this.heard = true
    try {
      this.send(progress)
    } catch (err) {
      console.error("[built-text] the steps' line could not report its progress:", err)
    }
  }
}
