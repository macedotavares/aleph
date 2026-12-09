// The gate the kept lists' thread work waits at while a large write of your
// own runs (EA15b part 3, `write-line.ts`). The session holds every keeper
// when such a write starts and lets them go when it ends (`session/state.ts`).

/**
 * Until a large write of your own ends, no whole read starts on the search
 * thread, a first one or one that runs again. The thread reads through a
 * connection of its own, which sees committed rows alone, so a read begun in
 * the middle of the write would read the index from before it and miss the
 * slices already made, which its `since` no longer names. A read out when the
 * write began stands: its `since` names every slice. `unhold` lets the reads
 * that waited start, on the write committed or rolled back.
 */
export class WriteHold {
  private held: Promise<void> | null = null
  private unheld: (() => void) | null = null

  hold(): void {
    if (this.held !== null) return
    this.held = new Promise((resolve) => (this.unheld = resolve))
  }

  unhold(): void {
    const go = this.unheld
    this.held = null
    this.unheld = null
    go?.()
  }

  /** What to wait on while a large write runs; null with none running, so a read that finds none goes on at once. */
  get waiting(): Promise<void> | null {
    return this.held
  }
}
