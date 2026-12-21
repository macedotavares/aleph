// The line the builds' steps tell the windows (docs/plans/built-text.md, D9,
// stage 3): what a rebuild reports and when.

import { describe, expect, it } from 'vitest'
import { LONG_WRITE_PROGRESS_MS, type LongWriteProgress } from '@aleph/shared'
import { BuildLine } from './build-line.js'

function line(): { build: BuildLine; heard: LongWriteProgress[]; clock: { now: number } } {
  const heard: LongWriteProgress[] = []
  const clock = { now: 1_000 }
  let n = 40
  const build = new BuildLine(
    (p) => heard.push(p),
    () => ++n,
    () => clock.now,
  )
  return { build, heard, clock }
}

describe('what a rebuild of rows’ text tells the windows', () => {
  it('tells nothing for a rebuild that ends inside its first step, nor its end', () => {
    const { build, heard } = line()
    build.counting(300, 0)
    build.end('done')
    expect(heard).toEqual([])
  })

  it('counts at most every LONG_WRITE_PROGRESS_MS, quiet and with no Cancel, under an id of its own', () => {
    const { build, heard, clock } = line()
    build.counting(200, 4_100)
    expect(heard).toEqual([])
    clock.now += LONG_WRITE_PROGRESS_MS
    build.counting(200, 3_900)
    expect(heard).toEqual([{ id: 41, kind: 'build', done: 400, total: 4_300, ended: false, cancellable: false, blocking: false }])
    // Another step inside the window is kept for the next count.
    clock.now += 10
    build.counting(200, 3_700)
    expect(heard).toHaveLength(1)
  })

  it('ends once, at once, with the whole count when it built every row, and the next rebuild takes a new id', () => {
    const { build, heard, clock } = line()
    build.counting(200, 400)
    clock.now += LONG_WRITE_PROGRESS_MS
    build.counting(200, 200)
    build.counting(200, 0)
    build.end('done')
    expect(heard.at(-1)).toEqual({ id: 41, kind: 'build', done: 600, total: 600, ended: true, cancellable: false, blocking: false, outcome: 'done' })
    build.end('done')
    expect(heard).toHaveLength(2)
    build.counting(10, 90)
    clock.now += LONG_WRITE_PROGRESS_MS
    build.counting(10, 80)
    expect(heard.at(-1)).toMatchObject({ id: 42, done: 20, total: 100 })
  })

  it('ends as it failed, or as the session stopped it, with the count it had reached', () => {
    const { build, heard, clock } = line()
    build.counting(200, 400)
    clock.now += LONG_WRITE_PROGRESS_MS
    build.counting(100, 300)
    build.end('failed')
    expect(heard.at(-1)).toMatchObject({ done: 300, total: 600, ended: true, outcome: 'failed' })
    build.counting(200, 400)
    clock.now += LONG_WRITE_PROGRESS_MS
    build.counting(100, 300)
    build.end('cancelled')
    expect(heard.at(-1)).toMatchObject({ id: 42, done: 300, total: 600, ended: true, outcome: 'cancelled' })
  })
})
