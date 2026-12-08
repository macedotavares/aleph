// The Meaning criterion (S4, docs/plans/s4-meaning-in-search-nodes.md): a
// clause resolved against the semantic index before the SQL runs. The window
// — the N closest — cuts after the other clauses have filtered, the score
// decides the order, Not is refused, and a missing worker answers like an
// empty index.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FilterNode, SemanticHit } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import type { SemanticIndex } from './semantic-search.js'
import { executeSearchQuery } from './search.js'
import { setSearchQuery } from './search-queries.js'

const STAMP = '[2026-10-04 Sun 10:00]'
const SEARCH = 'me000000-0000-4000-a000-000000000001'
const COD = 'me000000-0000-4000-a000-000000000002'
const TIRED = 'me000000-0000-4000-a000-000000000003'
const MEETING = 'me000000-0000-4000-a000-000000000004'
const BREAD = 'me000000-0000-4000-a000-000000000005'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

// "Bread", edited last, would head a newest-edit ordering; the scores say
// otherwise. "Cod" and "Meeting" carry #task.
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finder
${drawer(SEARCH, ':KIND: search\n')}*** Cod with cream  :task:
${drawer(COD)}*** Off to bed early
${drawer(TIRED)}*** Meeting about the shop  :task:
${drawer(MEETING)}*** Buy bread and milk
${drawer(BREAD)}`

const index = (hits: SemanticHit[], onSearch?: (query: string) => void): SemanticIndex => ({
  search: async (query) => {
    onSearch?.(query)
    return hits
  },
  pool: async (query) => {
    onSearch?.(query)
    return hits
  },
  status: async () => ({ model: 'fake', indexed: 4, total: 4, indexing: false, error: null }),
  related: async () => [],
  similarity: async () => new Float32Array(),
  changed: () => {},
  saved: () => {},
  reopened: () => {},
  stop: () => {},
})

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>, semantic?: SemanticIndex): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-meaning-search-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(Date.now() + 60_000, BREAD)
      return await fn({ db, requestOrgSync: () => {}, ...(semantic ? { semantic } : {}) })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const meaning = (text: string, count?: number): FilterNode =>
  ({ kind: 'meaning', text, ...(count !== undefined ? { count } : {}) })
const all = (...children: FilterNode[]): FilterNode => ({ kind: 'all', children })
const any = (...children: FilterNode[]): FilterNode => ({ kind: 'any', children })

const run = async (ctx: Ctx, filter: FilterNode) =>
  (await executeSearchQuery(ctx, SEARCH, { filter })).map((r) => r.block.id)

describe('a meaning clause', () => {
  it('orders by the score and cuts at the count, whatever was edited last', () =>
    withCtx(
      async (ctx) => {
        expect(await run(ctx, all(meaning('dinner', 2)))).toEqual([TIRED, COD])
        expect(await run(ctx, all(meaning('dinner')))).toEqual([TIRED, COD, BREAD])
      },
      index([
        { blockId: TIRED, score: 0.9 },
        { blockId: COD, score: 0.8 },
        { blockId: BREAD, score: 0.2 },
      ]),
    ))

  it('under all, the window lands after the other clauses: the N closest tasks', () =>
    withCtx(
      async (ctx) => {
        const tag: FilterNode = { kind: 'tag', op: 'has-any', tags: ['task'] }
        // The best hit carries no #task; the window of 1 falls on the best
        // hit among the tasks, so "bed" filters out and "meeting" loses.
        expect(await run(ctx, all(tag, meaning('dinner', 1)))).toEqual([COD])
      },
      index([
        { blockId: TIRED, score: 0.9 },
        { blockId: COD, score: 0.8 },
        { blockId: MEETING, score: 0.7 },
      ]),
    ))

  it("under any, the arm stands alone: its N closest join the union, scored first", () =>
    withCtx(
      async (ctx) => {
        const text: FilterNode = { kind: 'text', text: 'bread' }
        expect(await run(ctx, any(meaning('sleep', 1), text))).toEqual([TIRED, BREAD])
      },
      index([
        { blockId: TIRED, score: 0.9 },
        { blockId: COD, score: 0.5 },
      ]),
    ))

  it('matches nothing without an index, with an empty text, or when the worker fails', () =>
    withCtx(async (ctx) => {
      // No ctx.semantic at all.
      expect(await run(ctx, all(meaning('dinner')))).toEqual([])
    }).then(() =>
      withCtx(
        async (ctx) => {
          // An empty text never reaches the worker.
          expect(await run(ctx, all(meaning('   ')))).toEqual([])
          // A worker that rejects answers like an empty index.
          expect(await run(ctx, all(meaning('dinner')))).toEqual([])
        },
        {
          search: async (query: string) => {
            if (query.trim() === '') throw new Error('an empty text reached the worker')
            throw new Error('the semantic index stopped')
          },
          pool: async (query: string) => {
            if (query.trim() === '') throw new Error('an empty text reached the worker')
            throw new Error('the semantic index stopped')
          },
          status: async () => ({ model: 'fake', indexed: 0, total: 0, indexing: false, error: 'stopped' }),
          related: async () => [],
          similarity: async () => new Float32Array(),
          changed: () => {},
          saved: () => {},
          reopened: () => {},
          stop: () => {},
        },
      ),
    ))

  it('under Not: the save refuses it, and a stored one matches nothing', () =>
    withCtx(
      async (ctx) => {
        const negated: FilterNode = { kind: 'all', children: [{ kind: 'not', child: meaning('dinner') }] }
        expect(() => { setSearchQuery(ctx, SEARCH, { filter: negated }) }).toThrow(/cannot sit under Not/)
        expect(await run(ctx, negated)).toEqual([])
      },
      index([{ blockId: TIRED, score: 0.9 }]),
    ))

  it('two clauses under all intersect their pools; a row carries its best score', () =>
    withCtx(
      async (ctx) => {
        // Pools are equal here (one fake index serves both), so the
        // intersection is the pool and the tighter count cuts.
        expect(await run(ctx, all(meaning('dinner', 3), meaning('food', 1)))).toEqual([COD])
      },
      index([
        { blockId: COD, score: 0.8 },
        { blockId: BREAD, score: 0.6 },
      ]),
    ))
})
