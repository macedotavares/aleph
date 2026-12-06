// The take's quiet line to the windows (EA15d part 5,
// docs/plans/ea15d-waiting-screens.md, §4.3): what a take reports and when.

import { describe, expect, it } from 'vitest'
import { LONG_WRITE_PROGRESS_MS, type LongWriteProgress } from '@aleph/shared'
import { TakeLine, deviceNameOf, idsNamed } from './take-line.js'
import type { DocumentFolder } from './folder.js'

function line(): { take: TakeLine; heard: LongWriteProgress[]; clock: { now: number }; ids: number[] } {
  const heard: LongWriteProgress[] = []
  const clock = { now: 1_000 }
  const ids: number[] = []
  let n = 40
  const take = new TakeLine(
    (p) => heard.push(p),
    () => {
      ids.push(++n)
      return n
    },
    () => clock.now,
  )
  return { take, heard, clock, ids }
}

describe('what a take tells the windows', () => {
  it('reports reading at once with no count, as a take that never blocks, under an id of its own', () => {
    const { take, heard, ids } = line()
    take.reading('Studio Mac')
    expect(ids).toEqual([41])
    expect(heard).toEqual([{ id: 41, kind: 'device', done: 0, total: 0, ended: false, cancellable: false, blocking: false, from: 'Studio Mac' }])
  })

  it('reports no name when it holds none, and counts at most every LONG_WRITE_PROGRESS_MS', () => {
    const { take, heard, clock } = line()
    take.reading(undefined)
    expect(heard[0]).not.toHaveProperty('from')
    clock.now += 30
    take.counting({ done: 10, total: 400, from: undefined })
    expect(heard).toHaveLength(1)
    clock.now += LONG_WRITE_PROGRESS_MS
    take.counting({ done: 90, total: 400, from: 'Studio Mac' })
    expect(heard).toHaveLength(2)
    expect(heard[1]).toMatchObject({ id: 41, done: 90, total: 400, from: 'Studio Mac', ended: false, blocking: false })
    // Another step's count inside the window is kept for the end.
    clock.now += 10
    take.counting({ done: 200, total: 400, from: 'Studio Mac' })
    expect(heard).toHaveLength(2)
  })

  it('ends once, at once, with the whole count when it landed', () => {
    const { take, heard, clock } = line()
    take.reading('Studio Mac')
    clock.now += 500
    take.counting({ done: 390, total: 400, from: 'Studio Mac' })
    take.end('done')
    expect(heard.at(-1)).toEqual({
      id: 41,
      kind: 'device',
      done: 400,
      total: 400,
      ended: true,
      cancellable: false,
      blocking: false,
      from: 'Studio Mac',
      outcome: 'done',
    })
    take.end('done')
    expect(heard).toHaveLength(3)
  })

  it('ends as it failed, or as it stopped, with the count it had reached', () => {
    const { take, heard, clock } = line()
    take.reading('Studio Mac')
    clock.now += 500
    take.counting({ done: 120, total: 400, from: 'Studio Mac' })
    take.end('failed')
    expect(heard.at(-1)).toMatchObject({ done: 120, total: 400, ended: true, outcome: 'failed' })
    // The next take has a number of its own, and one that never began ends nothing.
    take.end('cancelled')
    expect(heard).toHaveLength(3)
    take.reading('Studio Mac')
    expect(heard.at(-1)).toMatchObject({ id: 42, done: 0, total: 0 })
  })

  it('starts counting a take the jobs process imported before a crash, with no reading line first', () => {
    const { take, heard } = line()
    take.counting({ done: 0, total: 80, from: 'Studio Mac' })
    expect(heard).toEqual([expect.objectContaining({ id: 41, done: 0, total: 80, ended: false })])
  })

  it('holds with no count and no end, told again at each call, and the take from the base follows under its id (#1378)', () => {
    const { take, heard, clock } = line()
    take.holding()
    expect(heard).toEqual([{ id: 41, kind: 'device', done: 0, total: 0, ended: false, cancellable: false, blocking: false, held: true }])
    clock.now += 5_000
    take.holding()
    expect(heard).toHaveLength(2)
    expect(heard[1]).toMatchObject({ id: 41, held: true, ended: false })
    take.reading('Studio Mac')
    expect(heard[2]).toEqual({ id: 41, kind: 'device', done: 0, total: 0, ended: false, cancellable: false, blocking: false, from: 'Studio Mac' })
    take.end('done')
    expect(heard.at(-1)).toMatchObject({ id: 41, ended: true, outcome: 'done' })
    expect(heard.at(-1)).not.toHaveProperty('held')
  })

  it('ends a hold no take followed as stopped, and holds nothing while a take runs (#1378)', () => {
    const { take, heard } = line()
    take.holding()
    take.release()
    expect(heard.at(-1)).toMatchObject({ id: 41, ended: true, outcome: 'cancelled', held: true })
    take.release()
    expect(heard).toHaveLength(2)
    take.reading('Studio Mac')
    take.holding()
    take.release()
    expect(heard).toHaveLength(3)
    expect(heard.at(-1)).toMatchObject({ id: 42 })
    expect(heard.at(-1)).not.toHaveProperty('held')
  })

  it('counts the ids a record names', () => {
    expect(
      idsNamed({
        records: ['a', 'b'],
        lists: ['c'],
        settings: [
          ['trash', ['d', 'e', 'f']],
          ['pins', []],
        ],
      }),
    ).toBe(6)
  })
})

describe('the name of the device a change is from', () => {
  const folderOf = (names: Record<string, string | undefined>): DocumentFolder =>
    ({ readDevice: (id: string) => (names[id] === undefined ? null : { name: names[id], kind: 'desktop' }) }) as unknown as DocumentFolder
  it('is its name when one device brought it, and nothing for several, none, or a name not written yet', () => {
    const folder = folderOf({ x: 'Studio Mac', y: 'Laptop', z: '  ' })
    expect(deviceNameOf(folder, ['x', 'x'])).toBe('Studio Mac')
    expect(deviceNameOf(folder, ['x', 'y'])).toBeUndefined()
    expect(deviceNameOf(folder, [])).toBeUndefined()
    expect(deviceNameOf(folder, ['z'])).toBeUndefined()
    expect(deviceNameOf(folder, ['gone'])).toBeUndefined()
  })
})
