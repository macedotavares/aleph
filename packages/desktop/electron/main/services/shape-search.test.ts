// The Shape criterion: a block with rows under it or none, and one in more
// than one place (what the clone bullet shows) or in one.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FilterNode, ShapeFilter } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { executeSearchQuery } from './search.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-09-27 Sun 09:00]'
const SEARCH = 'sh000000-0000-4000-a000-000000000001'
const SHARED = 'sh000000-0000-4000-a000-000000000002'
const FILED = 'sh000000-0000-4000-a000-000000000003'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

// "Parent" has a child; "Shared" sits in Home and again under "Parent";
// "Filed" is tagged, so it sits in Home and in the Library.
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finder
${drawer(SEARCH, ':KIND: search\n')}*** Parent
**** Child
**** [[id:${SHARED}][Shared]]
*** Shared
${drawer(SHARED)}*** Leaf
*** Filed  :person:
${drawer(FILED)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}`

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-shape-search-'))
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

const shape = (s: ShapeFilter): FilterNode => ({ kind: 'shape', shape: s })
const run = async (ctx: Ctx, filter: FilterNode) =>
  (await executeSearchQuery(ctx, SEARCH, { filter })).map(r => r.block.content)

describe('the Shape criterion', () => {
  it('has children: the blocks with rows under them', () =>
    withCtx(async (ctx) => {
      const hits = await run(ctx, shape('children'))
      expect(hits).toContain('Parent')
      expect(hits).not.toContain('Leaf')
      expect(hits).not.toContain('Child')
    }))

  it('has no children, under Not', () =>
    withCtx(async (ctx) => {
      const hits = await run(ctx, { kind: 'not', child: shape('children') })
      expect(hits).toContain('Leaf')
      expect(hits).toContain('Child')
      expect(hits).not.toContain('Parent')
    }))

  it('in more than one place: the block placed twice, and only it', () =>
    withCtx(async (ctx) => {
      const hits = await run(ctx, shape('multi-placed'))
      expect(hits).toContain('Shared')
      expect(hits).not.toContain('Leaf')
      expect(hits).not.toContain('Parent')
    }))

  it('in more than one place leaves out the Library entry, which filing makes', () =>
    withCtx(async (ctx) => {
      const places = ctx.db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(FILED)
      expect(places).toBe(2)
      expect(await run(ctx, shape('multi-placed'))).not.toContain('Filed')
      expect(await run(ctx, { kind: 'not', child: shape('multi-placed') })).toContain('Filed')
    }))
})

// The places the clone rule counts (TASKS.md, "Places are counted three
// ways", 2026-09-29): a pin is a bookmark and a trashed parent no place,
// and a stand-in's place (a row whose whole text is a link to the node) is
// one of the node's while nothing is under it. A wrapper with children is
// no place (docs/plans/clones-pills-links.md, decision 2).
const PINNED = 'sh000000-0000-4000-a000-000000000011'
const BINNED = 'sh000000-0000-4000-a000-000000000012'
const OLD_PARENT = 'sh000000-0000-4000-a000-000000000013'
const WRAPPED = 'sh000000-0000-4000-a000-000000000014'
const WRAPPER = 'sh000000-0000-4000-a000-000000000015'

const PLACES = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finder
${drawer(SEARCH, ':KIND: search\n')}*** Pinned
${drawer(PINNED)}*** Binned
${drawer(BINNED)}*** Old parent
${drawer(OLD_PARENT)}**** [[id:${BINNED}][Binned]]
*** Wrapped
${drawer(WRAPPED)}*** Meeting
**** [[id:${WRAPPED}][Wrapped]]
${drawer(WRAPPER)}***** typed under the clone
** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${PINNED}][Pinned]]
`

async function withPlaces<T>(fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-shape-places-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, PLACES)
      return await fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('in more than one place counts what the clone rule counts', () => {
  it('a pin is no place', () =>
    withPlaces(async (ctx) => {
      expect(await run(ctx, shape('multi-placed'))).not.toContain('Pinned')
    }))

  it('a place under a trashed parent is no place', () =>
    withPlaces(async (ctx) => {
      expect(await run(ctx, shape('multi-placed'))).toContain('Binned')
      trashBlock(ctx, OLD_PARENT)
      expect(await run(ctx, shape('multi-placed'))).not.toContain('Binned')
    }))

  // A link alone on a row is a place of its node while nothing is under it;
  // with rows under it, it is a row of its own (docs/plans/exact-clones.md,
  // revised 2026-11-19).
  it("a link with rows under it is no place, and one with none is the node's", () =>
    withPlaces(async (ctx) => {
      expect(await run(ctx, shape('multi-placed'))).not.toContain('Wrapped')
      const child = ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get('typed under the clone') as string
      trashBlock(ctx, child)
      expect(await run(ctx, shape('multi-placed'))).toContain('Wrapped')
    }))
})
