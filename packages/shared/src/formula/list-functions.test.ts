// The list functions and LET (FX6, docs/plans/fx6-nodes-and-lists.md step 2,
// D6 to D8, D12).
//
// The first tables hold, by hand, what LibreOffice 24.8 answers, read from its
// documentation: the Mac has no LibreOffice, so the cloud's `pnpm oracle`
// confirms or corrects each (plan §14, D32). Every formula there is written as
// the oracle will hold it, one cell an entry: a list wrapped in an aggregate
// or in TEXTJOIN, `@L8` a list of the corpus (`oracle/corpus.ts`), a range in
// LibreOffice and a node whose rows are its items here. `MORE_LISTS` are the
// lists these entries add to the corpus. Where Aleph differs on purpose the
// row gives Aleph's answer and says why, as a corpus entry does.
//
// Two rules shape them. A link where one value is taken is its node's value
// (D5), so a list compared item by item stands there through a call:
// `UNIQUE(@L8) > 15`, for a list holding every item once. And a list of nodes
// holds each node once whatever its value (D12, D14), so UNIQUE by value is
// asked of plain values: `SORTBY(@L10; @L4) * 1`, the list as it stands (L4
// rises), each item worked out.
//
// The rest holds Aleph's own rules: nodes stay nodes, a property read on a
// list, what a name LET binds stands for, and what each evaluation reads.

import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import type { FormulaValue } from '../types/formula.js'
import { evaluateText, type FormulaEvaluated } from './evaluate.js'
import { ORACLE_LISTS, type OracleCell } from './oracle/corpus.js'
import { DOT, testWorld, type TestNode, type TestWorldSpec, type WorldCounts } from './test-world.js'

const L = (id: string): string => formatOrgLink(id, id)

function show(v: FormulaValue): string {
  switch (v.kind) {
    case 'number':
      return String(v.value)
    case 'text':
      return JSON.stringify(v.value)
    case 'boolean':
      return v.value ? 'TRUE' : 'FALSE'
    case 'date':
      return v.day
    case 'error':
      return `${v.code} ${v.why}`
    case 'empty':
      return 'empty'
  }
}

/** A result as a short string: one value as `show` writes it, a list as its kind and every item. */
function shown(result: FormulaEvaluated): string {
  if (result.value.kind !== 'list') return show(result.value)
  const list = result.list
  if (list === null) throw new Error('a list result with no list')
  return `${result.value.of} [${Array.from({ length: list.length }, (_, i) => show(list.value(i))).join(', ')}]`
}

function run(formula: string, spec: TestWorldSpec, counts?: WorldCounts): FormulaEvaluated {
  const result = evaluateText(formula, testWorld(spec, DOT, counts), DOT)
  if (result === null) throw new Error('no formula')
  return result
}

/** A formula's result read a row at a time and as columns at once, which must agree. */
function both(formula: string, spec: TestWorldSpec): string {
  const one = shown(run(formula, spec))
  expect(shown(run(formula, { ...spec, across: true })), formula).toBe(one)
  return one
}

/** The lists these entries add to the corpus's. */
const MORE_LISTS: Readonly<Record<string, readonly OracleCell[]>> = {
  /** Numbers, some more than once. */
  L10: [3, 1, 2, 3, 1, 5],
  /** Words that differ by case alone. */
  L11: ['pear', 'Fig', 'apple', 'fig', 'Pear', 'kiwi'],
  /** Groups, for a sort by two lists. */
  L12: ['b', 'a', 'b', 'a', 'c', 'a'],
  /** Amounts beside L12, one each. */
  L13: [2, 9, 1, 4, 7, 4],
}

/** The corpus's lists as the oracle's test makes them: a list a node of plain text holding a row an item. */
function corpusWorld(): TestWorldSpec {
  const nodes: Record<string, TestNode> = {}
  for (const [name, items] of Object.entries({ ...ORACLE_LISTS, ...MORE_LISTS })) {
    nodes[name] = { value: name, rows: items.map((_, i) => `${name}.${i}`) }
    items.forEach((cell, i) => {
      if (typeof cell === 'number' || typeof cell === 'string') nodes[`${name}.${i}`] = { value: cell }
      else if (typeof cell === 'boolean') nodes[`${name}.${i}`] = { value: { kind: 'boolean', value: cell } }
      else nodes[`${name}.${i}`] = {}
    })
  }
  return { self: 'formula', nodes }
}

