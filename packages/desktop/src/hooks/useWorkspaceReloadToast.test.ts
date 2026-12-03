import { describe, expect, it } from 'vitest'
import type { NodeVersion, ReloadPlace, WorkspaceReload } from '@aleph/shared'
import { leftOutToastText, reloadToastActions, reloadToastText, reloadVersion } from './useWorkspaceReloadToast.js'

const v = (writer: NodeVersion['writer'], at: number, changed: number): NodeVersion => ({ commit: `${writer}${at}`, at, writer, changed, self: false, first: false })
const place = (blockId: string, rows: number): ReloadPlace => ({ blockId, label: blockId, ancestors: [], rows })
const reload = (places: ReloadPlace[], versioned = true): WorkspaceReload => ({ changed: [], headings: 1, conflicts: 0, places, at: 100_000, versioned })

describe('the version Show what changed opens', () => {
  it('is the reload’s own when it marks rows, as a script’s rows with ids do', () => {
    expect(reloadVersion([v('aleph', 101_000, 1), v('outside', 99_000, 2), v('aleph', 50_000, 3)], 100_000)).toBe(1)
  })

  it('is Aleph’s save after it when the rows came with no ids, which that save gives them', () => {
    expect(reloadVersion([v('aleph', 140_000, 4), v('aleph', 101_000, 1), v('outside', 99_000, 0), v('aleph', 50_000, 3)], 100_000)).toBe(1)
  })

  it('is the reload’s own when nothing since marks a row, and the newest with no reload found', () => {
    expect(reloadVersion([v('outside', 99_000, 0), v('aleph', 50_000, 3)], 100_000)).toBe(0)
    expect(reloadVersion([v('aleph', 10_000, 1)], 100_000)).toBe(0)
  })
})

describe('the reload toast’s action', () => {
  it('opens one place, lists several with their rows, and is none without a version or a place', () => {
    const opened: string[] = []
    const one = reloadToastActions(reload([place('item', 1)]), (p) => opened.push(p.blockId))
    expect(one.map((a) => [a.label, a.menu])).toEqual([['Show what changed', undefined]])
    one[0]!.run()
    expect(opened).toEqual(['item'])
    const several = reloadToastActions(reload([place('day', 2), place('item', 1)]), (p) => opened.push(p.blockId))
    expect(several[0]!.menu!.map((e) => [e.title, e.aside])).toEqual([['day', '2 rows'], ['item', '1 row']])
    several[0]!.menu![1]!.run()
    expect(opened).toEqual(['item', 'item'])
    expect(reloadToastActions(reload([place('item', 1)], false), () => {})).toEqual([])
    expect(reloadToastActions(reload([]), () => {})).toEqual([])
  })
})

describe('the reload toast’s words', () => {
  const counts = (headings: number, conflicts: number): WorkspaceReload => ({ ...reload([]), headings, conflicts })

  it('says how many headings changed, in the singular for one, and none when the whole folder was read again', () => {
    expect(reloadToastText(counts(0, 0))).toBe('Updated from the file')
    expect(reloadToastText(counts(1, 0))).toBe('Updated from the file: 1 heading')
    expect(reloadToastText(counts(4, 0))).toBe('Updated from the file: 4 headings')
  })

  it('adds how many were kept beside yours when there are conflicts', () => {
    expect(reloadToastText(counts(4, 2))).toBe('Updated from the file: 4 headings, 2 kept beside yours')
    expect(reloadToastText(counts(0, 1))).toBe('Updated from the file, 1 kept beside yours')
  })

  it('names up to three files left out, and two with a count past that', () => {
    expect(leftOutToastText(['a.org'])).toBe('Left out of the workspace: a.org')
    expect(leftOutToastText(['a.org', 'b.org', 'c.org'])).toBe('Left out of the workspace: a.org, b.org, c.org')
    expect(leftOutToastText(['a.org', 'b.org', 'c.org', 'd.org'])).toBe('Left out of the workspace: a.org, b.org and 2 more')
    expect(leftOutToastText(['a.org', 'b.org', 'c.org', 'd.org', 'e.org'])).toBe('Left out of the workspace: a.org, b.org and 3 more')
  })
})
