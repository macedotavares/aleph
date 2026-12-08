// A random walk's checks, kept for one assertion at its end. A check made
// inside a branch of the walk (a refused step, a gesture left to the main
// process) cannot call `expect` there, so it hands back what it found and the
// walk's list of failures is asserted empty once.

/** One failure line for `label` when `found` holds anything, else none. */
export function drifted(label: string, found: readonly unknown[]): string[] {
  return found.length > 0 ? [`${label}: ${JSON.stringify(found)}`] : []
}