/** A corpus formula in Aleph's syntax, as the oracle's test writes it: each `@L8` a link. */
const aleph = (formula: string): string => formula.replace(/@(L\d+)/gu, (_, name: string) => L(name))

/** An entry as the corpus will hold it: the formula, and LibreOffice's answer; or Aleph's own and why it differs. */
type Entry = readonly [formula: string, answer: string, why?: string]

/** Each entry's answer, as Aleph gives it; `differs`: the entries are Aleph's own answers, and each says why. */
function holds(entries: readonly Entry[], differs = false): void {
  it.each(entries.map(([formula, answer]) => [formula, answer] as const))('%s is %s', (formula, answer) => {
    expect(both(aleph(formula), corpusWorld())).toBe(answer)
  })

  it(differs ? 'says why each differs' : 'holds LibreOffice’s answers alone', () => {
    for (const [formula, , why] of entries) expect(why !== undefined, formula).toBe(differs)
  })
}

const EMPTY_IS_A_LIST = 'an empty list is a list in Aleph'
const LINK_IS_A_VALUE = 'a link where one value is taken is its node’s value in Aleph, so the test is one value'
const ONE_COLUMN = 'a list has one column in Aleph'
const NODES_ONCE = 'a list of nodes holds each node once in Aleph, whatever its value'

describe('FILTER, as LibreOffice 24.8 answers', () => {
  holds([
    ['=LET(r; UNIQUE(@L8); SUM(FILTER(r; r>15)))', '81'],
    ['=LET(r; UNIQUE(@L8); COUNT(FILTER(r; r>15)))', '3'],
    ['=TEXTJOIN("|"; FALSE; FILTER(@L3; UNIQUE(@L4)>=40))', '"a*|ab|Bread"'],
    ['=LET(r; UNIQUE(@L8); TEXTJOIN("|"; FALSE; FILTER(r; (r>5)*(r<20))))', '"8|15|16"'],
    ['=LET(r; UNIQUE(@L8); SUM(FILTER(r; r>40; 0)))', '42'],
    // Nothing passing, with a fallback: the fallback.
    ['=LET(r; UNIQUE(@L8); FILTER(r; r>100; "none"))', '"none"'],
    ['=LET(r; UNIQUE(@L8); FILTER(r; r>100; 0)+1)', '1'],
    // A test of another length than the list.
    ['=SUM(FILTER(@L8; UNIQUE(@L9)>1))', '#VALUE! lists-differ'],
  ])
})

describe('FILTER, where Aleph differs on purpose', () => {
  holds(
    [
      // Nothing passing, with no fallback: LibreOffice gives an error (D6).
      ['=LET(r; UNIQUE(@L8); SUM(FILTER(r; r>100)))', '0', EMPTY_IS_A_LIST],
      ['=LET(r; UNIQUE(@L8); COUNT(FILTER(r; r>100)))', '0', EMPTY_IS_A_LIST],
      // LibreOffice compares the range item by item and answers 81 (D5).
      ['=SUM(FILTER(@L8; @L8>15))', '#VALUE! lists-differ', LINK_IS_A_VALUE],
    ],
    true,
  )
})

describe('SORT, as LibreOffice 24.8 answers', () => {
  holds([
    ['=TEXTJOIN("|"; FALSE; SORT(@L10))', '"1|1|2|3|3|5"'],
    ['=TEXTJOIN("|"; FALSE; SORT(@L10; 1))', '"1|1|2|3|3|5"'],
    ['=TEXTJOIN("|"; FALSE; SORT(@L10; 1; -1))', '"5|3|3|2|1|1"'],
    ['=TEXTJOIN("|"; FALSE; SORT(@L10; ; -1))', '"5|3|3|2|1|1"'],
    ['=TEXTJOIN("|"; FALSE; SORT(@L8; 1; -1))', '"42|23|16|15|8|4"'],
    // Text without regard to case.
    ['=TEXTJOIN("|"; FALSE; SORT(@L3))', '"a*|ab|Apple|apricot|banana|Bread"'],
    ['=SUM(SORT(@L10; 1; -1))', '15'],
    // A list has one column: no second one to sort by.
    ['=SUM(SORT(@L10; 2))', '#VALUE! bad-order'],
    // An order is 1 or -1.
    ['=SUM(SORT(@L10; 1; 0))', '#VALUE! bad-order'],
    ['=SUM(SORT(@L10; 1; 2))', '#VALUE! bad-order'],
  ])
})

