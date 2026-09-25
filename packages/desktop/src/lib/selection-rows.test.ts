import { describe, expect, it } from 'vitest'
import { rangeKeys } from './selection-rows.js'

const rows = (...keys: string[]) =>
  keys.map((k) => {
    const el = document.createElement('div')
    el.dataset.rowKey = k
    return el
  })

describe('rangeKeys', () => {
  const list = rows('a', 'b', 'c', 'd')

  it('takes every row between the two, inclusive, in order', () => {
    expect(rangeKeys(list, 'b', 'd')).toEqual(['b', 'c', 'd'])
  })

  it('works upward too', () => {
    expect(rangeKeys(list, 'd', 'b')).toEqual(['b', 'c', 'd'])
  })

  it('an anchor no longer on screen yields just the clicked row', () => {
    expect(rangeKeys(list, 'gone', 'c')).toEqual(['c'])
  })
})
