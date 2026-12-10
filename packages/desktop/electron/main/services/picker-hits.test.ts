// A picker's 40 read two ways (S5, docs/plans/s5-one-search.md, A short
// search stops at 40): from the index's list, or by walking the rows newest
// first and testing each by the rule, whichever reads fewer (EA5's
// `lookupCap`). Both give the same rows in the same order for every query,
// dense or rare: the rows whose text starts with what was typed, newest
// first, then the rest, newest first, the tags' carriers among them.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { searchBlocks } from './block-search.js'
import { planning } from './candidates.js'
import { trashBlock } from './trash.js'
import { updateBlock } from './block-edits.js'
import { setBlockKind } from './search.js'
import { formulaFitSourcesSql } from './formula-fit-sql.js'
import { counted } from '../../../test-support/counted.js'
import { storedFormula } from '../../../test-support/writer-workspace.js'
import { FORMULA_KIND, present, type FormulaSlotShape } from '@aleph/shared'

const pad = (n: number) => String(n).padStart(4, '0')
const id = (n: number) => `ph000000-0000-4000-a000-00000000${pad(n)}`
// Rows edited across a month, some sharing a minute, so the order by edit has ties.
const stamp = (n: number) => `[2026-10-${String(1 + (n % 27)).padStart(2, '0')} Tue ${String(9 + (n % 9)).padStart(2, '0')}:${String(n % 3).padStart(2, '0')}]`
const h = (lvl: number, title: string, n: number, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id(n)}\n:CREATED: ${stamp(n)}\n:UPDATED: ${stamp(n)}\n${extra}:END:\n`

const WORDS = ['pedido', 'para', 'projecto', 'Pessoas', 'reunião', 'Ana', 'casa', 'de', 'quinta', 'zebra']

function source(): string {
  let org = h(1, 'Root', 9001).replace(id(9001), '00000000-0000-0000-0000-000000000001')
  org += h(2, 'Home', 9002).replace(id(9002), '00000000-0000-0000-0000-000000000008')
  for (let n = 0; n < 700; n++) {
    const words = [present(WORDS[n % WORDS.length]), present(WORDS[(n * 7 + 3) % WORDS.length]), `item ${n}`]
    org += h(3, words.join(' '), n, n % 13 === 0 ? ':ALIASES: "Pato"\n' : '')
    if (n % 17 === 0) org += h(4, `quarto ${n} :arquivo_morto:`, 1000 + n)
  }
  org += h(2, 'Calendar', 9003).replace(id(9003), '00000000-0000-0000-0000-000000000003')
  org += h(3, '2026', 9004) + h(4, '2026-10 October', 9005) + h(5, '2026-10-20 Tuesday', 9006)
  return org
}

describe("a picker's 40, from the list or by the walk", () => {
  let dir: string
  let ctx: Ctx
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'aleph-picker-hits-'))
    const db = openDatabase(dir)
    loadWorkspace(db, source())
    ctx = { db, requestOrgSync: () => {} }
    trashBlock(ctx, id(42))
  })
  afterAll(() => {
    vi.restoreAllMocks()
    ctx.db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const read = (query: string, cap: number, fit?: FormulaSlotShape) => {
    const spy = vi.spyOn(planning, 'lookupCap').mockReturnValue(cap)
    try {
      return searchBlocks(ctx, query, fit).map((r) => r.block.id)
    } finally {
      spy.mockRestore()
    }
  }

  for (const query of ['p', 'pe', 'pa', 'pro', 'proj', 'a', 'de', 'q', 'quin', 'z', 'zebra item', 'item 1', 'tue', 'pato', 'zz', 'arq', 'quarto']) {
    it(`"${query}" lists the same rows both ways`, () => {
      const walked = read(query, 0)
      const listed = read(query, 1_000_000)
      expect(walked).toEqual(listed)
      // Nothing from the trash or the calendar either way.
      expect(listed).not.toContain(id(42))
      expect(listed).not.toContain(id(9006))
    })
  }

  it('lists a dense query in full, and a tag\'s carriers by its name', () => {
    expect(read('p', 0)).toHaveLength(20)
    // Only the tag's name holds these words: its carriers are the list.
    const carriers = read('arquivo mor', 0)
    expect(carriers).toEqual(read('arquivo mor', 1_000_000))
    expect(carriers).toHaveLength(20)
    expect(carriers.every((c) => Number(c.slice(-4)) >= 1000)).toBe(true)
  })

  // The formula picker's prefilter (FX3, `formula-fit-sql.ts`): in a place that
  // takes a number, the rows with rows under them fit (as their sum), and the
  // rows of words alone don't. Every 17th row has a row under it.
  const NUMBER: FormulaSlotShape = { shape: 'value', takes: 'number' }
  const parents = (ids: readonly string[]) => ids.filter((r) => Number(r.slice(-4)) < 1000 && Number(r.slice(-4)) % 17 === 0)

  for (const query of ['p', 'pedido', 'a', 'casa de', 'item 1', 'zz']) {
    it(`"${query}" with a fit lists the same rows both ways, every one of them a fit`, () => {
      const walked = read(query, 0, NUMBER)
      const listed = read(query, 1_000_000, NUMBER)
      expect(walked).toEqual(listed)
      expect(parents(listed)).toEqual(listed)
    })
  }

  it('with a fit, 40 newer rows that don’t fit hide none that does', () => {
    const plain = read('pedido', 0)
    const fitted = read('pedido', 0, NUMBER)
    // The plain 20 are the newest rows holding the word, few of them with rows under them.
    expect(plain).toHaveLength(20)
    expect(parents(plain).length).toBeLessThan(5)
    expect(fitted.length).toBeGreaterThan(parents(plain).length)
    expect(fitted.filter((r) => !plain.includes(r)).length).toBeGreaterThan(0)
  })
})

// In a formula's place, a word more rows hold than a walk reads is looked for
// among the rows that may fit, when the indexes name fewer of them (FX3 step
// 5, `formulaFitSourcesSql`): the same rows in the same order as the list and
// the walk give, on rows of every kind, some of them holding the word in
// their other names alone.
describe("a picker's 40 in a formula's place, read from the rows that may fit", () => {
  const ROWS = 3000
  let dir: string
  let ctx: Ctx
  const words = (n: number) => `${present(WORDS[n % 4])} ${present(WORDS[4 + (n % 3)])} ${n}`
  // Numbers, TRUE and FALSE, dates and web links among rows of words. A few
  // rows of each kind that fits hold "pedido", in their text or their other
  // names: 18 in a number place and in a test place, so a list of 20 shows
  // them all. No row that fits holds "para" or "projecto".
  const mixed = (n: number): { text: string; extra: string } => {
    if (n % 20 === 0) return { text: ['12', '1 000', '-3.5'][n % 3] ?? '', extra: n % 1000 === 0 ? ':ALIASES: "Pedido grande"\n' : '' }
    if (n % 20 === 1) return { text: n % 40 === 1 ? 'TRUE' : 'false', extra: n % 1000 === 1 ? ':ALIASES: "Pedido certo"\n' : '' }
    if (n % 40 === 2) return { text: n % 1000 === 2 ? 'pedido <2026-10-20 Tue>' : '<2026-10-21 Wed>', extra: '' }
    if (n % 20 === 3) return { text: n % 40 === 3 ? '[[https://example.com][Pedido 7]]' : '[[https://example.com][12]]', extra: '' }
    return { text: words(n), extra: n % 80 === 4 ? ':ALIASES: "Pato"\n' : '' }
  }
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'aleph-picker-fit-'))
    const db = openDatabase(dir)
    let org = h(1, 'Root', 9001).replace(id(9001), '00000000-0000-0000-0000-000000000001')
    org += h(2, 'Home', 9002).replace(id(9002), '00000000-0000-0000-0000-000000000008')
    for (let n = 0; n < ROWS; n++) {
      const { text, extra } = mixed(n)
      org += h(3, text, n, extra)
      if (n % 500 === 4) org += h(4, `pedido item ${n}`, 5000 + n)
    }
    org += h(3, 'Pedido search', 9010, ':KIND: search\n')
    loadWorkspace(db, org)
    ctx = { db, requestOrgSync: () => {} }
    for (let n = 5; n < ROWS; n += 600) {
      setBlockKind(ctx, id(n), FORMULA_KIND)
      updateBlock(ctx, id(n), storedFormula(`Pedido ${String(n)} =1+2`), null)
    }
  })
  afterAll(() => {
    vi.restoreAllMocks()
    ctx.db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const read = (query: string, cap: number, fit: FormulaSlotShape) => {
    const spy = vi.spyOn(planning, 'lookupCap').mockReturnValue(cap)
    try {
      const run = counted(ctx.db, () => searchBlocks(ctx, query, fit).map((r) => r.block.id))
      return { ids: run.result, fromFitting: run.sources.some((src) => src.includes('WHERE b.rowid IN (')) }
    } finally {
      spy.mockRestore()
    }
  }
  /** How many rows the indexes name for `fit`, once or more each: a cap that reads them, and walks or lists none of the words' rows. */
  const named = (fit: FormulaSlotShape) => ctx.db.prepare(`SELECT COUNT(*) FROM (${formulaFitSourcesSql(fit)})`).pluck().get() as number

  /** Every row the reads above found. */
  const seen = new Set<string>()
  const places: FormulaSlotShape[] = [
    { shape: 'value', takes: 'number' },
    { shape: 'value', takes: 'test' },
    { shape: 'list', takes: 'any' },
    { shape: 'either', takes: 'number' },
    { shape: 'either', takes: 'test' },
  ]
  for (const fit of places) {
    for (const query of ['p', 'pe', 'pedido', 'para', 'projecto', 'casa', 'a', 'reu']) {
      const none = query === 'para' || query === 'projecto'
      it(`"${query}" in ${JSON.stringify(fit)} lists the same rows from the rows that may fit as from the list and the walk`, () => {
        const listed = read(query, 1_000_000, fit)
        const walked = read(query, 0, fit)
        const fitting = read(query, named(fit), fit)
        expect(fitting.fromFitting).toBe(true)
        expect(listed.fromFitting || walked.fromFitting).toBe(false)
        expect(listed.ids.length > 0).toBe(!none)
        expect(fitting.ids).toEqual(listed.ids)
        expect(walked.ids).toEqual(listed.ids)
        for (const found of fitting.ids) seen.add(found)
      })
    }
  }

  // The rows found hold every kind that fits: by what it is, and by its text, found by its other names.
  it('found a number and a TRUE by their other names, and a formula, a date, a search node and a node with rows by their words', () => {
    const kinds = (test: (n: number) => boolean) => [...seen].some((r) => test(Number(r.slice(-4))))
    expect(kinds((n) => n < 5000 && n % 1000 === 0)).toBe(true)
    expect(kinds((n) => n < 5000 && n % 1000 === 1)).toBe(true)
    expect(kinds((n) => n < 5000 && n % 1000 === 2)).toBe(true)
    expect(kinds((n) => n < 5000 && n % 500 === 4)).toBe(true)
    expect(kinds((n) => n < 5000 && n % 600 === 5)).toBe(true)
    expect(kinds((n) => n === 9010)).toBe(true)
  })

  // Where a typed word may be a number's word, or TRUE's, the rows that may fit can't be named: the list and the walk read.
  for (const [query, fit] of [
    ['12', { shape: 'value', takes: 'number' }],
    ['tr', { shape: 'value', takes: 'test' }],
    ['pedido', { shape: 'value', takes: 'any' }],
  ] as Array<[string, FormulaSlotShape]>) {
    it(`"${query}" in ${JSON.stringify(fit)} reads the list or the walk`, () => {
      const listed = read(query, 1_000_000, fit)
      const walked = read(query, 0, fit)
      const capped = read(query, 10, fit)
      expect(listed.fromFitting || walked.fromFitting || capped.fromFitting).toBe(false)
      expect(walked.ids).toEqual(listed.ids)
      expect(capped.ids).toEqual(listed.ids)
    })
  }
})
