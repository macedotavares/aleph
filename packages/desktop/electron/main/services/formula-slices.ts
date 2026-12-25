// A slice of long work on the formulas' columns (`formula-kept.ts`,
// `formula-built-ins.ts`): batches of rows, one after another, until the next
// would take the slice past 8 ms, then a turn for the event loop.

/** A slice yields to the event loop by the time it has run this long, ms. */
export const SLICE_MS = 8

/** One slice's time, begun as it is made. */
export class Slice {
  private readonly start = performance.now()
  private last = this.start
  /** The longest batch so far; null before the first. */
  private longest: number | null = null

  /**
   * Whether another batch fits, asked before each. The first always does, so
   * a slice gets work done however slow; one after it does when a batch as
   * long as the longest so far would end in time (backlog #1710): a check of
   * the time alone let every slice run one batch past its end.
   */
  fits(): boolean {
    const now = performance.now()
    const first = this.longest === null
    this.longest = first ? 0 : Math.max(this.longest ?? 0, now - this.last)
    this.last = now
    return first || now - this.start + this.longest <= SLICE_MS
  }
}
