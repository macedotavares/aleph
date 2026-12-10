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
import { present, type FormulaSlotShape } from '@aleph/shared'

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
