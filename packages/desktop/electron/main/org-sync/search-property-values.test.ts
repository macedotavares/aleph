// A property clause answers about values, not about property rows.
//
// Reported 2026-09-25: "Idade is set" listed every #pessoa, none of which
// had an age. A tag's schema gives each tagged block an empty row per field,
// and `+` on a field makes a value pointing at an empty block; the query
// counted both as set. The comparison ops read `bpv.value`, which a value
// typed into after creation leaves empty, so they missed filled values too.
//
// Asked 2026-11-13, as Notion and Airtable read a filter: "is not" and "is
// false" on a checkbox take a row with no value, and text compares with
// letter case left out.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FilterNode, PropertyOp, TypedValue } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { updateBlock } from '../services/block-edits.js'
import { executeSearchQuery, getPropertyValueCounts } from '../services/search.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { writtenTitles } from '../../../test-support/org-text.js'

const STAMP = '[2026-09-25 Fri 10:00]'
const IDADE = 'a1000000-0000-4000-a000-000000000031'
const NACIONALIDADE = 'a1000000-0000-4000-a000-000000000032'
const URGENTE = 'a1000000-0000-4000-a000-000000000033'
const CAIO = 'aa000000-0000-4000-a000-000200000003'
const SEARCH = 'aa000000-0000-4000-a000-000200000099'

