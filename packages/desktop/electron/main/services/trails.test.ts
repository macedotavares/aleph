// Trails in the main process (TR1, docs/plans/trails.md): the Kind clause
// finds them, a tag's New trails setting is kept and listed, and a tag
// block refuses the kind.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FilterNode, KindFilter } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { executeSearchQuery, setBlockKind } from './search.js'
import { getTagTrails, listTrailTags, setTagTrails, trailsWithoutTag } from './tag-trails.js'
import { addTag, createBlock, syncTagTemplate } from './blocks.js'
import { getChildren } from './placements.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const SEARCH = 'tr000000-0000-4000-a000-000000000001'
const TRAIL = 'tr000000-0000-4000-a000-000000000002'
const CODE = 'tr000000-0000-4000-a000-000000000003'
const CLAIM = 'tr000000-0000-4000-a000-000000000004'
const NOTE_TAG = 'tr000000-0000-4000-a000-000000000005'
const PLAIN = 'tr000000-0000-4000-a000-000000000006'
const TEMPLATE = 'tr000000-0000-4000-a000-000000000007'
const OLD_TRAIL = 'tr000000-0000-4000-a000-000000000008'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finder
${drawer(SEARCH, ':KIND: search\n')}*** Why step 3 loses people
${drawer(TRAIL, ':KIND: trail\n')}**** A stop
***
${drawer(CODE, ':KIND: code\n')}#+begin_src sh
echo hi
#+end_src
*** Plain
${drawer(PLAIN)}*** An older trail  :note:
${drawer(OLD_TRAIL, ':KIND: trail\n')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** claim
${drawer(CLAIM, ':TRAILS: on\n')}*** note
${drawer(NOTE_TAG)}**** Template
${drawer(TEMPLATE, ':KIND: template\n')}***** Checklist
`

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-trails-'))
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

const kind = (is: KindFilter): FilterNode => ({ kind: 'block-kind', is })
const run = async (ctx: Ctx, filter: FilterNode) =>
  (await executeSearchQuery(ctx, SEARCH, { filter })).map(r => r.block.id)

describe('the Kind criterion', () => {
  it('finds each kind, and Not finds the rest', () =>
    withCtx(async (ctx) => {
      expect((await run(ctx, kind('trail'))).sort()).toEqual([OLD_TRAIL, TRAIL].sort())
      expect(await run(ctx, kind('code'))).toEqual([CODE])
      const notTrail = await run(ctx, { kind: 'not', child: kind('trail') })
      expect(notTrail).toContain(PLAIN)
      expect(notTrail).not.toContain(TRAIL)
    }))

  it('follows a kind change, and leaves a trashed trail out', () =>
    withCtx(async (ctx) => {
      setBlockKind(ctx, PLAIN, 'trail')
      expect((await run(ctx, kind('trail'))).sort()).toEqual([OLD_TRAIL, PLAIN, TRAIL].sort())
      trashBlock(ctx, TRAIL)
      expect((await run(ctx, kind('trail'))).sort()).toEqual([OLD_TRAIL, PLAIN].sort())
    }))

  it('matches nothing for a kind it doesn\'t know', () =>
    withCtx(async (ctx) => {
      expect(await run(ctx, { kind: 'block-kind', is: 'options' as KindFilter })).toEqual([])
    }))
})

describe('a tag that joins new trails', () => {
  it('is read from the file, listed by name, and set and cleared', () =>
    withCtx((ctx) => {
      expect(getTagTrails(ctx, CLAIM)).toBe(true)
      expect(getTagTrails(ctx, NOTE_TAG)).toBe(false)
      expect(listTrailTags(ctx)).toEqual(['claim'])
      setTagTrails(ctx, NOTE_TAG, true)
      expect(listTrailTags(ctx)).toEqual(['claim', 'note'])
      setTagTrails(ctx, CLAIM, false)
      expect(listTrailTags(ctx)).toEqual(['note'])
      expect(serializeWorkspace(ctx.db).match(/:TRAILS: on/gu)).toHaveLength(1)
    }))

  it('is refused on a block that is no tag', () =>
    withCtx((ctx) => {
      expect(() => setTagTrails(ctx, PLAIN, true)).toThrow()
    }))
})

describe('the trail kind on a tag', () => {
  it('is refused, as code is', () =>
    withCtx((ctx) => {
      expect(() => setBlockKind(ctx, CLAIM, 'trail')).toThrow(/tag cannot be turned into a trail/u)
    }))
})

describe('the trails a tag would join', () => {
  it('are the live trails without it, the schema\'s left out', () =>
    withCtx((ctx) => {
      expect(trailsWithoutTag(ctx, NOTE_TAG)).toEqual([TRAIL])
      expect(trailsWithoutTag(ctx, CLAIM).sort()).toEqual([OLD_TRAIL, TRAIL].sort())
      trashBlock(ctx, TRAIL)
      expect(trailsWithoutTag(ctx, NOTE_TAG)).toEqual([])
      // A trail inside a tag's Template is configuration.
      setBlockKind(ctx, createBlock(ctx, 'A template trail', null, TEMPLATE, 'zz').block.id, 'trail')
      expect(trailsWithoutTag(ctx, CLAIM)).toEqual([OLD_TRAIL])
    }))
})

describe('a trail and a tag\'s Template', () => {
  it('takes no Template rows when tagged, where a plain row does', () =>
    withCtx((ctx) => {
      addTag(ctx, TRAIL, 'note')
      expect(getChildren(ctx, TRAIL).map(c => c.block.content)).toEqual(['A stop'])
      addTag(ctx, PLAIN, 'note')
      expect(getChildren(ctx, PLAIN).map(c => c.block.content)).toEqual(['Checklist'])
    }))

  it('takes none when the Template grows', () =>
    withCtx((ctx) => {
      createBlock(ctx, 'Another', null, TEMPLATE, 'zz')
      syncTagTemplate(ctx, 'note', Date.now())
      expect(getChildren(ctx, OLD_TRAIL)).toEqual([])
    }))
})
