import { describe, expect, it, vi } from 'vitest'
import { commitOnEnter } from './commit-on-enter'

function press(key: string) {
  const input = { blur: vi.fn() }
  const e = { key, preventDefault: vi.fn(), stopPropagation: vi.fn(), currentTarget: input }
  return { e, input }
}

describe('commitOnEnter', () => {
  it('commits and leaves the field on Enter, and keeps the key from the row', () => {
    const commit = vi.fn()
    const { e, input } = press('Enter')
    commitOnEnter(commit)(e)
    expect(commit).toHaveBeenCalledOnce()
    expect(input.blur).toHaveBeenCalledOnce()
    expect(e.preventDefault).toHaveBeenCalledOnce()
    expect(e.stopPropagation).toHaveBeenCalledOnce()
  })

  it('only keeps any other key from the row', () => {
    const commit = vi.fn()
    const { e, input } = press('a')
    commitOnEnter(commit)(e)
    expect(commit).not.toHaveBeenCalled()
    expect(input.blur).not.toHaveBeenCalled()
    expect(e.stopPropagation).toHaveBeenCalledOnce()
  })
})