describe('SORT, where Aleph differs on purpose', () => {
  holds(
    [
      // LibreOffice takes a fourth argument, by column, and answers 15 (D12).
      ['=SUM(SORT(@L10; 1; 1; FALSE))', '#ERROR! arguments', ONE_COLUMN],
    ],
    true,
  )
})

describe('SORTBY, as LibreOffice 24.8 answers', () => {
  holds([
    ['=TEXTJOIN("|"; FALSE; SORTBY(@L3; @L4; -1))', '"Bread|ab|a*|banana|apricot|Apple"'],
    ['=TEXTJOIN("|"; FALSE; SORTBY(@L12; @L13))', '"b|b|a|a|c|a"'],
    // Two lists to sort by: the groups first, then the amounts, largest first.
    ['=TEXTJOIN("|"; FALSE; SORTBY(@L13; @L12; 1; @L13; -1))', '"9|4|4|2|1|7"'],
    ['=TEXTJOIN("|"; FALSE; SORTBY(@L13; @L12; -1; @L13))', '"7|1|2|4|4|9"'],
    ['=SUM(SORTBY(@L8; @L10; -1))', '108'],
    // A list to sort by of another length, and an order that is none.
    ['=SUM(SORTBY(@L8; @L9))', '#VALUE! lists-differ'],
    ['=SUM(SORTBY(@L8; @L4; 0))', '#VALUE! bad-order'],
  ])
})

describe('UNIQUE, as LibreOffice 24.8 answers', () => {
  holds([
    ['=LET(v; SORTBY(@L10; @L4)*1; TEXTJOIN("|"; FALSE; UNIQUE(v)))', '"3|1|2|5"'],
    ['=LET(v; SORTBY(@L10; @L4)*1; COUNT(UNIQUE(v)))', '4'],
    ['=LET(v; SORTBY(@L10; @L4)*1; SUM(UNIQUE(v)))', '11'],
    ['=LET(v; SORTBY(@L10; @L4)*1; TEXTJOIN("|"; FALSE; UNIQUE(v; FALSE)))', '"3|1|2|5"'],
    // With `once`, the items that stand once alone.
    ['=LET(v; SORTBY(@L10; @L4)*1; TEXTJOIN("|"; FALSE; UNIQUE(v; FALSE; TRUE)))', '"2|5"'],
    ['=LET(v; SORTBY(@L10; @L4)*1; TEXTJOIN("|"; FALSE; UNIQUE(v; ; TRUE)))', '"2|5"'],
    ['=LET(v; SORTBY(@L12; @L4)&""; TEXTJOIN("|"; FALSE; UNIQUE(v; FALSE; TRUE)))', '"c"'],
    // Text without regard to case, as text compares (D12).
    ['=LET(v; SORTBY(@L11; @L4)&""; TEXTJOIN("|"; FALSE; UNIQUE(v)))', '"pear|Fig|apple|kiwi"'],
    ['=LET(v; SORTBY(@L11; @L4)&""; TEXTJOIN("|"; FALSE; UNIQUE(v; FALSE; TRUE)))', '"apple|kiwi"'],
    ['=LET(v; SORTBY(@L10; @L4)*1; TEXTJOIN("|"; FALSE; SORT(UNIQUE(v))))', '"1|2|3|5"'],
    ['=TEXTJOIN("|"; FALSE; UNIQUE(SORT(@L10; 1; -1)*1))', '"5|3|2|1"'],
  ])
})

describe('UNIQUE, where Aleph differs on purpose', () => {
  holds(
    [
      // LibreOffice compares the cells' values and answers "3|1|2|5" and 4 (D12).
      ['=TEXTJOIN("|"; FALSE; UNIQUE(@L10))', '"3|1|2|3|1|5"', NODES_ONCE],
      ['=COUNT(UNIQUE(@L10))', '6', NODES_ONCE],
      // LibreOffice compares the one column whole and gives it back: 15 (D12).
      ['=LET(v; SORTBY(@L10; @L4)*1; SUM(UNIQUE(v; TRUE)))', '#VALUE! wrong-type', ONE_COLUMN],
    ],
    true,
  )
})

