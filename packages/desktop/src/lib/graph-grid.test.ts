import { describe, expect, it } from 'vitest'
import { buildGrid, visitNear } from './graph-grid.js'
import { present } from '@aleph/shared'

describe('buildGrid', () => {
  it('files every node once, in ascending order within its cell', () => {
    const x = [0, 5, 12, 12, 30, -7]
    const y = [0, 5, 3, 25, 30, -7]
    const grid = buildGrid(x, y, 6, 10)
    expect([...grid.members].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5])
    for (let c = 0; c < grid.cols * grid.rows; c++) {
      const cell = [...grid.members.slice(grid.starts[c], grid.starts[c + 1])]
      expect(cell).toEqual([...cell].sort((a, b) => a - b))
      for (const i of cell) {
        expect(Math.floor(present(x[i]) / grid.cell) - grid.ix0 + (Math.floor(present(y[i]) / grid.cell) - grid.iy0) * grid.cols).toBe(c)
      }
    }
  })

  it('widens its cells for a place far from the rest', () => {
    const grid = buildGrid([0, 1, 2, 1e7], [0, 1, 2, 1e7], 4, 1)
    expect(grid.cols * grid.rows).toBeLessThanOrEqual(4 * 4 + 1024)
    expect(grid.cell).toBeGreaterThan(1)
  })

  it('reads the nodes within reach of a point', () => {
    const x = [0, 9, 50, 100]
    const y = [0, 0, 0, 100]
    const grid = buildGrid(x, y, 4, 10)
    const near: number[] = []
    visitNear(grid, 0, 0, 10, i => near.push(i))
    expect(near.sort()).toEqual([0, 1])
  })
})
