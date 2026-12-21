// The reads of the nodes above THIS a parse holds with what is written in it
// (#1576, step 3): a computed column reads these for its batch at once. And
// the lists a parse reads from the graph with THIS (FX6 step 9, D22), which
// a computed column's rows read when asked.

import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import { parseFormula } from './parse.js'
import { ancestorReadsOf, graphReadsOf, titleReadProblem } from './tree.js'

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

describe('titleReadProblem (backlog #31, D2)', () => {
  const field = (id: string): string => `[@${formatOrgLink(id, id)}]`
  const problem = (text: string) => {
    const body = parseFormula(text, DOT)?.body
    if (body === null || body === undefined) throw new Error(`no formula: ${text}`)
    return titleReadProblem(body)
  }

  it('lets a formula read its own row: THIS, its own properties, plain values', () => {
    for (const text of [
      '=THIS',
      `=TEXTJOIN(" — "; TRUE; THIS; TEXTJOIN(", "; TRUE; ${field('who')}); TEXT(${field('when')}; "d mmm"))`,
      `=THIS[${formatOrgLink('who', 'who')}] & UPPER(THIS)`,
      `=LET(r; THIS; n; ${field('n')} * 2; r[@${formatOrgLink('who', 'who')}] & n)`,
      '=IF(LEN(THIS) > 3; LEFT(THIS; 3) & "…"; THIS)',
      '="Meeting " & 1 + 2%',
      `=SORT(TEXTSPLIT(${field('tags')}; ","))`,
    ]) {
      expect(problem(text), text).toBeNull()
    }
  })

  it.each([
    ['=PARENT', { kind: 'word', word: 'PARENT' }],
    ['=COUNTA(CHILDREN)', { kind: 'word', word: 'CHILDREN' }],
    ['=SUM(ABOVE)', { kind: 'word', word: 'ABOVE' }],
    ['=COUNTA(SIBLINGS)', { kind: 'word', word: 'SIBLINGS' }],
    ['=COUNTA(ANCESTORS)', { kind: 'word', word: 'ANCESTORS' }],
    ['=ANCESTOR(2)', { kind: 'function', name: 'ANCESTOR' }],
    ['=COUNTA(REFS(THIS))', { kind: 'function', name: 'REFS' }],
    ['=COUNTA(LINKS(THIS))', { kind: 'function', name: 'LINKS' }],
    ['=COUNTA(PLACES(THIS))', { kind: 'function', name: 'PLACES' }],
    ['=COUNTA(DESCENDANTS(THIS))', { kind: 'function', name: 'DESCENDANTS' }],
    ['=TEXT(DAYOF(THIS); "d mmm")', { kind: 'function', name: 'DAYOF' }],
    ['=THIS & " · " & TEXT(TODAY(); "d mmm")', { kind: 'function', name: 'TODAY' }],
    [`=THIS & ${formatOrgLink('x', 'Rent')}`, { kind: 'link' }],
    [`=${formatOrgLink('x', 'Acme')}[@${formatOrgLink('city', 'city')}]`, { kind: 'link' }],
    [`=SORT(${field('who')})[${formatOrgLink('city', 'city')}]`, { kind: 'property' }],
    [`=LET(c; ${formatOrgLink('x', 'Acme')}; c[@${formatOrgLink('city', 'city')}])`, { kind: 'link' }],
    [`=THIS & PARENT[@${formatOrgLink('city', 'city')}]`, { kind: 'word', word: 'PARENT' }],
  ] as const)('refuses %s', (text, read) => {
    expect(problem(text)).toEqual(read)
  })

  it('names the first refused read in reading order', () => {
    expect(problem('=TODAY() & PARENT')).toEqual({ kind: 'function', name: 'TODAY' })
    expect(problem('=PARENT & TODAY()')).toEqual({ kind: 'word', word: 'PARENT' })
  })
})
