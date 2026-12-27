// Publishing's work in units (units.ts): one unit a turn of the event loop,
// whoever asks, so a dialog's read and the keeper's never run back to back.

import { describe, expect, it } from 'vitest'
import { eachInUnits, nextUnit } from './units.js'

/** Runs `job` with a probe that logs `turn` at each turn of the event loop, and answers the log. */
async function withProbe(job: (log: string[]) => Promise<unknown>): Promise<string[]> {
  const log: string[] = []
  const probing = { on: true }
  const probe = (): void => {
    log.push('turn')
    if (probing.on) setImmediate(probe)
  }
  setImmediate(probe)
  await job(log)
  probing.on = false
  return log
}

/** The most units the log holds between two turns. */
const mostBetweenTurns = (log: readonly string[]): number =>
  Math.max(
    ...log
      .join(' ')
      .split('turn')
      .map((run) => run.trim().split(' ').filter(Boolean).length),
  )

describe('nextUnit', () => {
  it('lets one unit run a turn of the event loop, however many loops wait, in the order they asked', async () => {
    const log = await withProbe(async (log) => {
      const loop = async (name: string): Promise<void> => {
        for (let unit = 0; unit < 3; unit++) {
          await nextUnit()
          log.push(name)
        }
      }
      await Promise.all([loop('dialog'), loop('keeper')])
    })

    expect(mostBetweenTurns(log)).toBe(1)
    expect(log.filter((entry) => entry !== 'turn')).toEqual(['dialog', 'keeper', 'dialog', 'keeper', 'dialog', 'keeper'])
  })
})

describe('eachInUnits', () => {
  it('takes every item in order, and gives the turn back after the last', async () => {
    const seen: number[] = []
    const log = await withProbe(async (log) => {
      await eachInUnits([1, 2, 3], (n) => {
        seen.push(n)
      })
      log.push('done')
    })

    expect(seen).toEqual([1, 2, 3])
    // The caller's next step comes after a turn.
    expect(log.indexOf('done')).toBeGreaterThan(log.indexOf('turn'))
  })
})