describe('LET, as LibreOffice 24.8 answers', () => {
  holds([
    ['=LET(x; 5; x*2)', '10'],
    ['=LET(x; 2; y; x+1; x*y)', '6'],
    ['=LET(x; 2; y; x+1; z; x*y; z-x-y)', '1'],
    ['=LET(x; 1; x)+LET(x; 2; x)', '3'],
    ['=LET(Rate; 0.5; rate*4)', '2'],
    ['=LET(r; SORT(@L8; 1; -1); big; FILTER(r; r>15); COUNT(big)+MAX(big))', '45'],
    ['=LET(r; @L10; SUM(r)+COUNT(r))', '21'],
    ['=LET(x; "a"; x&x)', '"aa"'],
  ])
})

// A page with four rows and the formula's own, three rows above it, and a page it sits in the middle of.
const page: TestWorldSpec = {
  self: 'f',
  nodes: {
    f: { rows: ['a', 'b', 'c', 'd', 'f'], above: ['x', 'y', 'z'], parent: 'top' },
    a: { value: 3, fields: { hours: 1.5, done: { kind: 'boolean', value: true }, kind: 'Open' } },
    b: { value: 4, fields: { hours: 2.25, done: { kind: 'boolean', value: false }, kind: 'Closed' } },
    c: { value: 5, fields: { done: { kind: 'boolean', value: true }, kind: 'open' } },
    d: { value: 4, fields: { hours: 1, kind: 'Open' } },
    x: { value: 10 },
    y: { value: 20 },
    z: { value: 30 },
    around: { value: 'Around', rows: ['a', 'f', 'b', 'c', 'd'] },
    digits: { value: 2 },
    top: { value: 'Top', fields: { hours: 40 } },
  },
}

const hours = L('hours')
const done = L('done')
const kind = L('kind')

/** The ids of a list result's items, and the kept rows they are. */
function nodes(result: FormulaEvaluated): { ids: Array<string | null>; rows: unknown } {
  const list = result.list
  if (list === null) throw new Error(`no list: ${shown(result)}`)
  return { ids: Array.from({ length: list.length }, (_, i) => list.node(i)), rows: list.rows }
}

