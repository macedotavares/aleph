// A shared node's versions, read from its document's changes (SN5): whose
// they are, where one ends, and what the document held at each.

import { describe, expect, it } from 'vitest'
import { versionRuns } from './versions.js'

const AT = Date.parse('2026-12-28T09:00:00Z')
const change = (peer: string, seconds: number, rows: string[], end = seconds + 1) => ({ peer, end, at: AT + seconds * 1000, rows })
const who = (peer: string): string => ({ a: 'ana', a2: 'ana', b: 'bea', m: 'mal' })[peer] ?? ''
const read = (runs: ReturnType<typeof versionRuns>) => runs.map((run) => [run.by.join('+'), [...run.rows].sort().join()])

describe('a shared node’s versions', () => {
  it('start with what was shared, and end with a pause of five minutes or another person', () => {
    const runs = versionRuns(
      [
        change('a', 0, ['one', 'two']),
        change('a', 1, []),
        change('a2', 60, ['one']),
        change('a2', 200, ['two']),
        change('b', 900, ['one']),
        change('b', 1300, ['one']),
      ],
      who,
    )
    expect(read(runs)).toEqual([
      ['ana', ''],
      ['ana', 'one,two'],
      ['bea', 'one'],
      ['bea', 'one'],
    ])
    expect(Object.fromEntries(runs.at(1)?.counters ?? [])).toEqual({ a: 2, a2: 201 })
  })

  it('are one of two people who type at once, and two of one after the other', () => {
    const together = [change('a', 0, ['one']), change('a2', 60, ['one']), change('b', 65, ['two']), change('a2', 70, ['one']), change('b', 80, ['two'])]
    expect(read(versionRuns(together, who))).toEqual([
      ['ana', ''],
      ['ana+bea', 'one,two'],
    ])
    // Someone who writes and stops keeps a version of their own, which leaves what stood before it to go back to.
    const after = [change('a', 0, ['one']), change('a2', 60, ['one']), change('m', 90, ['one', 'two']), change('a2', 200, ['two'])]
    expect(read(versionRuns(after, who))).toEqual([
      ['ana', ''],
      ['ana', 'one'],
      ['mal', 'one,two'],
      ['ana', 'two'],
    ])
  })

  it('keep apart what someone wrote offline, which comes later with its own earlier time', () => {
    const runs = versionRuns([change('a', 0, ['one']), change('a2', 9000, ['one']), change('a', 600, ['two']), change('a', 660, ['two'])], who)
    expect(read(runs)).toEqual([
      ['ana', ''],
      ['ana', 'one'],
      ['ana', 'two'],
    ])
    expect(runs.map((run) => (run.at - AT) / 1000)).toEqual([0, 9000, 660])
  })

  it('leave out a change of no row’s text, and keep where the document stood after it', () => {
    const runs = versionRuns([change('a', 0, ['one']), change('b', 100, []), change('b', 120, ['one'])], who)
    expect(read(runs)).toEqual([
      ['ana', ''],
      ['bea', 'one'],
    ])
    expect(Object.fromEntries(runs[0]?.counters ?? [])).toEqual({ a: 1, b: 101 })
  })
})
