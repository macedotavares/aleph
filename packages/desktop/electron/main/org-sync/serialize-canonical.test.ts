// Two ways a block used to lose data on save (found planning O7,
// docs/plans/o7-home-and-library.md).
//
// 1. A clone's full heading was written at its earliest-inserted placement,
//    and placements under a trashed parent were counted. With the earliest
//    one under a trashed parent, the heading was written nowhere: the other
//    places got link lines, and the reload brought back a bare label.
// 2. A block a saved search targets kept no :ID: unless something else
//    linked to it, so it came back under a fresh id and the clause found
//    nothing.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { getChildren } from '../services/placements.js'
import { getSearchQuery } from '../services/search.js'
import { trashBlock } from '../services/trash.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { withoutPropertyDrawers } from './test-support.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const PARENT = 'ff000000-0000-4000-a000-000000000001'
const CLONE = 'ff000000-0000-4000-a000-000000000002'
const OTHER = 'ff000000-0000-4000-a000-000000000003'
const SEARCH = 'ff000000-0000-4000-a000-000000000004'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer(LIBRARY)}`

function withCtx<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-canonical-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const contents = (ctx: Ctx, parent: string) => getChildren(ctx, parent).map(c => c.block.content)

describe('a clone whose first place is under a trashed parent', () => {
  // The clone's full heading comes first in the file, under Parent, so its
  // placement there is the earliest inserted.
  const SOURCE =
    HEAD +
    `*** Parent
${drawer(PARENT)}**** Clone
${drawer(CLONE)}***** its child
*** Other
${drawer(OTHER)}**** [[id:${CLONE}][Clone]]
`

  it('keeps its heading and children, written at a place still in the outline', () => {
    const text = withCtx(SOURCE, ctx => {
      trashBlock(ctx, PARENT)
      return serializeWorkspace(ctx.db)
    })
    expect(text).not.toContain('*** Parent')
    // Other and the clone are plain now (one place each, nothing links to
    // them), so neither keeps a drawer: found again by their text.
    expect(withoutPropertyDrawers(text)).toContain('*** Other\n**** Clone\n***** its child\n')
    withCtx(text, ctx => {
      const idOf = (content: string) =>
        ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(content) as string
      expect(contents(ctx, idOf('Other'))).toEqual(['Clone'])
      expect(contents(ctx, idOf('Clone'))).toEqual(['its child'])
    })
  })
})

describe('a block a saved search targets', () => {
  it('keeps its :ID:, so the clause still finds it after a reload', () => {
    const query = JSON.stringify({ filter: { kind: 'relation', relation: 'child-of', target: OTHER } })
    // `Other` is plain: nothing links to it but the search.
    const source =
      HEAD +
      `*** Other
${drawer(OTHER)}**** a child
*** Finder
:PROPERTIES:
:ID: ${SEARCH}
:CREATED: ${STAMP}
:KIND: search
:QUERY: ${query}
:END:
`
    const text = withCtx(source, ctx => serializeWorkspace(ctx.db))
    expect(text).toContain(`*** Other\n${drawer(OTHER)}`)
    withCtx(text, ctx => {
      const q = getSearchQuery(ctx, SEARCH)
      expect(q?.filter).toMatchObject({ kind: 'relation', target: OTHER })
      expect(contents(ctx, OTHER)).toEqual(['a child'])
    })
  })
})