describe('a list function over nodes', () => {
  it('keeps the nodes it was given, and names the rows of their list it holds', () => {
    expect(both('=FILTER(CHILDREN; CHILDREN > 3)', page)).toBe('nodes [4, 5, 4]')
    expect(nodes(run('=FILTER(CHILDREN; CHILDREN > 3)', page))).toEqual({ ids: ['b', 'c', 'd'], rows: { key: 'f', picks: [1, 2, 3] } })
    expect(both('=SORT(CHILDREN; 1; -1)', page)).toBe('nodes [5, 4, 4, 3]')
    expect(nodes(run('=SORT(CHILDREN; 1; -1)', page))).toEqual({ ids: ['c', 'b', 'd', 'a'], rows: { key: 'f', picks: [2, 1, 3, 0] } })
    expect(nodes(run(`=SORTBY(ABOVE; ABOVE; -1)`, page))).toEqual({ ids: ['z', 'y', 'x'], rows: { key: null, picks: [2, 1, 0] } })
    // The world that reads lists as columns keeps no id, and names the same rows.
    expect(nodes(run('=SORT(CHILDREN; 1; -1)', { ...page, across: true }))).toEqual({ ids: [null, null, null, null], rows: { key: 'f', picks: [2, 1, 3, 0] } })
  })

  it('names rows of the first list through each function after it', () => {
    const formula = '=SORT(FILTER(CHILDREN; CHILDREN > 3); 1; -1)'
    expect(both(formula, page)).toBe('nodes [5, 4, 4]')
    expect(nodes(run(formula, page))).toEqual({ ids: ['c', 'b', 'd'], rows: { key: 'f', picks: [2, 1, 3] } })
    expect(nodes(run('=UNIQUE(SORT(FILTER(CHILDREN; CHILDREN > 3)))', page)).rows).toEqual({ key: 'f', picks: [1, 3, 2] })
  })

  it('gives each node once, whatever its value, and each value once', () => {
    expect(both('=UNIQUE(CHILDREN)', page)).toBe('nodes [3, 4, 5, 4]')
    expect(both('=UNIQUE(CHILDREN; FALSE; TRUE)', page)).toBe('nodes [3, 4, 5, 4]')
    expect(both('=UNIQUE(CHILDREN * 1)', page)).toBe('values [3, 4, 5]')
    expect(both('=UNIQUE(CHILDREN * 1; FALSE; TRUE)', page)).toBe('values [3, 5]')
    expect(both(`=UNIQUE(CHILDREN[${kind}])`, page)).toBe('values ["Open", "Closed"]')
  })

  it('orders equal items as they stood, in either direction', () => {
    expect(nodes(run('=SORT(CHILDREN)', page)).ids).toEqual(['a', 'b', 'd', 'c'])
    expect(nodes(run('=SORT(CHILDREN; 1; -1)', page)).ids).toEqual(['c', 'b', 'd', 'a'])
    expect(nodes(run(`=SORTBY(CHILDREN; CHILDREN[${kind}])`, page)).ids).toEqual(['b', 'a', 'c', 'd'])
  })

  it('gives an empty list when nothing passes, which is a list (D6)', () => {
    const none = run('=FILTER(CHILDREN; CHILDREN > 100)', page)
    expect(shown(none)).toBe('nodes []')
    expect(none.value).toMatchObject({ kind: 'list', of: 'nodes', length: 0 })
    expect(both('=COUNT(FILTER(CHILDREN; CHILDREN > 100))', page)).toBe('0')
    expect(both('=SUM(FILTER(CHILDREN; CHILDREN > 100))', page)).toBe('0')
    expect(both('=SORT(FILTER(CHILDREN; CHILDREN > 100))', page)).toBe('nodes []')
    expect(both('=FILTER(CHILDREN; CHILDREN > 100; "None over 100")', page)).toBe('"None over 100"')
    expect(both('=FILTER(CHILDREN * 2; CHILDREN > 100)', page)).toBe('values []')
  })

  it('runs once: a list where it takes one value is #VALUE!, and it runs per item for what takes its list', () => {
    expect(both('=SORT(CHILDREN; CHILDREN)', page)).toBe('#VALUE! list-as-value')
    expect(both('=SORT(CHILDREN; 1; ABOVE)', page)).toBe('#VALUE! list-as-value')
    expect(both('=UNIQUE(CHILDREN; CHILDREN > 3)', page)).toBe('#VALUE! list-as-value')
    expect(both('=FILTER(CHILDREN; CHILDREN > 100; ABOVE)', page)).toBe('#VALUE! list-as-value')
    expect(both('=SORT(CHILDREN) * 2', page)).toBe('values [6, 8, 8, 10]')
    expect(both('=ROUND(SORT(CHILDREN; 1; -1) / 2; 0)', page)).toBe('values [3, 2, 2, 2]')
  })

  it('reads a test as IF does, and gives the first error among the tests', () => {
    expect(both(`=FILTER(CHILDREN; CHILDREN[${done}])`, page)).toBe('nodes [3, 5]')
    expect(both('=FILTER(CHILDREN; CHILDREN - 4)', page)).toBe('nodes [3, 5]')
    expect(both(`=FILTER(CHILDREN; CHILDREN[${kind}])`, page)).toBe('#VALUE! wrong-type')
    expect(both('=FILTER(CHILDREN; 1 / (CHILDREN - 4))', page)).toBe('#DIV/0! division-by-zero')
    expect(both('=FILTER(NOPE; CHILDREN > 3)', page)).toBe('#NAME? unknown-name')
    expect(both('=FILTER(CHILDREN; ABOVE > 3)', page)).toBe('#VALUE! lists-differ')
  })

  it('takes one value as a list of one', () => {
    expect(both('=FILTER(7; TRUE)', page)).toBe('values [7]')
    expect(both('=SORT(7)', page)).toBe('values [7]')
    expect(both('=UNIQUE("a")', page)).toBe('values ["a"]')
    expect(both('=FILTER(CHILDREN; TRUE)', page)).toBe('#VALUE! lists-differ')
  })

  it('counts its arguments', () => {
    expect(both('=FILTER(CHILDREN)', page)).toBe('#ERROR! arguments')
    expect(both('=SORT()', page)).toBe('#ERROR! arguments')
    expect(both('=SORTBY(CHILDREN)', page)).toBe('#ERROR! arguments')
    expect(both('=UNIQUE(CHILDREN; FALSE; FALSE; 1)', page)).toBe('#ERROR! arguments')
  })

  it('says what it read', () => {
    const { reads } = run(`=SORTBY(FILTER(CHILDREN; CHILDREN[${done}]); ABOVE)`, { ...page, across: true })
    expect([...reads.rows]).toEqual(['f'])
    expect(reads.above).toBe(true)
    expect([...reads.fieldsAcross]).toEqual(['done'])
    // The fallback is read only when nothing passes.
    expect([...run(`=FILTER(CHILDREN; CHILDREN > 3; ${L('digits')})`, page).reads.values]).toEqual([])
    expect([...run(`=FILTER(CHILDREN; CHILDREN > 100; ${L('digits')})`, page).reads.values]).toEqual(['digits'])
  })
})

