import { describe, expect, it } from 'vitest'
import type { FieldSetBy, PrimitiveType } from '../types/block.js'
import type { FormulaCellKind, FormulaFitNode, FormulaSlotShape } from '../types/formula.js'
import { FILE_FORMULA_OPTIONS } from './canonical.js'
import { fieldCellKind, fitAs, wordCandidates } from './fit.js'
import { formulaSlotAt } from './slot.js'

// The plan's node table (docs/plans/fx3-picking-and-pointing.md 2.2), one
// row a cell kind. Each place holds three marks: a node with no rows, a node
// with 3 rows, a search node with none. L fits as a link, S as SUM(node),
// - not at all.
const PLACES: Array<[string, FormulaSlotShape]> = [
  ['value number', { shape: 'value', takes: 'number' }],
  ['value test', { shape: 'value', takes: 'test' }],
  ['value any', { shape: 'value', takes: 'any' }],
  ['list any', { shape: 'list', takes: 'any' }],
  ['either number', { shape: 'either', takes: 'number' }],
  ['either test', { shape: 'either', takes: 'test' }],
  ['either any', { shape: 'either', takes: 'any' }],
]

// Places, in order: value number, value test, value any, list any, either
// number, either test, either any.
const TABLE: Record<FormulaCellKind, string> = {
  number: 'LLL LLL LLL -LL LLL LLL LLL',
  date: 'LLL --- LLL -LL LLL -LL LLL',
  boolean: '-SS LLL LLL -LL -LL LLL LLL',
  text: '-SS --- LLL -LL -LL -LL LLL',
  empty: '-SS --- LLL -LL -LL -LL LLL',
  formula: 'LLL LLL LLL -LL LLL LLL LLL',
  link: '--- --- LLL --- --- --- LLL',
}

const MARK = { L: 'link', S: 'sum', '-': null } as const

const cases = Object.entries(TABLE).flatMap(([cell, marks]) => {
  const groups = marks.split(/\s+/u)
  return PLACES.flatMap(([place, slot], p) => {
    const group = groups[p] ?? ''
    const nodes: Array<[string, FormulaFitNode]> = [
      ['no rows', { cell: cell as FormulaCellKind, rows: 0, search: false }],
      ['3 rows', { cell: cell as FormulaCellKind, rows: 3, search: false }],
      ['a search node', { cell: cell as FormulaCellKind, rows: 0, search: true }],
    ]
    return nodes.map(([what, node], i) => ({ name: `${cell}, ${what}, in ${place}`, node, slot, want: MARK[group[i] as keyof typeof MARK] }))
  })
})

describe('fitAs', () => {
  it('holds a mark for every cell kind and place', () => {
    expect(cases).toHaveLength(7 * 7 * 3)
    for (const c of cases) expect(c.want, c.name).not.toBeUndefined()
  })

  it.each(cases)('$name', ({ node, slot, want }) => {
    expect(fitAs(node, slot)).toBe(want)
  })

  it('gives a tag where a list is taken, carriers or none, and never where a value is (FX4 2.15)', () => {
    for (const rows of [0, 12]) {
      const tag: FormulaFitNode = { cell: 'text', rows, search: false, tag: true }
      for (const takes of ['number', 'test', 'any'] as const) {
        expect(fitAs(tag, { shape: 'list', takes })).toBe('link')
        expect(fitAs(tag, { shape: 'either', takes })).toBe('link')
        expect(fitAs(tag, { shape: 'value', takes })).toBeNull()
      }
    }
  })

  it('gives a property read on each node, [@…], where a value is taken, by what its type yields, and never where a list is (backlog #1556)', () => {
    const field = (type: PrimitiveType, setBy: FieldSetBy | null = null): FormulaFitNode => ({
      cell: fieldCellKind(type, setBy),
      rows: 0,
      search: false,
      field: true,
    })
    const fits = (node: FormulaFitNode) => PLACES.map(([, slot]) => fitAs(node, slot) ?? '-').join(' ')
    // Places, in order: value number, value test, value any, list any, either number, either test, either any.
    expect(fits(field('number'))).toBe('field field field - field field field')
    expect(fits(field('free'))).toBe('- - field - - - field')
    expect(fits(field('date'))).toBe('field - field - field - field')
    expect(fits(field('boolean'))).toBe('- field field - - field field')
    // Set by a formula, it fits every number and test place, as a formula does; set by Created, it is a date.
    expect(fits(field('free', 'formula'))).toBe('field field field - field field field')
    expect(fits(field('free', 'created'))).toBe(fits(field('date')))
  })
})

