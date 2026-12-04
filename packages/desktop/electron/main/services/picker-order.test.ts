// The pickers' order (the @ menu, Move to…, a field's values): the block
// named what was typed, whole, or one of whose other names is, leads; the
// rest come newest edit first, as before. A person's name sat under two
// tasks edited later that mention her.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { searchBlocks } from './blocks.js'

const OLD = '[2026-09-01 Tue 09:00]'
const NEW = '[2026-10-09 Fri 18:00]'
const drawer = (id: string, created: string, updated: string, extra = '') =>
  `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${created}\n:UPDATED: ${updated}\n${extra}:END:\n`
const NINA = 'po000000-0000-4000-a000-000000000001'
const TASK1 = 'po000000-0000-4000-a000-000000000002'
const TASK2 = 'po000000-0000-4000-a000-000000000003'
const RITA = 'po000000-0000-4000-a000-000000000004'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001', OLD, OLD)}** Home
${drawer('00000000-0000-0000-0000-000000000008', OLD, OLD)}*** Casa
${drawer('po000000-0000-4000-a000-000000000010', OLD, OLD)}**** Marcar a limpeza de pele da Nina Duarte (prenda)  :tarefa:
${drawer(TASK1, NEW, NEW)}**** Comprar prenda para a Nina Duarte  :tarefa:
${drawer(TASK2, NEW, NEW)}*** Nina Duarte  :pessoa:
${drawer(NINA, OLD, OLD)}*** Rita Gomes  :pessoa:
${drawer(RITA, OLD, OLD, ':ALIASES: "Nina D"\n')}** Library
${drawer('00000000-0000-0000-0000-000000000002', OLD, OLD)}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-picker-order-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, ORG)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('the pickers\' order', () => {
  it('leads with the block named what was typed, then the newest edits', () =>
    withCtx((ctx) => {
      const ids = searchBlocks(ctx, 'Nina Duarte').map((r) => r.block.id)
      expect(ids[0]).toBe(NINA)
      expect(ids.slice(1, 3)).toEqual(expect.arrayContaining([TASK1, TASK2]))
      expect(searchBlocks(ctx, 'nina duarte').map((r) => r.block.id)[0]).toBe(NINA)
    }))

  it('leads with a block one of whose other names is what was typed', () =>
    withCtx((ctx) => {
      expect(searchBlocks(ctx, 'Nina D').map((r) => r.block.id)[0]).toBe(RITA)
    }))

  it('keeps the newest edit first where nothing is named what was typed', () =>
    withCtx((ctx) => {
      const ids = searchBlocks(ctx, 'prenda').map((r) => r.block.id)
      expect(ids.slice(0, 2)).toEqual(expect.arrayContaining([TASK1, TASK2]))
      expect(ids).not.toContain(NINA)
    }))
})