describe('a property read on a list (D7)', () => {
  it('reads across the nodes a call gives, by the rows its list holds', () => {
    expect(both(`=FILTER(CHILDREN; CHILDREN > 3)[${hours}]`, page)).toBe('values [2.25, empty, 1]')
    expect(both(`=SUM(FILTER(CHILDREN; CHILDREN > 3)[${hours}])`, page)).toBe('3.25')
    expect(both(`=SORT(CHILDREN; 1; -1)[${hours}]`, page)).toBe('values [empty, 2.25, 1, 1.5]')
    expect(both(`=SORT(FILTER(CHILDREN; CHILDREN > 3); 1; -1)[${kind}]`, page)).toBe('values ["open", "Closed", "Open"]')
    const { reads } = run(`=SORT(CHILDREN; 1; -1)[${hours}]`, { ...page, across: true })
    expect([...reads.rows]).toEqual(['f'])
    expect([...reads.fieldsAcross]).toEqual(['hours'])
  })

  it('names rows of the list with the formula’s own node left out, read a row at a time and as columns', () => {
    // The formula sits second among the rows it reads: every pick counts the rows without it.
    for (const across of [false, true]) {
      const spec: TestWorldSpec = across ? { ...page, across: true } : page
      const world = testWorld(spec, DOT)
      const sorted = run(`=SORT(${L('around')}; 1; -1)`, spec)
      expect(sorted.list?.rows).toEqual({ key: 'around', picks: [2, 1, 3, 0] })
      const rows = (world.rows('around') ?? []).filter((row) => row !== 'f')
      const read = run(`=SORT(${L('around')}; 1; -1)[${hours}]`, spec).list
      const picks = sorted.list?.rows?.picks ?? []
      expect(picks).toHaveLength(4)
      picks.forEach((pick, i) => {
        const row = rows[pick]
        if (row === undefined) throw new Error(`no row ${String(pick)}`)
        // The value the list holds is the picked row's, and so is the property read across it.
        expect(sorted.list?.value(i)).toEqual(world.value(row))
        expect(read?.value(i)).toEqual(world.field(row, 'hours'))
      })
    }
    expect(both(`=SORT(${L('around')}; 1; -1)[${hours}]`, page)).toBe('values [empty, 2.25, 1, 1.5]')
    expect(both(`=FILTER(${L('around')}; UNIQUE(${L('around')}) > 3)[${hours}]`, page)).toBe('values [2.25, empty, 1]')
  })

  it('is #VALUE! as one node’s own, on a list of plain values, and on one plain value', () => {
    expect(both(`=FILTER(CHILDREN; CHILDREN > 3)[@${done}]`, page)).toBe('#VALUE! list-as-value')
    expect(both(`=LET(r; CHILDREN; r[@${done}])`, page)).toBe('#VALUE! list-as-value')
    expect(both(`=LET(v; CHILDREN * 2; v[${hours}])`, page)).toBe('#VALUE! not-nodes')
    expect(both(`=UNIQUE(CHILDREN * 2)[${hours}]`, page)).toBe('#VALUE! not-nodes')
    expect(both(`=LET(v; CHILDREN[${hours}]; v[${hours}])`, page)).toBe('#VALUE! not-nodes')
    expect(both(`=SUM(CHILDREN)[${hours}]`, page)).toBe('#VALUE! not-a-node')
    expect(both(`=LET(v; 5; v[@${hours}])`, page)).toBe('#VALUE! not-a-node')
    expect(both(`=NOPE(1)[${hours}]`, page)).toBe('#NAME? unknown-name')
    expect(both('=FILTER(CHILDREN; CHILDREN > 3)[Hours]', page)).toBe('#NAME? unknown-field')
  })
})

