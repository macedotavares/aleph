// The reads of the nodes above THIS a parse holds with what is written in it
// (#1576, step 3): a computed column reads these for its batch at once.

import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import { parseFormula } from './parse.js'
import { ancestorReadsOf } from './tree.js'

const DOT = { decimalMark: '.', separator: ',' } as const
const readsOf = (text: string) => {
  const body = parseFormula(text, DOT)?.body
  return body === null || body === undefined ? null : ancestorReadsOf(body)
}

describe('ancestorReadsOf', () => {
  it('names PARENT, a written count and a link once each, wherever they stand', () => {
    const tag = formatOrgLink('t1', 'meeting')
    expect(readsOf(`=PARENT[@${formatOrgLink('p', 'Price')}]+ANCESTOR(2)*SUM(ANCESTOR(${tag})[${formatOrgLink('p', 'Price')}])+ANCESTOR(1)`)).toEqual([
      { levels: 1 },
      { levels: 2 },
      { tag: 't1' },
    ])
  })

  it('finds them in LET’s values and calculation, and in a call a property follows (FX6)', () => {
    const price = formatOrgLink('p', 'Price')
    expect(readsOf(`=LET(up; ANCESTOR(2); r; FILTER(CHILDREN; CHILDREN > PARENT)[${price}]; SUM(r) + up[@${price}])`)).toEqual([{ levels: 2 }, { levels: 1 }])
    expect(readsOf(`=SORT(ANCESTOR(3))[${price}]`)).toEqual([{ levels: 3 }])
  })

  it('names SIBLINGS as PARENT, since it reads the parent’s rows (FX6, D9)', () => {
    expect(readsOf('=SUM(SIBLINGS)')).toEqual([{ levels: 1 }])
    expect(readsOf(`=SUM(SIBLINGS[${formatOrgLink('p', 'Price')}])+PARENT`)).toEqual([{ levels: 1 }])
    expect(readsOf('=COUNT(ANCESTORS)+COUNT(REFS(THIS))')).toEqual([])
  })

  it('leaves a count worked out, or one that is no whole level, to the evaluation', () => {
    expect(readsOf('=ANCESTOR(1+1)')).toEqual([])
    expect(readsOf('=ANCESTOR(0)+ANCESTOR(1.5)')).toEqual([])
    expect(readsOf('=1+2')).toEqual([])
  })
})