function heading(level: number, title: string, id: string, extra = ''): string {
  return `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
}

const v = (n: number) => `aa000000-0000-4000-a000-0003000000${String(n).padStart(2, '0')}`

// Ana: 30, Francesa + Portuguesa, urgent. Bea: a value pointing at an empty
// block, Portuguesa, not urgent. Caio: an empty schema row (added below).
// Duda: 45, stored with an empty label, "portuguesa" in lower case, and
// "TRUE", which its checkbox draws unticked. Eva: 52 as a plain string.
const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  heading(3, 'Ana  :pessoa:', 'aa000000-0000-4000-a000-000200000001',
    `:idade: [[id:${v(1)}][30]]\n:nacionalidade: [[id:${v(10)}][Francesa]]\n:nacionalidade: [[id:${v(11)}][Portuguesa]]\n:urgente: true\n`) +
  heading(3, 'Bea  :pessoa:', 'aa000000-0000-4000-a000-000200000002',
    `:idade: [[id:${v(2)}][]]\n:nacionalidade: [[id:${v(11)}][Portuguesa]]\n:urgente: false\n`) +
  heading(3, 'Caio  :pessoa:', CAIO) +
  heading(3, 'Duda  :pessoa:', 'aa000000-0000-4000-a000-000200000004',
    `:idade: [[id:${v(3)}][45]]\n:nacionalidade: portuguesa\n:urgente: TRUE\n`) +
  heading(3, 'Eva  :pessoa:', 'aa000000-0000-4000-a000-000200000005', ':idade: 52\n') +
  heading(3, '30', v(1)) +
  heading(3, '', v(2)) +
  heading(3, '45', v(3)) +
  heading(3, 'Francesa', v(10)) +
  heading(3, 'Portuguesa', v(11)) +
  heading(3, 'people', SEARCH, ':KIND: search\n') +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'idade', IDADE, ':TYPE: number\n') +
  heading(3, 'nacionalidade', NACIONALIDADE, ':TYPE: free\n:MULTI: true\n') +
  heading(3, 'urgente', URGENTE, ':TYPE: boolean\n')

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-searchvals-'))
  try {
    const db = openDatabase(dir)
    try {
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      loadWorkspace(db, SOURCE)
      // The row a tag's schema gives Caio: a property with no values.
      db.prepare(
        "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES ('bp-caio', ?, 'idade', '', 'tag', ?, 0, 0)",
      ).run(CAIO, IDADE)
      return await fn(ctx)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function people(key: string, op: PropertyOp, values: TypedValue[] = []): Promise<string[]> {
  const filter: FilterNode = {
    kind: 'all',
    children: [
      { kind: 'tag', op: 'has-any', tags: ['pessoa'] },
      { kind: 'property', key, op, values },
    ],
  }
  return withCtx(async (ctx) =>
    (await executeSearchQuery(ctx, SEARCH, { filter })).map((r) => r.block.content).sort(),
  )
}

const num = (raw: string): TypedValue => ({ type: 'number', raw, refBlockId: null })
const text = (raw: string): TypedValue => ({ type: 'free', raw, refBlockId: null })
const bool = (raw: 'true' | 'false'): TypedValue => ({ type: 'boolean', raw, refBlockId: null })

describe('a property clause', () => {
  it('"is set" needs a value with something in it', async () => {
    expect(await people('idade', 'exists')).toEqual(['Ana', 'Duda', 'Eva'])
  })

  it('"is not set" takes empty rows and empty values', async () => {
    expect(await people('idade', 'not-exists')).toEqual(['Bea', 'Caio'])
  })

  it('compares numbers against what the cell shows, skipping empty values', async () => {
    expect(await people('idade', 'gte', [num('40')])).toEqual(['Duda', 'Eva'])
    expect(await people('idade', 'lt', [num('40')])).toEqual(['Ana'])
    expect(await people('idade', 'eq', [num('45')])).toEqual(['Duda'])
  })

  it('"is not" holds none of the values, a row with no value included', async () => {
    // The field's holders are fewer than the tag's: a run that started from
    // them would miss Caio and Eva.
    expect(await people('nacionalidade', 'neq', [text('Francesa')])).toEqual(['Bea', 'Caio', 'Duda', 'Eva'])
    expect(await people('idade', 'neq', [num('30')])).toEqual(['Bea', 'Caio', 'Duda', 'Eva'])
    expect(await people('nacionalidade', 'neq', [text('PORTUGUESA')])).toEqual(['Caio', 'Eva'])
  })

  it('"is one of" / "is all of" match typed text, letter case left out', async () => {
    expect(await people('nacionalidade', 'has-any', [text('Portuguesa')])).toEqual(['Ana', 'Bea', 'Duda'])
    expect(await people('nacionalidade', 'has-all', [text('francesa'), text('Portuguesa')])).toEqual(['Ana'])
    expect(await people('nacionalidade', 'eq', [text(' portuguesa ')])).toEqual(['Ana', 'Bea', 'Duda'])
  })

  it('a checkbox is true when its cell ticks it, and false otherwise', async () => {
    expect(await people('urgente', 'eq', [bool('true')])).toEqual(['Ana'])
    expect(await people('urgente', 'eq', [bool('false')])).toEqual(['Bea', 'Caio', 'Duda', 'Eva'])
  })
})

describe('a value typed into after it was made', () => {
  it('takes its text as the label, so its holder\'s line is not left empty', async () => {
    const text = await withCtx((ctx) => {
      updateBlock(ctx, v(2), '28', null)
      return serializeWorkspace(ctx.db)
    })
    // The node has a heading of its own: the holder's Properties outline
    // writes its line (docs/plans/fields-as-rows.md).
    expect(writtenTitles(text, 'idade')).toContain(`[[id:${v(2)}][28]]`)
  })
})

describe('the value picker\'s counts', () => {
  it('lists each filled value once, with the blocks carrying it', async () => {
    const [nat, age] = await withCtx((ctx) => [
      getPropertyValueCounts(ctx, NACIONALIDADE),
      getPropertyValueCounts(ctx, IDADE),
    ])
    // Duda's "portuguesa" is the same value, under the spelling more hold.
    expect(nat).toEqual([
      { text: 'Portuguesa', count: 3 },
      { text: 'Francesa', count: 1 },
    ])
    // Bea's value points at an empty block and Caio has an empty row: neither
    // is a value.
    expect(age).toEqual([
      { text: '30', count: 1 },
      { text: '45', count: 1 },
      { text: '52', count: 1 },
    ])
  })

  it('each count is what picking that value returns', async () => {
    expect(await people('nacionalidade', 'has-any', [text('Portuguesa')])).toHaveLength(3)
    expect(await people('idade', 'eq', [text('45')])).toHaveLength(1)
  })
})
