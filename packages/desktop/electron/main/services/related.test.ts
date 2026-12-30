// Related blocks (RB1, docs/plans/related-blocks.md): the levels a page's
// vector takes, and what the section leaves out: whatever already ties to
// the page, the Trash, the anchors, short rows, and a result inside a
// nearer one. The ranking itself is the worker's (`rankVector`); a fake
// index here answers with a fixed order.
//
// With the answers of 2026-11-13 and 2026-11-15: a row inside a tagged
// item is listed as the item, once; nothing below the floor is listed; and a
// page of a few words asks for nothing. The cases above are held apart from
// those three by `LOOSE`, which takes the floor and the gate off. His answer
// of 2026-11-16 set the floor, and his Inbox of the same day leaves
// out what Unlinked mentions lists, a rule every case runs with.
//
// Since his answers of 2026-11-19 (docs/plans/exact-clones.md, decision 7),
// a field files a node that has a row elsewhere: the holder's field files
// the page in the Library, beside every tagged item. Until his answer of
// 2026-11-21 every node there was the page's sibling, and the cases about a
// tagged item trashed the holder first, which takes the page out of the
// Library. Since then siblings are counted by the page's own places in the
// outline, the Library's filing left out, so those cases run both ways, the
// page as a load leaves it and out of the Library (MB3, docs/test-audit.md),
// and three more hold the answer's cases: a page filed in the Library, a
// page in the Library alone, and a meeting in a day whose row beside it
// stays out.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAYS_BLOCK_ID, LIBRARY_BLOCK_ID, present, RELATED_CONFIG, dayHeading, monthHeading, type RelatedTunables, type SemanticHit } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { getUnlinkedMentions } from './unlinked-mentions.js'
import { getRelated, nearestTagged, subtreeLevels } from './related.js'
import type { SemanticIndex } from './semantic-search.js'
import { trashBlock } from './trash.js'

/** The rules under test here, with the floor and the query gate off. */
const LOOSE: RelatedTunables = { ...RELATED_CONFIG, minScore: 0, minQueryChars: 0 }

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
const ITEM = id(17)
const ITEM_STATUS = id(18)
const ITEM_ANSWER = id(19)
const TOPIC = id(20)
const NAMING = id(21)
const RAFAELA = id(22)
const MEETING = id(24)
const DAY_ROW = id(25)

