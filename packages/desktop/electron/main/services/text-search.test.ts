// The Text criterion reads a block's text and the note under it (spec §6.7,
// V45): "contains" every word as a prefix in either, "contains exactly" the
// phrase; a note edited after the load is read as it is now.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FilterNode } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { executeSearchQuery } from './search.js'
import { setBlockNote } from './block-edits.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-09-27 Sun 09:00]'
const SEARCH = 'tx000000-0000-4000-a000-000000000001'
const MEETING = 'tx000000-0000-4000-a000-000000000002'
const LIST = 'tx000000-0000-4000-a000-000000000003'
const UNDER = 'tx000000-0000-4000-a000-000000000004'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finder
${drawer(SEARCH, ':KIND: search\n')}*** Meeting with Lusomar
${drawer(MEETING)}Decidimos as acções da próxima semana
*** Receita de bacalhau
*** Shopping list
*** A list
${drawer(LIST)}**** Zanzibar, under the list
${drawer(UNDER)}*** Zanzibar, on Home
*** Zanzibar, on Home again
** Library
${drawer('00000000-0000-0000-0000-000000000002')}`

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-text-search-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return await fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const text = (t: string, exact = false): FilterNode => ({ kind: 'text', text: t, exact })
const run = async (ctx: Ctx, filter: FilterNode) =>
  (await executeSearchQuery(ctx, SEARCH, { filter })).map(r => r.block.content)

describe('the Text criterion', () => {
  it('reads the text, every word a prefix', () =>
    withCtx(async (ctx) => {
      expect(await run(ctx, text('bacal'))).toEqual(['Receita de bacalhau'])
      expect(await run(ctx, text('meeting lus'))).toEqual(['Meeting with Lusomar'])
    }))

  it('reads the note under a block the same way', () =>
    withCtx(async (ctx) => {
      expect(await run(ctx, text('próxima'))).toEqual(['Meeting with Lusomar'])
      expect(await run(ctx, text('decid sem'))).toEqual(['Meeting with Lusomar'])
      expect(await run(ctx, text('acções da próxima semana', true))).toEqual(['Meeting with Lusomar'])
      expect(await run(ctx, text('próxima semana acções', true))).toEqual([])
    }))

  it('reads a note as it is now, written after the load', () =>
    withCtx(async (ctx) => {
      setBlockNote(ctx, MEETING, 'Trazer o portátil')
      expect(await run(ctx, text('portátil'))).toEqual(['Meeting with Lusomar'])
      expect(await run(ctx, text('próxima'))).toEqual([])
    }))
})

describe('the rows of a block in the Trash', () => {
  // The Trash names the trashed block alone; its rows leave the outline
  // with it, and a search node lists none of them (2026-10-21).
  it('are left out', () =>
    withCtx(async (ctx) => {
      expect(await run(ctx, text('zanzibar'))).toContain('Zanzibar, under the list')
      trashBlock(ctx, LIST)
      expect((await run(ctx, text('zanzibar'))).sort()).toEqual(['Zanzibar, on Home', 'Zanzibar, on Home again'])
    }))

  it('take no place in a node’s limit', () =>
    withCtx(async (ctx) => {
      // The row under the list is the newest edit, so the first fetch of two
      // holds it; the node still lists two.
      ctx.db.prepare('UPDATE blocks SET updated_at = (SELECT MAX(updated_at) FROM blocks) + 1000 WHERE id = ?').run(UNDER)
      trashBlock(ctx, LIST)
      const listed = (await executeSearchQuery(ctx, SEARCH, { filter: text('zanzibar'), limit: 2 })).map((r) => r.block.content)
      expect(listed.sort()).toEqual(['Zanzibar, on Home', 'Zanzibar, on Home again'])
    }))
})
