import { describe, expect, it, vi } from 'vitest'
import { stepSelection } from './keys'

function step(key: string, from: number, count: number) {
  let index = from
  const e = { key, preventDefault: vi.fn() }
  const taken = stepSelection(
    e,
    (f) => {
      index = f(index)
    },
    count,
  )
  return { taken, index, e }
}

describe('stepSelection', () => {
  it('steps down to the last result and stops there', () => {
    expect(step('ArrowDown', -1, 3).index).toBe(0)
    expect(step('ArrowDown', 1, 3).index).toBe(2)
    expect(step('ArrowDown', 2, 3).index).toBe(2)
  })

  it('steps up to the Create row, -1, and stops there', () => {
    expect(step('ArrowUp', 1, 3).index).toBe(0)
    expect(step('ArrowUp', 0, 3).index).toBe(-1)
    expect(step('ArrowUp', -1, 3).index).toBe(-1)
  })

  it('takes the arrow keys and leaves every other key alone', () => {
    const arrow = step('ArrowDown', 0, 3)
    expect(arrow.taken).toBe(true)
    expect(arrow.e.preventDefault).toHaveBeenCalledOnce()
    const other = step('Enter', 0, 3)
    expect(other.taken).toBe(false)
    expect(other.index).toBe(0)
    expect(other.e.preventDefault).not.toHaveBeenCalled()
  })
})
