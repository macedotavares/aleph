import { describe, expect, it } from 'vitest'
import { edgeColumns } from './held-graph'

describe('edgeColumns', () => {
  it('splits source, target pairs into two columns, in order', () => {
    const { source, target } = edgeColumns([0, 1, 2, 3, 1, 3])
    expect([...source]).toEqual([0, 2, 1])
    expect([...target]).toEqual([1, 3, 3])
  })

  it('gives empty columns for no edges', () => {
    const { source, target } = edgeColumns([])
    expect(source.length).toBe(0)
    expect(target.length).toBe(0)
  })
})
