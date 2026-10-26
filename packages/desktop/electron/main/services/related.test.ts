// Related blocks (RB1, docs/plans/related-blocks.md): the levels a page's
// vector takes, and what the section leaves out: whatever already ties to
// the page, the Trash, the anchors, short rows, and a result inside a
// nearer one. The ranking itself is the worker's (`rankVector`); a fake
// index here answers with a fixed order.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SemanticHit } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { getRelated, subtreeLevels } from './related.js'
import type { SemanticIndex } from './semantic-search.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `rb000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const PAGE = id(1)
const CHILD = id(2)
const GRAND = id(3)
const EMBEDDED = id(4)
const SIBLING = id(5)
const FAR = id(6)
const LINKER = id(7)
const HOLDER = id(8)
const SHORT = id(9)
const KITCHEN = id(10)
const TART = id(11)
const SOUP = id(12)
const MENTIONED = id(13)
const PHOTO = id(16)
const TOPIC = id(20)

// The page about tomato sauce holds a row and a grandchild, and an embed of
// a block that lives elsewhere; beside it, a sibling, a far block, a block
// linking to the page, one whose field names it, a row too short, and
// Kitchen notes with a tart under it.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Tomato sauce, slow and sweet
${drawer(PAGE)}**** ripe tomatoes, garlic and basil, simmered for an hour
${drawer(CHILD)}***** salt at the end, to taste
${drawer(GRAND)}**** [[id:${EMBEDDED}][the passata from the market]]
**** a row that mentions [[id:${MENTIONED}][the stall]]
${drawer(id(14))}*** tomatoes ripening in the garden
${drawer(SIBLING)}** Elsewhere
${drawer(id(15))}*** the passata from the market
${drawer(EMBEDDED)}*** the stall by the river that sells them
${drawer(MENTIONED)}*** a cold tomato soup with roasted garlic
${drawer(FAR)}*** see [[id:${PAGE}][the sauce]] for Sunday
${drawer(LINKER)}*** dinner plans with the neighbours
${drawer(HOLDER, `:topic: [[id:${PAGE}][Tomato sauce]]\n`)}*** tomato
${drawer(SHORT)}*** Kitchen notes for the autumn
${drawer(KITCHEN)}**** a tomato tart with a thin crust
${drawer(TART)}*** gazpacho for the heatwave
${drawer(SOUP)}*** [[file:assets/a-long-photo-name.jpeg][a-long-photo-name.jpeg]]
${drawer(PHOTO)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** topic
${drawer(TOPIC, ':TYPE: search-result\n:MULTI: false\n')}`

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A semantic index that answers every related ask with these hits, and keeps what it was asked. */
function fakeIndex(hits: SemanticHit[], asked: Array<{ blockId: string; levels: string[][] }>): SemanticIndex {
  return {
    search: async () => [],
    pool: async () => [],
    related: async (blockId, levels) => {
      asked.push({ blockId, levels })
      return hits
    },
    similarity: async () => new Float32Array(),
    status: async () => ({ model: 'fake', indexed: 20, total: 20, indexing: false, error: null }),
    changed: () => {},
    saved: () => {},
    reopened: () => {},
    stop: () => {},
  }
}

async function withCtx<T>(hits: SemanticHit[], fn: (ctx: Ctx, asked: Array<{ blockId: string; levels: string[][] }>) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-related-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, ORG)
    const asked: Array<{ blockId: string; levels: string[][] }> = []
    return await fn({ db, requestOrgSync: () => {}, semantic: fakeIndex(hits, asked) }, asked)
  } finally {
    db.close()
  }
}

// Every block, nearest first, in this order.
const ALL = [CHILD, SIBLING, EMBEDDED, PHOTO, TART, FAR, KITCHEN, LINKER, HOLDER, SHORT, MENTIONED, GRAND, SOUP]
const hits = ALL.map((blockId, i) => ({ blockId, score: 1 - i * 0.05 }))
const ids = (r: { entries: Array<{ block: { id: string } }> }) => r.entries.map((e) => e.block.id)

describe('related blocks', () => {
  it('ranks a page by its rows, a level a list, an embed standing for its target', () =>
    withCtx(hits, async (ctx, asked) => {
      expect(subtreeLevels(ctx, PAGE)).toEqual([[CHILD, EMBEDDED, id(14)], [GRAND]])
      await getRelated(ctx, PAGE)
      expect(asked[0]!.levels).toEqual([[CHILD, EMBEDDED, id(14)], [GRAND]])
    }))

  it('leaves out what ties to the page, short rows, and a result inside a nearer one', () =>
    withCtx(hits, async (ctx) => {
      // Gone: its rows and their embed and link, its sibling, the block
      // linking to it, the one whose field names it, a row too short, a row
      // that is only a photo, and Kitchen notes under the nearer tart.
      expect(ids(await getRelated(ctx, PAGE))).toEqual([TART, FAR, SOUP])
    }))

  it('leaves out the Trash', () =>
    withCtx(hits, async (ctx) => {
      trashBlock(ctx, TART)
      expect(ids(await getRelated(ctx, PAGE))).toEqual([FAR, KITCHEN, SOUP])
    }))

  it('carries each entry’s path, and suggests nothing without an index', () =>
    withCtx(hits, async (ctx) => {
      const r = await getRelated(ctx, PAGE)
      expect(r.entries[0]!.ancestors.map((a) => a.content)).toEqual(['Elsewhere', 'Kitchen notes for the autumn'])
      expect(r.indexing).toBe(false)
      delete ctx.semantic
      expect(await getRelated(ctx, PAGE)).toEqual({ entries: [], indexing: false })
    }))
})
