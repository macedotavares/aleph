// What a rename's catch-up may write of a large Library month (E107,
// docs/efficiency-audit.md; macedotavares/aleph-backlog#176): the month lands
// at the end of its holders' steps, and each time the writer's bound on the
// pages kept ahead fires (`OrgWriter.landOwed`, `STEP_COSTS.landChars`).
// The rename probe (`rename.spec.ts`) holds each large month to it.

/** A step of the catch-up as the session's log says it. */
export interface LandingStep {
  kind: string
  /** A step that rendered: the characters it rendered, M, as the log rounds them (one decimal). */
  drawn?: number
}

/** The most the log's rounding takes off a step's characters: half of 0.1 M. */
const ROUNDING = 0.05 * 1_048_576

/**
 * The landings the writer's bound may have owed. The writer lands a large
 * month once the characters of the pages its steps rendered since the last
 * landing pass `landChars`: a page rendered twice in that time counts once,
 * and a page rendered again after a landing counts again. The log gives each
 * step's characters rendered, a page rendered in two steps counted in both,
 * so their sum since the landing before is at least what the writer counted.
 * A landing after more than `landChars` of them is one the bound may have
 * owed; a step whose characters the log leaves out makes the next landing one.
 */
export function landingsTheBoundMayOwe(steps: readonly LandingStep[], landChars: number): number {
  let since = 0
  let owed = 0
  for (const step of steps) {
    if (step.kind === 'rendered') since += step.drawn === undefined ? Infinity : step.drawn * 1_048_576 + ROUNDING
    else if (step.kind === 'landed') {
      if (since > landChars) owed++
      since = 0
    }
  }
  return owed
}

/**
 * The most a large month may be written by a catch-up: once at its end, and
 * once for each landing the bound may have owed. The bound counts every file
 * the steps hold ahead, so each large month is allowed every such landing.
 */
export function mostWritesOfALargeMonth(steps: readonly LandingStep[], landChars: number): number {
  return landingsTheBoundMayOwe(steps, landChars) + 1
}
