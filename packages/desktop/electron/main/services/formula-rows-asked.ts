// A row's value read from its block when a formula asks for it (FX4 step 7,
// docs/plans/fx4-formulas-in-fields.md 2.13 and 2.20). A kept list and a
// stored property's column hold no text, no link's target and no value a
// number can't hold (`formula-columns.ts`, `ASK`): the aggregates read the
// kinds alone, and a formula that needs the value itself (a comparison, a
// criterion, `&`) reads it here.
//
// Rows are asked in order, so a miss reads the row asked and the next rows
// whose values their blocks hold, in one statement: 16 rows the first time,
// then four times as many each time, up to 512. One window is held, for the
// one evaluation: a criterion over a million names reads them 512 at a
// time and keeps none.

/** The rows a first miss reads, and the most one statement reads. */
const FIRST_ROWS = 16
const MOST_ROWS = 512

/** The values of the rows of one list, or of one property across it, that are read from their blocks. */
export class RowsAsked<T> {
  private readonly held = new Map<number, T>()
  private size = FIRST_ROWS

  /** `asks(i)`: whether row `i`'s value is its block's to give; `read(rows)`: each named row's value, in one statement. */
  constructor(
    private readonly length: number,
    private readonly asks: (i: number) => boolean,
    private readonly read: (rows: readonly number[]) => ReadonlyArray<T | undefined>,
  ) {}

  /** Row `i`'s value, read with the rows after it when it isn't held; undefined for a row the read gave nothing for. */
  at(i: number): T | undefined {
    if (!this.held.has(i)) {
      const rows = [i]
      for (let k = i + 1; k < this.length && rows.length < this.size; k++) if (this.asks(k)) rows.push(k)
      const read = this.read(rows)
      this.held.clear()
      rows.forEach((row, k) => {
        const got = read[k]
        if (got !== undefined) this.held.set(row, got)
      })
      this.size = Math.min(this.size * 4, MOST_ROWS)
    }
    return this.held.get(i)
  }
}
