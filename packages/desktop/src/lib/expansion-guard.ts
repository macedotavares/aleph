// The expansion guard (docs/plans/expansion-guard.md): a step of
// Cmd+Opt+→ that would put more rows on screen than `GUARD_ROWS` stops and
// asks, in a toast, with two ways on: Proceed, which takes the step, and
// Hoist into this row, which opens the caret's row as its page.
//
// Measured on 2026-10-20 (the packaged build, a copy of evalspace.org): plain
// rows cost about 0.45 ms each to show (3,000 at once froze the window for
// 1.4 s, and scrolled smoothly after); Done's second level, 2,348 rows by
// this count, put 4,611 rows on screen and froze it for 4 s, with 150 ms
// scroll frames after. Its first level, 530, took 1.1 s. Measured again once
// VZ3 windows a day's rows.

/** The most rows a step of Cmd+Opt+→ opens without asking. */
export const GUARD_ROWS = 1000

/** What the toast says, for `rows` rows. */
export function guardText(rows: number): string {
  return `${rows.toLocaleString('en')} rows would open at once, enough to slow Aleph down.`
}
