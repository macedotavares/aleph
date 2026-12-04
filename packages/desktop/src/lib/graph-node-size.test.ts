import { describe, expect, it } from 'vitest'
import { NODE_R_MAX, NODE_R_MIN, nodeRadiusFor } from './graph-node-size.js'

describe('a node’s size from its links', () => {
  it('adds the same step for each doubling of links, about 7px', () => {
    const step = (d: number) => nodeRadiusFor(2 * d + 1) - nodeRadiusFor(d)
    for (const d of [3, 20, 200, 2000]) expect(step(d)).toBeCloseTo(10 * Math.log(2), 0)
  })

  it('draws a large workspace’s nodes apart: nodes of 1, 24, 47 and 721 links', () => {
    expect(nodeRadiusFor(1)).toBeCloseTo(8.9, 1)
    expect(nodeRadiusFor(24)).toBeCloseTo(34.2, 1)
    expect(nodeRadiusFor(47)).toBeCloseTo(40.7, 1)
    expect(nodeRadiusFor(721)).toBeCloseTo(67.8, 1)
  })

  it('stays between its floor and its ceiling', () => {
    expect(nodeRadiusFor(0)).toBe(NODE_R_MIN)
    expect(nodeRadiusFor(-3)).toBe(NODE_R_MIN)
    expect(nodeRadiusFor(1_000_000)).toBe(NODE_R_MAX)
    expect(nodeRadiusFor(10_000)).toBeLessThan(NODE_R_MAX)
  })
})
