// A repair pass run over a few blocks, or parents, in place of the whole
// workspace: the two halves of its SQL. A reload hands a pass the ids its
// writes touched (`./reload.ts`); a load hands it none, and the pass reads
// every row.

/** The clause that keeps `column` to the ids of `among`, bound as `@among`; empty with none. */
export const amongIds = (among: readonly string[] | undefined, column: string): string =>
  among === undefined ? '' : ` AND ${column} IN (SELECT value FROM json_each(@among))`

/** The parameter `amongIds`' clause reads; none with no ids. */
export const amongParam = (among: readonly string[] | undefined): { among?: string } => (among === undefined ? {} : { among: JSON.stringify(among) })
