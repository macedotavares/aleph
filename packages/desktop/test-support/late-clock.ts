// A clock for the formulas that wait until writing pauses (`formula-late.ts`):
// nothing runs until a test says the time has come.

import type { LateClock, LateOptions } from '../electron/main/services/formula-late.js'

/** The late formulas' options, `slow` a test's to change: below 0 every evaluation is slow, Infinity none is. */
export interface Late extends LateOptions {
  slow: number
}

export interface LateClockHeld {
  late: Late
  /** How many wait on the clock, with how long each waits. */
  waits(): number[]
  /** The next turns of the event loop, until nothing is left for one: what is told soon, and the slices after a pause's first. */
  turn(): void
  /** Writing paused: a second goes by. */
  pause(): void
}

export function lateClock(slow = -1): LateClockHeld {
  let set: Array<{ work: () => void; ms: number }> = []
  const clock: LateClock = (work, ms) => {
    const timer = { work, ms }
    set.push(timer)
    return () => {
      set = set.filter((t) => t !== timer)
    }
  }
  const run = (due: (ms: number) => boolean) => {
    for (let next = set.find((t) => due(t.ms)); next !== undefined; next = set.find((t) => due(t.ms))) {
      const now = next
      set = set.filter((t) => t !== now)
      now.work()
    }
  }
  return {
    late: { clock, slow },
    waits: () => set.map((t) => t.ms),
    turn: () => {
      run((ms) => ms === 0)
    },
    pause: () => {
      const paused = set.filter((t) => t.ms > 0)
      set = set.filter((t) => !paused.includes(t))
      for (const t of paused) t.work()
      run((ms) => ms === 0)
    },
  }
}
