// The fields View… offers for a list (V1 review, docs/plans/views.md): those
// that apply to the rows it shows, its children and a search node's results.
// A field applies to a row its tags bind it to, inherited ones included, or
// that holds a value in it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { viewFieldIds } from './view-fields.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const RECIPES = 'vf000000-0000-4000-a000-000000000001'
const MEETINGS = 'vf000000-0000-4000-a000-000000000002'
const SEARCH = 'vf000000-0000-4000-a000-000000000003'
const EMPTY = 'vf000000-0000-4000-a000-000000000004'
const RECEITA = 'vf000000-0000-4000-a000-000000000010'
const SOBREMESA = 'vf000000-0000-4000-a000-000000000011'
const REUNIAO = 'vf000000-0000-4000-a000-000000000012'
const DOSES = 'vf000000-0000-4000-a000-000000000020'
const CALORIAS = 'vf000000-0000-4000-a000-000000000021'
const PARTICIPANTES = 'vf000000-0000-4000-a000-000000000022'
const NOTA = 'vf000000-0000-4000-a000-000000000023'
const id = (n: number) => `vf000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

const h = (lvl: number, title: string, blockId: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${blockId}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const def = (blockId: string, name: string) => h(3, name, blockId, ':TYPE: text\n:MULTI: false\n')

// #receita binds doses; #sobremesa extends it and binds calorias; #reuniao
// binds participantes. Receitas holds two recipes, a dessert, and a row
// with a nota value no tag binds.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Receitas', RECIPES) +
  h(4, 'Bolo  :receita:', id(1)) +
  h(4, 'Sopa  :receita:', id(2)) +
  h(4, 'Pudim  :sobremesa:', id(3)) +
  h(4, 'Loose', id(4), ':nota: boa\n') +
  h(3, 'Reuniões', MEETINGS) +
  h(4, 'Standup  :reuniao:', id(5)) +
  h(3, 'All recipes', SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"tag","op":"has-any","tags":["receita"]}}\n') +
  h(3, 'Nothing here', EMPTY) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'receita', RECEITA) +
  h(4, 'Fields', id(10), ':KIND: fields\n') +
  `***** [[ref:${DOSES}][doses]]\n` +
  h(3, 'sobremesa', SOBREMESA, ':EXTENDS: receita\n') +
  h(4, 'Fields', id(11), ':KIND: fields\n') +
  `***** [[ref:${CALORIAS}][calorias]]\n` +
  h(3, 'reuniao', REUNIAO) +
  h(4, 'Fields', id(12), ':KIND: fields\n') +
  `***** [[ref:${PARTICIPANTES}][participantes]]\n` +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  def(DOSES, 'doses') +
  def(CALORIAS, 'calorias') +
  def(PARTICIPANTES, 'participantes') +
  def(NOTA, 'nota')

async function withCtx(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-view-fields-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    await fn({ db, requestOrgSync: () => {} } as Ctx)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('the fields a view offers', () => {
  it("are the list's rows' fields: their tags', inherited ones, and those holding a value", async () => {
    await withCtx(async (ctx) => {
      expect((await viewFieldIds(ctx, RECIPES)).sort()).toEqual([DOSES, CALORIAS, NOTA].sort())
      expect(await viewFieldIds(ctx, MEETINGS)).toEqual([PARTICIPANTES])
    })
  })

  it("are a search node's results' fields", async () => {
    await withCtx(async (ctx) => {
      expect((await viewFieldIds(ctx, SEARCH)).sort()).toEqual([DOSES, CALORIAS].sort())
    })
  })

  it('are none for a list with no rows', async () => {
    await withCtx(async (ctx) => {
      expect(await viewFieldIds(ctx, EMPTY)).toEqual([])
    })
  })
})
