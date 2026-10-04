// A tag clause takes an op and a list of tags (O2, [190]), and the legacy
// single-tag shape keeps meaning what it meant.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FilterNode, TagOp } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { getTagUsage, renameTag } from '../services/blocks.js'
import { executeSearchQuery, getSearchQuery, setSearchQuery } from '../services/search.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'

const STAMP = '[2026-09-25 Fri 10:00]'
const SEARCH = 'aa000000-0000-4000-a000-000400000099'

function heading(level: number, title: string, id: string, extra = ''): string {
  return `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
}

// Album carries #album, Book #book, Both carries both, Plain carries none.
const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  heading(3, 'Album  :album:', 'aa000000-0000-4000-a000-000400000001') +
  heading(3, 'Book  :book:', 'aa000000-0000-4000-a000-000400000002') +
  heading(3, 'Both  :album:book:', 'aa000000-0000-4000-a000-000400000003') +
  '*** Plain\n' +
  heading(3, 'shelf', SEARCH, ':KIND: search\n')

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-searchtags-'))
  try {
    const db = openDatabase(dir)
    try {
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      loadWorkspace(db, SOURCE)
      return await fn(ctx)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function run(filter: FilterNode): Promise<string[]> {
  return withCtx(async (ctx) =>
    (await executeSearchQuery(ctx, SEARCH, { filter }))
      .map((r) => r.block.content)
      .sort(),
  )
}

const tag = (op: TagOp, tags: string[] = []): FilterNode => ({ kind: 'tag', op, tags })

describe('a tag clause', () => {
  it('"is one of" matches a block carrying any of the tags', async () => {
    expect(await run(tag('has-any', ['album']))).toEqual(['Album', 'Both'])
    expect(await run(tag('has-any', ['album', 'book']))).toEqual(['Album', 'Book', 'Both'])
  })

  it('"is all of" needs every tag', async () => {
    expect(await run(tag('has-all', ['album', 'book']))).toEqual(['Both'])
  })

  it('"is none of" is the negated "is one of"', async () => {
    expect(await run({ kind: 'not', child: tag('has-any', ['album']) })).toEqual(['Book', 'Plain'])
  })

  it('"has a tag" / "has no tag" ignore the list', async () => {
    expect(await run(tag('exists'))).toEqual(['Album', 'Book', 'Both'])
    expect(await run(tag('not-exists', ['album']))).toEqual(['Plain'])
  })

  it('an empty list matches nothing for "one of" and everything for "all of"', async () => {
    expect(await run(tag('has-any'))).toEqual([])
    expect(await run(tag('has-all'))).toEqual(['Album', 'Book', 'Both', 'Plain'])
  })

  it('the legacy single-tag shape still reads as "is one of"', async () => {
    expect(await run({ kind: 'tag', tag: 'book' })).toEqual(['Book', 'Both'])
  })
})

// The workspace's own structure is never a result (decided 2026-09-25).
const SYSTEM =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  '*** Plain\n' +
  heading(3, 'shelf', SEARCH, ':KIND: search\n') +
  heading(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
  '*** 2026\n**** September\n***** 25\n****** Written today\n' +
  heading(2, 'Schema', '00000000-0000-0000-0000-000000000007') +
  heading(3, 'Tags', '00000000-0000-0000-0000-000000000004') +
  '**** album\n' +
  heading(5, 'Fields', 'cc000000-0000-4000-a000-000400000001', ':KIND: fields\n') +
  heading(3, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(4, 'rating', 'a1000000-0000-4000-a000-000400000001', ':TYPE: number\n') +
  heading(5, 'Options', 'cc000000-0000-4000-a000-000400000002', ':KIND: options\n') +
  '****** five\n'

describe('the workspace\'s own structure', () => {
  it('is left out of results, and the user\'s blocks inside it are not', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-searchsys-'))
    try {
      const db = openDatabase(dir)
      try {
        const ctx: Ctx = { db, requestOrgSync: () => {} }
        loadWorkspace(db, SYSTEM)
        const hits = (await executeSearchQuery(ctx, SEARCH, { filter: tag('not-exists') }))
          .map((r) => r.block.content)
          .sort()
        expect(hits).toEqual(['Plain', 'Written today', 'five'])
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('renaming or deleting a tag named in a list', () => {
  it('rewrites every query naming it, in either shape', async () => {
    const [listed, legacy] = await withCtx((ctx) => {
      setSearchQuery(ctx, SEARCH, {
        filter: { kind: 'all', children: [tag('has-all', ['album', 'book'])] },
      })
      renameTag(ctx, 'album', 'record')
      const listed = getSearchQuery(ctx, SEARCH)
      setSearchQuery(ctx, SEARCH, { filter: { kind: 'tag', tag: 'book' } })
      renameTag(ctx, 'book', 'novel')
      return [listed, getSearchQuery(ctx, SEARCH)]
    })
    expect(listed?.filter).toEqual({
      kind: 'all',
      children: [{ kind: 'tag', op: 'has-all', tags: ['record', 'book'] }],
    })
    expect(legacy?.filter).toEqual({ kind: 'tag', tag: 'novel' })
  })

  it('counts a query naming it in a list', async () => {
    const usage = await withCtx((ctx) => {
      setSearchQuery(ctx, SEARCH, { filter: tag('has-any', ['book', 'album']) })
      return getTagUsage(ctx, 'album')
    })
    expect(usage.searchNodeCount).toBe(1)
  })
})