describe('LET (D8)', () => {
  it('reads a name bound to a list as that list, wherever it stands', () => {
    expect(both(`=LET(r; CHILDREN; FILTER(r; r[${done}]))`, page)).toBe('nodes [3, 5]')
    expect(nodes(run(`=LET(r; CHILDREN; FILTER(r; r[${done}]))`, page))).toEqual({ ids: ['a', 'c'], rows: { key: 'f', picks: [0, 2] } })
    expect(both('=LET(r; CHILDREN; SUM(FILTER(r; r > 3)))', page)).toBe('13')
    expect(both(`=LET(r; CHILDREN; open; FILTER(r; r[${kind}] = "open"); SUM(open[${hours}]))`, page)).toBe('2.5')
    expect(both('=LET(r; CHILDREN; r)', page)).toBe('nodes [3, 4, 5, 4]')
    expect(both('=LET(r; CHILDREN; r * 2)', page)).toBe('values [6, 8, 10, 8]')
    expect(both(`=LET(r; CHILDREN; r[${hours}])`, page)).toBe('values [1.5, 2.25, empty, 1]')
  })

  it('reads a name bound to a link as the link, by the place it stands in', () => {
    expect(both(`=LET(n; ${L('a')}; n + 1)`, page)).toBe('4')
    expect(both(`=LET(n; ${L('a')}; n[@${hours}])`, page)).toBe('1.5')
    expect(both(`=LET(n; ${L('a')}; n[${hours}] * 2)`, page)).toBe('3')
    expect(both(`=LET(n; ${L('around')}; SUM(n))`, page)).toBe('16')
    expect(both(`=LET(n; ${L('around')}; SUM(n[${hours}]))`, page)).toBe('4.75')
    expect(both(`=LET(n; ${L('around')}; n & "!")`, page)).toBe('"Around!"')
    expect(both('=LET(p; PARENT; p)', page)).toBe('"Top"')
    expect(both(`=LET(p; PARENT; p[@${hours}])`, page)).toBe('40')
    expect(both(`=LET(n; 1; up; ANCESTOR(n); up[@${hours}])`, page)).toBe('40')
  })

  it('binds each name for the pairs after it and the calculation, and for nothing outside', () => {
    expect(both('=LET(a; 1; b; a + 1; a * b)', page)).toBe('2')
    expect(both('=LET(a; 1; LET(a; 2; a) + a)', page)).toBe('3')
    expect(both('=LET(a; 1; b; LET(a; 10; a + 1); a + b)', page)).toBe('12')
    expect(both('=LET(a; 1; a) + a', page)).toBe('#NAME? unknown-name')
    expect(both('=LET(a; b; b; 1; a)', page)).toBe('#NAME? unknown-name')
    expect(both('=LET(Rows; CHILDREN; COUNT(rows))', page)).toBe('4')
  })

  it('works a name out when the calculation reads it, once for each way it is asked', () => {
    expect(both('=LET(x; 1 / 0; 5)', page)).toBe('5')
    expect(both('=LET(x; 1 / 0; x)', page)).toBe('#DIV/0! division-by-zero')
    expect([...run(`=LET(unused; ${L('digits')}; 5)`, page).reads.values]).toEqual([])
    const counts: WorldCounts = { value: 0, rows: 0 }
    const twice = run(`=LET(d; ${L('digits')}; d + d * d)`, page, counts)
    expect(shown(twice)).toBe('6')
    expect(counts).toEqual({ value: 1, rows: 0 })
    expect([...twice.reads.values]).toEqual(['digits'])
    // IF reads only the name its branch takes.
    const taken = run(`=LET(x; ${L('a')}; y; ${L('b')}; IF(TRUE; x; y))`, page)
    expect(shown(taken)).toBe('3')
    expect([...taken.reads.values]).toEqual(['a'])
  })
})
