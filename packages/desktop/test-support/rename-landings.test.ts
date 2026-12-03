// The rename probe's allowance for a large month's writes (audit/landings.ts,
// macedotavares/aleph-backlog#176), counted as the writer counts its bound on
// the pages kept ahead: a page rendered again after a landing counts again.
import { describe, expect, it } from 'vitest'
import { STEP_COSTS } from '../electron/main/org-sync/step-costs.js'
import { landingsTheBoundMayOwe, mostWritesOfALargeMonth, type LandingStep } from '../audit/landings.js'

const LAND = STEP_COSTS.landChars
const rendered = (drawn?: number): LandingStep => (drawn === undefined ? { kind: 'rendered' } : { kind: 'rendered', drawn })
const landed: LandingStep = { kind: 'landed' }
/** `n` steps rendering `m` M characters each. */
const steps = (n: number, m: number): LandingStep[] => Array.from({ length: n }, () => rendered(m))

describe("a large month's writes in a rename's catch-up", () => {
  it('allows a landing each time the pages rendered since the last one pass the bound, and the end', () => {
    // As the million's October on 2026-12-02: 163 MB, its steps rendering
    // 739 M characters, a page that places many holders rendered again in
    // each step whose holders it places. Three landings by the bound and the
    // end wrote it four times, where one landing for each 64 Mi of the
    // month's size allowed three.
    const run = [...steps(22, 3), landed, ...steps(22, 3.2), landed, ...steps(22, 3.1), landed, ...steps(9, 2.4), landed]
    expect(landingsTheBoundMayOwe(run, LAND)).toBe(3)
    expect(mostWritesOfALargeMonth(run, LAND)).toBe(4)
    expect(Math.floor((163 * 1_048_576) / LAND) + 1).toBe(3)
  })

  it('allows no more than the end for a month landed by the clock', () => {
    // The cadence before E107's landing change: a landing about once a
    // second, a few steps apart, far under the bound each time.
    const run = Array.from({ length: 23 }, () => [...steps(5, 2), landed]).flat()
    expect(landingsTheBoundMayOwe(run, LAND)).toBe(0)
    expect(mostWritesOfALargeMonth(run, LAND)).toBe(1)
  })

  it('counts the steps since the landing before, and nothing before it', () => {
    const run = [...steps(40, 3), landed, ...steps(5, 3), landed]
    expect(landingsTheBoundMayOwe(run, LAND)).toBe(1)
  })

  it("allows for the log's rounding of each step to a tenth of M", () => {
    // 32 steps logged at 2.0 M: 64.0 M as the log reads, up to 65.6 M as rendered.
    expect(landingsTheBoundMayOwe([...steps(32, 2), landed], LAND)).toBe(1)
  })

  it('takes a landing after a step whose characters the log leaves out as one the bound may owe', () => {
    expect(landingsTheBoundMayOwe([rendered(), landed, rendered(1), landed], LAND)).toBe(1)
  })

  it('reads the other steps as no rendering', () => {
    const run: LandingStep[] = [{ kind: 'gathered' }, { kind: 'read' }, { kind: 'cut' }, ...steps(2, 1), landed]
    expect(landingsTheBoundMayOwe(run, LAND)).toBe(0)
  })
})
