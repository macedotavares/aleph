// The reads of the nodes above THIS a parse holds with what is written in it
// (#1576, step 3): a computed column reads these for its batch at once. And
// the lists a parse reads from the graph with THIS (FX6 step 9, D22), which
// a computed column's rows read when asked.

import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import { parseFormula } from './parse.js'
import { ancestorReadsOf, graphReadsOf } from './tree.js'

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

describe('graphReadsOf', () => {
  const graphOf = (text: string) => {
    const body = parseFormula(text, DOT)?.body
    return body === null || body === undefined ? null : graphReadsOf(body)
  }
  const hours = formatOrgLink('h', 'Hours')
  const shed = formatOrgLink('n1', 'Shed')

  it('names each kind of list read with THIS once, wherever the call stands', () => {
    expect(graphOf('=COUNT(REFS(THIS))')).toEqual(['refs'])
    expect(graphOf(`=SUM(REFS(THIS)[${hours}])+COUNTA(REFS(THIS; [${hours}]))`)).toEqual(['refs'])
    expect(graphOf(`=SUM(FILTER(DESCENDANTS(THIS); DESCENDANTS(THIS)[${hours}] > 2))-COUNTA(LINKS(THIS))*COUNTA(PLACES(THIS))%`)).toEqual([
      'descendants',
      'links',
      'places',
    ])
  })

  it('leaves out a list read with any other node, and the words that read no list from the graph with THIS', () => {
    expect(graphOf(`=COUNTA(REFS(PARENT))+COUNTA(REFS(${shed}))+COUNTA(LINKS(ANCESTOR(2)))`)).toEqual([])
    expect(graphOf('=COUNTA(ANCESTORS)+SUM(SIBLINGS)+SUM(CHILDREN)+THIS')).toEqual([])
    expect(graphOf('=1+2')).toEqual([])
  })

  it('follows a name LET binds to THIS, from the next pair on, and no name bound to anything else', () => {
    expect(graphOf('=LET(me; THIS; COUNTA(REFS(me)))')).toEqual(['refs'])
    expect(graphOf('=LET(me; THIS; same; me; COUNTA(LINKS(same)))')).toEqual(['links'])
    expect(graphOf('=LET(up; PARENT; COUNTA(REFS(up)))')).toEqual([])
    // A name stands for its value only after its own pair.
    expect(graphOf(`=LET(r; REFS(THIS); SUM(r[${hours}]))`)).toEqual(['refs'])
    expect(graphOf('=LET(me; PARENT; LET(me; THIS; COUNTA(PLACES(me))) + COUNTA(DESCENDANTS(me)))')).toEqual(['places'])
  })
})