// The page about tomato sauce holds a row and a grandchild, and an embed of
// a block that lives elsewhere; beside it, a sibling, a far block, a block
// linking to the page, one whose field names it, a row too short, Kitchen
// notes with a tart under it, a tagged item whose own rows (a Status
// line, an answer) mean something only under it, and a jar that names the
// page with no link to it. In the Library alone, Rafaela's page, which a
// row elsewhere names; in a day, a meeting on her subject that doesn't name
// her, and a row beside it.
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
${drawer(SOUP)}*** a jar of tomato sauce, slow and sweet, for the freezer
${drawer(NAMING)}*** Reduce the sauce by half before the basil  :tarefa:
${drawer(ITEM)}**** Status: done 2026-10-01: an hour on a low flame, lid off.
${drawer(ITEM_STATUS)}**** Your answer, 2026-10-02: the basil goes in whole at the end.
${drawer(ITEM_ANSWER)}*** [[file:assets/a-long-photo-name.jpeg][a-long-photo-name.jpeg]]
${drawer(PHOTO)}*** a visit to [[id:${RAFAELA}][Rafaela]] in August
${drawer(id(23))}** Library
${drawer(LIBRARY_BLOCK_ID)}*** Rafaela, who grows San Marzano tomatoes at the farm
${drawer(RAFAELA)}** Calendar
${drawer(DAYS_BLOCK_ID)}*** 2026
${drawer(id(26))}**** ${monthHeading(2026, 10)}
${drawer(id(27))}***** ${dayHeading(2026, 10, 19)}
${drawer(id(28))}****** Meeting on the autumn harvest and this year's yield  :tarefa:
${drawer(MEETING)}****** bought jars and lids for the winter passata
${drawer(DAY_ROW)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** topic
${drawer(TOPIC, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n')}`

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
const filed = (ctx: Ctx, blockId: string) =>
  ctx.db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(blockId, LIBRARY_BLOCK_ID) !== undefined

/** The holder's field files the page in the Library; trashed, it takes the page out (see the header). */
function unfilePage(ctx: Ctx): void {
  trashBlock(ctx, HOLDER)
  expect(filed(ctx, PAGE)).toBe(false)
}

/**
 * `check` on the page as a load leaves it, filed in the Library by the holder's field, and again on an index of its
 * own with the page out of the Library: a rule of Related holds for both (MB3, docs/test-audit.md).
 */
async function bothWays(hits: SemanticHit[], check: (ctx: Ctx) => Promise<void>): Promise<void> {
  await withCtx(hits, async (ctx) => {
    expect(filed(ctx, PAGE)).toBe(true)
    await check(ctx)
  })
  await withCtx(hits, async (ctx) => {
    unfilePage(ctx)
    await check(ctx)
  })
}

describe('related blocks', () => {
  it('ranks a page by its rows, a level a list, an embed standing for its target', () =>
    withCtx(hits, async (ctx, asked) => {
      expect(subtreeLevels(ctx, PAGE)).toEqual([[CHILD, EMBEDDED, id(14)], [GRAND]])
      await getRelated(ctx, PAGE, LOOSE)
      expect(present(asked[0]).levels).toEqual([[CHILD, EMBEDDED, id(14)], [GRAND]])
    }))

  it('leaves out what ties to the page, short rows, and a result inside a nearer one', () =>
    withCtx(hits, async (ctx) => {
      // Gone: its rows and their embed and link, its sibling, the block
      // linking to it, the one whose field names it, a row too short, a row
      // that is only a photo, and Kitchen notes under the nearer tart.
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([TART, FAR, SOUP])
    }))

  it('leaves out the Trash', () =>
    withCtx(hits, async (ctx) => {
      trashBlock(ctx, TART)
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([FAR, KITCHEN, SOUP])
    }))

  it('carries each entry’s path, and suggests nothing without an index', () =>
    withCtx(hits, async (ctx) => {
      const r = await getRelated(ctx, PAGE, LOOSE)
      expect(present(r.entries[0]).ancestors.map((a) => a.content)).toEqual(['Elsewhere', 'Kitchen notes for the autumn'])
      expect(r.indexing).toBe(false)
      delete ctx.semantic
      expect(await getRelated(ctx, PAGE, LOOSE)).toEqual({ entries: [], indexing: false })
    }))
})

// The answers of 2026-11-13 and 2026-11-15.
describe('related blocks, fewer and stronger', () => {
  it('lists a row inside a tagged item as the item, once however many matched', () =>
    withCtx([ITEM_STATUS, ITEM_ANSWER, FAR].map((blockId, i) => ({ blockId, score: 0.95 - i * 0.01 })), async (ctx) => {
      expect(nearestTagged(ctx, ITEM_STATUS)).toBe(ITEM)
      expect(nearestTagged(ctx, FAR)).toBe(null)
      // Filed in the Library by the holder's field, the page lists the item,
      // filed there too: the Library's filing makes no sibling.
      expect(filed(ctx, PAGE)).toBe(true)
      expect(filed(ctx, ITEM)).toBe(true)
      // The item once, at its best row's place in the order, then the rest.
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([ITEM, FAR])
      unfilePage(ctx)
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([ITEM, FAR])
    }))

  it('keeps an item tied to the page out, whichever of its rows matched', () =>
    bothWays([ITEM_STATUS, FAR].map((blockId, i) => ({ blockId, score: 0.95 - i * 0.01 })), async (ctx) => {
      // A row of the page now links to the item, so the item is a
      // connection it has. The Status line links to nothing itself: the
      // climb is what finds the tie.
      updateBlock(ctx, id(14), `a row that links to [[id:${ITEM}][the reduction]]`, null)
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([FAR])
    }))

  it('lists nothing below the floor, so a page with nothing close shows nothing', () =>
    withCtx(ALL.map((blockId, i) => ({ blockId, score: RELATED_CONFIG.minScore - 0.01 - i * 0.01 })), async (ctx) => {
      // His answer of 2026-11-16.
      expect(RELATED_CONFIG.minScore).toBe(0.55)
      const floored = { ...LOOSE, minScore: RELATED_CONFIG.minScore }
      expect(ids(await getRelated(ctx, PAGE, floored))).toEqual([])
      // Above it, the same list as ever.
      const near = ALL.map((blockId, i) => ({ blockId, score: 0.95 - i * 0.001 }))
      await withCtx(near, async (c) => {
        expect(ids(await getRelated(c, PAGE, floored))).toEqual([TART, FAR, SOUP])
      })
    }))

  it('leaves out what Unlinked mentions lists, and an item whose row the page lists', () =>
    bothWays([NAMING, ITEM_STATUS, FAR].map((blockId, i) => ({ blockId, score: 0.95 - i * 0.01 })), async (ctx) => {
      // The jar names the page, so the page lists it under Unlinked mentions.
      expect(ids(getUnlinkedMentions(ctx, PAGE, 50, 0))).toEqual([NAMING])
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([ITEM, FAR])
      // The item's answer names the page: the page lists the answer, with
      // the item in its path, so the item stays out, though the row that
      // came near was its Status line.
      updateBlock(ctx, ITEM_ANSWER, 'Your answer, 2026-10-02: as the tomato sauce, slow and sweet asks.', null)
      expect(new Set(ids(getUnlinkedMentions(ctx, PAGE, 50, 0)))).toEqual(new Set([NAMING, ITEM_ANSWER]))
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([FAR])
      // The same with a link, under Mentioned in.
      updateBlock(ctx, ITEM_ANSWER, `Your answer, 2026-10-02: as [[id:${PAGE}][the sauce]] asks.`, null)
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([FAR])
      // Neither: the item comes back, and the jar with its name gone.
      updateBlock(ctx, ITEM_ANSWER, 'Your answer, 2026-10-02: the basil goes in whole at the end.', null)
      updateBlock(ctx, NAMING, 'a jar of passata for the freezer', null)
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([NAMING, ITEM, FAR])
    }))

  it('asks nothing for a page of a few words', () =>
    withCtx(hits, async (ctx) => {
      // "tomato", with no rows: 6 characters, under the gate.
      expect(await getRelated(ctx, SHORT, { ...LOOSE, minQueryChars: 48 })).toEqual({ entries: [], indexing: false })
      // The sauce page, its own text and one row past it.
      expect(ids(await getRelated(ctx, PAGE, { ...LOOSE, minQueryChars: 48 }))).toEqual([TART, FAR, SOUP])
    }))

  // His answer of 2026-11-21: siblings by the page's own places in the
  // outline, the Library's filing left out.
  it('suggests tagged items and named pages to a page filed in the Library', () =>
    withCtx([ITEM_STATUS, RAFAELA, SIBLING, FAR].map((blockId, i) => ({ blockId, score: 0.95 - i * 0.01 })), async (ctx) => {
      expect(filed(ctx, PAGE)).toBe(true)
      expect(filed(ctx, ITEM)).toBe(true)
      expect(filed(ctx, RAFAELA)).toBe(true)
      // The item and Rafaela's page stand beside it in the Library alone;
      // the row beside it under Home stays out.
      expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([ITEM, RAFAELA, FAR])
    }))

  it('suggests to a page in the Library alone what else the Library holds', () =>
    withCtx([MEETING, ITEM_STATUS, FAR].map((blockId, i) => ({ blockId, score: 0.95 - i * 0.01 })), async (ctx) => {
      // Rafaela's page can suggest a meeting on her subject that doesn't name her.
      expect(ids(await getRelated(ctx, RAFAELA, LOOSE))).toEqual([MEETING, ITEM, FAR])
    }))

  it('leaves out the rows beside a page in a day, and nothing it is filed beside', () =>
    withCtx([DAY_ROW, RAFAELA, ITEM_STATUS, FAR].map((blockId, i) => ({ blockId, score: 0.95 - i * 0.01 })), async (ctx) => {
      expect(filed(ctx, MEETING)).toBe(true)
      expect(ids(await getRelated(ctx, MEETING, LOOSE))).toEqual([RAFAELA, ITEM, FAR])
    }))

  // More hits stand than the limit, so the limit is what stops the list (MB2, docs/test-audit.md): with it gone,
  // all seven come back. MENTIONED is tied (the page's row links to it) and SHORT is too short, so neither counts.
  it('lists the five nearest that stand, however many more stand', () =>
    withCtx(
      [TART, MENTIONED, FAR, SHORT, SOUP, ITEM_STATUS, RAFAELA, MEETING, id(23)].map((blockId, i) => ({ blockId, score: 0.95 - i * 0.001 })),
      async (ctx) => {
        expect(RELATED_CONFIG.limit).toBe(5)
        expect(ids(await getRelated(ctx, PAGE, { ...LOOSE, limit: 100 }))).toEqual([TART, FAR, SOUP, ITEM, RAFAELA, MEETING, id(23)])
        expect(ids(await getRelated(ctx, PAGE, LOOSE))).toEqual([TART, FAR, SOUP, ITEM, RAFAELA])
      },
    ))
})
