// New since you last looked (lib/new-results.ts, backlog #132): a result is new
// when it wasn't among the node's results at the end of its last look; the
// first look marks nothing, a node shown twice is one look, a look that ends
// before its results answer keeps nothing, and past MOST_SEEN results nothing
// is kept or marked.

import { beforeEach, describe, expect, it } from 'vitest'
import { beginLook, clearNewResult, endLook, isNewResult, keepAllLooks, MOST_SEEN, readSeen, showLook, subscribeLooks } from './new-results'

const NODE = 'search-node-1'

beforeEach(() => {
  localStorage.clear()
})

describe('new results', () => {
  it('marks nothing on the first look, then what joined since the last one', () => {
    beginLook(NODE)
    showLook(NODE, ['a', 'b'])
    expect(isNewResult(NODE, 'a')).toBe(false)
    endLook(NODE)
    expect(readSeen(NODE)).toEqual(new Set(['a', 'b']))

    beginLook(NODE)
    showLook(NODE, ['a', 'b', 'c'])
    expect(isNewResult(NODE, 'a')).toBe(false)
    expect(isNewResult(NODE, 'c')).toBe(true)
    // A row that joins during the look is new too.
    showLook(NODE, ['a', 'b', 'c', 'd'])
    expect(isNewResult(NODE, 'd')).toBe(true)
    endLook(NODE)
    // Once the look ends, nothing is marked until the next one.
    expect(isNewResult(NODE, 'c')).toBe(false)

    beginLook(NODE)
    showLook(NODE, ['a', 'b', 'c', 'd'])
    expect(isNewResult(NODE, 'c')).toBe(false)
    endLook(NODE)
  })

  it('reads a node shown in two places as one look, ended by the last place', () => {
    beginLook(NODE)
    showLook(NODE, ['a'])
    endLook(NODE)

    beginLook(NODE)
    beginLook(NODE)
    showLook(NODE, ['a', 'b'])
    endLook(NODE)
    expect(isNewResult(NODE, 'b')).toBe(true)
    // Kept as the results show, so a quit mid-look keeps them; the mark reads the set from the look's start.
    expect(readSeen(NODE)).toEqual(new Set(['a', 'b']))
    endLook(NODE)
    expect(readSeen(NODE)).toEqual(new Set(['a', 'b']))
  })

  it('keeps nothing for a look that ended before its results answered', () => {
    beginLook(NODE)
    showLook(NODE, ['a'])
    endLook(NODE)
    beginLook(NODE)
    endLook(NODE)
    expect(readSeen(NODE)).toEqual(new Set(['a']))
  })

  it('keeps every look in progress when the window goes', () => {
    beginLook(NODE)
    showLook(NODE, ['a', 'b'])
    keepAllLooks()
    expect(readSeen(NODE)).toEqual(new Set(['a', 'b']))
    endLook(NODE)
  })

  it('keeps and marks nothing past MOST_SEEN results', () => {
    const many = Array.from({ length: MOST_SEEN + 1 }, (_, i) => `r${String(i)}`)
    beginLook(NODE)
    showLook(NODE, ['a'])
    endLook(NODE)
    beginLook(NODE)
    showLook(NODE, many)
    expect(isNewResult(NODE, 'r1')).toBe(false)
    endLook(NODE)
    expect(readSeen(NODE)).toBeNull()
  })

  it('tells its listeners when what a row shows may have changed, and only then', () => {
    let calls = 0
    const stop = subscribeLooks(() => {
      calls += 1
    })
    beginLook(NODE)
    showLook(NODE, ['a'])
    showLook(NODE, ['a'])
    endLook(NODE)
    stop()
    expect(calls).toBe(3)
  })

  it('marks nothing for a row with no parent or no block', () => {
    expect(isNewResult(null, 'a')).toBe(false)
    expect(isNewResult(NODE, undefined)).toBe(false)
  })

  it('drops a new result’s mark when its row is clicked into or edited, and only that row’s (#132 item 3)', () => {
    beginLook(NODE)
    showLook(NODE, ['a', 'b'])
    endLook(NODE)
    beginLook(NODE)
    showLook(NODE, ['a', 'b', 'c', 'd'])
    clearNewResult(NODE, 'c')
    clearNewResult(NODE, 'a')
    clearNewResult('other-node', 'd')
    expect(isNewResult(NODE, 'c')).toBe(false)
    expect(isNewResult(NODE, 'd')).toBe(true)
    // Shown again in the same look, it stays clear.
    showLook(NODE, ['a', 'b', 'c'])
    expect(isNewResult(NODE, 'c')).toBe(false)
    endLook(NODE)
  })
})