const names = (word: string, slot: FormulaSlotShape | null): string[] => wordCandidates(word, slot).map((c) => c.name)

describe('wordCandidates', () => {
  it('gives the functions that yield a number in a number place, and those that give a list where a list may stand (FX6)', () => {
    expect(names('S', { shape: 'either', takes: 'number' })).toEqual(['SEARCH', 'SORT', 'SORTBY', 'SUM', 'SUMIF', 'SIBLINGS'])
    expect(names('S', { shape: 'value', takes: 'number' })).toEqual(['SEARCH', 'SUM', 'SUMIF'])
  })

  it('gives words after functions, each group in alphabetical order', () => {
    expect(names('A', { shape: 'either', takes: 'number' })).toEqual(['ABS', 'ANCESTOR', 'AVERAGE', 'ABOVE', 'ANCESTORS'])
  })

  it('puts the name the caret stands in first, then the names that start with the letters before it (backlog #1998)', () => {
    const value = { shape: 'value', takes: 'number' } as const
    const whole = (typed: string, standing: string) => wordCandidates(typed, value, false, standing).map((c) => c.name)
    // =SU|M( : SUM, then the rest of what SU starts, in their order.
    expect(whole('SU', 'SUM')).toEqual(['SUM', 'SUMIF'])
    expect(whole('S', 'SUM')).toEqual(['SUM', 'SEARCH', 'SUMIF'])
    // A word that names nothing whole, or nothing that fits here, leaves the order as the letters before the caret give it.
    expect(whole('S', 'SUMX')).toEqual(names('S', value))
    expect(whole('S', 'SORT')).toEqual(names('S', value))
    expect(whole('su', 'sumif')).toEqual(['SUMIF', 'SUM'])
  })

  it('leaves out a function giving a test in a number place', () => {
    expect(names('A', { shape: 'either', takes: 'number' })).not.toContain('AND')
  })

  it('gives TRUE and no TODAY in a test place', () => {
    expect(names('T', { shape: 'value', takes: 'test' })).toEqual(['TRUE'])
  })

  it('gives TODAY and no TRUE in a number place', () => {
    expect(names('T', { shape: 'value', takes: 'number' })).toEqual(['TODAY'])
  })

  it('gives the lists alone in a list place: the words, ANCESTOR, and since FX6 the list functions, LET and the graph functions', () => {
    expect(wordCandidates('', { shape: 'list', takes: 'any' })).toEqual([
      { kind: 'function', name: 'ANCESTOR' },
      { kind: 'function', name: 'DESCENDANTS' },
      { kind: 'function', name: 'FILTER' },
      { kind: 'function', name: 'LET' },
      { kind: 'function', name: 'LINKS' },
      { kind: 'function', name: 'PLACES' },
      { kind: 'function', name: 'REFS' },
      { kind: 'function', name: 'REGEXALL' },
      { kind: 'function', name: 'SORT' },
      { kind: 'function', name: 'SORTBY' },
      { kind: 'function', name: 'TEXTSPLIT' },
      { kind: 'function', name: 'UNIQUE' },
      { kind: 'word', name: 'ABOVE' },
      { kind: 'word', name: 'ANCESTORS' },
      { kind: 'word', name: 'CHILDREN' },
      { kind: 'word', name: 'SIBLINGS' },
      { kind: 'word', name: 'PARENT' },
    ])
  })

  it('gives the lists, TRUE and FALSE in an either place that takes a test, and no TODAY', () => {
    const all = names('', { shape: 'either', takes: 'test' })
    expect(all).toHaveLength(32 + 7)
    expect(all.slice(32)).toEqual(['ABOVE', 'ANCESTORS', 'CHILDREN', 'SIBLINGS', 'PARENT', 'FALSE', 'TRUE'])
    expect(all).not.toContain('TODAY')
  })

  it('gives everything but THIS in an any place, the words that stand for a list among them, as the functions that give one are (#1747)', () => {
    const all = names('', { shape: 'value', takes: 'any' })
    expect(all).toHaveLength(50 + 7)
    expect(all.slice(50)).toEqual(['ABOVE', 'ANCESTORS', 'CHILDREN', 'SIBLINGS', 'PARENT', 'FALSE', 'TRUE'])
    expect(all).toContain('ANCESTOR')
    expect(all).toContain('FILTER')
    expect(names('TH', { shape: 'value', takes: 'any' })).toEqual([])
  })

  it('gives the list words at a formula’s start, where its value may be a list (#1747)', () => {
    const at = (text: string) => formulaSlotAt(text, text.length, FILE_FORMULA_OPTIONS).slot
    expect(names('SIB', at('=SIB'))).toEqual(['SIBLINGS'])
    expect(names('ANCESTOR', at('=ANCESTOR'))).toEqual(['ANCESTOR', 'ANCESTORS'])
    // Where a number is taken, as after an operator, a list word stays out.
    expect(names('SIB', at('=1+SIB'))).toEqual([])
  })

  it('gives SIBLINGS and ANCESTORS where CHILDREN fits, and nowhere else (FX6, D9)', () => {
    const every: FormulaSlotShape[] = [
      ...PLACES.map(([, slot]) => slot),
      { shape: 'value', takes: 'level' },
      { shape: 'node', takes: 'any' },
      { shape: 'field', takes: 'any' },
    ]
    for (const slot of every) {
      const given = names('', slot)
      const children = given.includes('CHILDREN')
      expect(given.includes('SIBLINGS'), JSON.stringify(slot)).toBe(children)
      expect(given.includes('ANCESTORS'), JSON.stringify(slot)).toBe(children)
    }
    expect(names('SI', { shape: 'list', takes: 'any' })).toEqual(['SIBLINGS'])
    // The function and the word named alike: the one typed whole comes first.
    expect(names('ANCESTOR', { shape: 'either', takes: 'any' })).toEqual(['ANCESTOR', 'ANCESTORS'])
    expect(names('ancestors', { shape: 'either', takes: 'any' })).toEqual(['ANCESTORS'])
  })

  it('gives PARENT and ANCESTOR in every place, since each stands where a link stands (#1576)', () => {
    for (const [, slot] of PLACES) expect(names('', slot)).toEqual(expect.arrayContaining(['PARENT', 'ANCESTOR']))
    expect(names('PA', { shape: 'value', takes: 'number' })).toEqual(['PARENT'])
  })

  it('gives a list function where a list or either is taken, and where one value of any kind is (FX6)', () => {
    const lists = ['DESCENDANTS', 'FILTER', 'LINKS', 'PLACES', 'REFS', 'SORT', 'SORTBY', 'UNIQUE']
    for (const [place, slot] of PLACES) {
      const fits = slot.shape !== 'value' || slot.takes === 'any'
      const given = names('', slot).filter((name) => lists.includes(name))
      expect(given, place).toEqual(fits ? lists : [])
    }
    expect(names('', { shape: 'value', takes: 'level' })).not.toContain('SORT')
  })

  it('gives LET in every place, since it stands where its calculation would (FX6)', () => {
    for (const [, slot] of PLACES) expect(names('L', slot)).toContain('LET')
    expect(names('LET', { shape: 'list', takes: 'any' })).toEqual(['LET'])
  })

  it('gives ANCESTOR, PARENT and THIS alone where a node is taken, and nothing where a property’s name is (FX6, D10, D11)', () => {
    expect(names('', { shape: 'node', takes: 'any' })).toEqual(['ANCESTOR', 'PARENT', 'THIS'])
    expect(wordCandidates('th', { shape: 'node', takes: 'any' })).toEqual([{ kind: 'word', name: 'THIS' }])
    expect(names('', { shape: 'field', takes: 'any' })).toEqual([])
  })

  it('takes any node by its link where a node is taken, a tag among them, and none where a property’s name is (FX6, D10, D11)', () => {
    const node = { shape: 'node', takes: 'any' } as const
    const field = { shape: 'field', takes: 'any' } as const
    const kinds: FormulaCellKind[] = ['number', 'date', 'boolean', 'text', 'empty', 'formula', 'link']
    for (const cell of kinds) {
      for (const rows of [0, 3]) {
        expect(fitAs({ cell, rows, search: false }, node), cell).toBe('link')
        expect(fitAs({ cell, rows, search: false }, field), cell).toBeNull()
      }
    }
    expect(fitAs({ cell: 'text', rows: 0, search: true }, node)).toBe('link')
    expect(fitAs({ cell: 'text', rows: 2, search: false, tag: true }, node)).toBe('link')
    expect(fitAs({ cell: 'text', rows: 2, search: false, tag: true }, field)).toBeNull()
    // A property read on each node, `[@link]`, is a value: no node, and no property's name.
    expect(fitAs({ cell: 'number', rows: 0, search: false, field: true }, node)).toBeNull()
    expect(fitAs({ cell: 'number', rows: 0, search: false, field: true }, field)).toBeNull()
  })

  it('takes numbers, formulas and tags in ANCESTOR’s argument (#1576)', () => {
    const level = { shape: 'value', takes: 'level' } as const
    expect(fitAs({ cell: 'number', rows: 0, search: false }, level)).toBe('link')
    expect(fitAs({ cell: 'formula', rows: 0, search: false }, level)).toBe('link')
    expect(fitAs({ cell: 'text', rows: 3, search: false }, level)).toBeNull()
    expect(fitAs({ cell: 'date', rows: 0, search: false }, level)).toBeNull()
    expect(fitAs({ cell: 'text', rows: 4, search: false, tag: true }, level)).toBe('link')
    expect(fitAs({ cell: 'text', rows: 4, search: false, tag: true }, { shape: 'value', takes: 'number' })).toBeNull()
  })

  it('gives THIS nowhere but where a node is taken', () => {
    for (const [, slot] of PLACES) expect(names('', slot)).not.toContain('THIS')
    expect(names('', { shape: 'value', takes: 'level' })).not.toContain('THIS')
  })

  it('sorts an exact name first', () => {
    expect(names('SUM', { shape: 'either', takes: 'number' })).toEqual(['SUM', 'SUMIF'])
    expect(names('if', { shape: 'value', takes: 'any' })).toEqual(['IF', 'IFERROR'])
    expect(names('ABOVE', { shape: 'either', takes: 'any' })).toEqual(['ABOVE'])
  })

  it('matches a name’s start, case aside', () => {
    expect(names('cou', { shape: 'value', takes: 'any' })).toEqual(['COUNT', 'COUNTA', 'COUNTIF'])
    expect(names('UM', { shape: 'value', takes: 'any' })).toEqual([])
  })

  it('gives nothing where no place is open', () => {
    expect(wordCandidates('S', null)).toEqual([])
  })

  it('offers a tag’s text formula only what it reads: THIS where a value is taken, no list, PARENT or function beyond the row (backlog #31)', () => {
    const any: FormulaSlotShape = { shape: 'value', takes: 'any' }
    const title = (word: string, slot: FormulaSlotShape) => wordCandidates(word, slot, true).map((c) => c.name)
    expect(title('TH', any)).toEqual(['THIS'])
    expect(title('TH', { shape: 'value', takes: 'number' })).toEqual([])
    expect(title('PAR', any)).toEqual([])
    expect(title('CHI', { shape: 'list', takes: 'any' })).toEqual([])
    expect(title('REF', any)).toEqual([])
    expect(title('TOD', any)).toEqual([])
    expect(title('ANC', any)).toEqual([])
    expect(title('TEXTJ', any)).toEqual(['TEXTJOIN'])
    expect(names('REF', any)).toEqual(['REFS'])
  })
})
