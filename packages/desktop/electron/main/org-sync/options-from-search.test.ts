// A property's options can come from a search query.
//
// One of the two parity cases the user set on 2026-09-22
// (`docs/plans/tag-property-outline.md` §10a): "give a property a list of
// accepted [values] by assigning them a search query, typed under its
// respective configuration node."
//
// This walks the production sequence with the SAME service calls the UI
// makes — `setBlockKind` + `setSearchQuery` are exactly what the context
// menu's "Turn into search node" runs — and then mirrors `resolveOptions`'
// three-way source dispatch (`src/lib/property-options.ts`) against real
// data, because that function lives in the renderer and reads the same
// rows through the same IPC.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BlockWithPlacement } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import {
  createBlock,
  getOptionsContainer,
  updatePropertyDefinition,
} from '../services/blocks.js'
import { getChildren } from '../services/placements.js'
import {
  executeSearchQuery,
  getSearchQuery,
  setBlockKind,
  setSearchQuery,
} from '../services/search.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const GENRE = 'a1000000-0000-4000-a000-000000000021'
const STAMP = '[2026-09-22 Tue 15:01]'

/** Three blocks tagged #genre, and a `genre` property to constrain. */
const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: ${STAMP}
:END:
*** Rock  :genre:
:PROPERTIES:
:ID: aa000000-0000-4000-a000-000100000001
:CREATED: ${STAMP}
:END:
*** Jazz  :genre:
:PROPERTIES:
:ID: aa000000-0000-4000-a000-000100000002
:CREATED: ${STAMP}
:END:
*** Ambient  :genre:
:PROPERTIES:
:ID: aa000000-0000-4000-a000-000100000003
:CREATED: ${STAMP}
:END:
*** Not a genre
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** genre
:PROPERTIES:
:ID: ${GENRE}
:CREATED: ${STAMP}
:TYPE: text
:MULTI: true
:END:
`

function withCtx<T>(fn: (ctx: Ctx, db: ReturnType<typeof openDatabase>) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-optsearch-'))
  try {
    const db = openDatabase(dir)
    try {
      return fn({ db, requestOrgSync: () => {} }, db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * `resolveOptions`' dispatch, against the main-process services.
 *   - search-kind source   → its results
 *   - source with children → its children
 *   - leaf source          → itself
 */
function resolveOptionNames(ctx: Ctx, defId: string): string[] {
  const containerId = getOptionsContainer(ctx, defId)
  if (containerId === null) return []
  const out: BlockWithPlacement[] = []
  const seen = new Set<string>()
  for (const src of getChildren(ctx, containerId)) {
    let resolved: BlockWithPlacement[]
    if (src.block.kind === 'search') {
      const q = getSearchQuery(ctx, src.block.id)
      resolved = q ? executeSearchQuery(ctx, src.block.id, q) : []
    } else {
      const kids = getChildren(ctx, src.block.id)
      resolved = kids.length > 0 ? kids : [src]
    }
    for (const b of resolved) {
      if (seen.has(b.block.id)) continue
      seen.add(b.block.id)
      out.push(b)
    }
  }
  return out.map(b => b.block.content)
}

describe('a search query supplies a property’s options', () => {
  it('resolves the search results as the option set', () => {
    const names = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      // 1. Declare the property fixed — this is what creates the container.
      updatePropertyDefinition(ctx, GENRE, { valuesMode: 'fixed' })
      const containerId = getOptionsContainer(ctx, GENRE)!
      // 2. Type a row under it, then "Turn into search node": exactly the
      //    two service calls the context menu makes.
      const row = createBlock(ctx, 'All genres', null, containerId, 'a0')
      setBlockKind(ctx, row.block.id, 'search')
      setSearchQuery(ctx, row.block.id, {
        filter: { kind: 'tag', tag: 'genre' },
      } as never)
      return resolveOptionNames(ctx, GENRE)
    })
    expect(names.sort()).toEqual(['Ambient', 'Jazz', 'Rock'])
  })

  it('tracks the query — a newly tagged block joins the options', () => {
    // The point of a query over a list: nobody maintains the option set.
    const [before, after] = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      updatePropertyDefinition(ctx, GENRE, { valuesMode: 'fixed' })
      const containerId = getOptionsContainer(ctx, GENRE)!
      const row = createBlock(ctx, 'All genres', null, containerId, 'a0')
      setBlockKind(ctx, row.block.id, 'search')
      setSearchQuery(ctx, row.block.id, { filter: { kind: 'tag', tag: 'genre' } } as never)
      const before = resolveOptionNames(ctx, GENRE).length
      const fresh = createBlock(ctx, 'Dub', null, '00000000-0000-0000-0000-000000000008', 'z0')
      ctx.db
        .prepare('INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)')
        .run(fresh.block.id, 'genre', Date.now())
      return [before, resolveOptionNames(ctx, GENRE).length] as const
    })
    expect(before).toBe(3)
    expect(after).toBe(4)
  })

  it('survives the org file and still resolves after a reload', () => {
    // The whole reason stage 1 and 2 existed: an option source that the
    // file cannot hold is one the user loses on the next launch.
    const names = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      updatePropertyDefinition(ctx, GENRE, { valuesMode: 'fixed' })
      const containerId = getOptionsContainer(ctx, GENRE)!
      const row = createBlock(ctx, 'All genres', null, containerId, 'a0')
      setBlockKind(ctx, row.block.id, 'search')
      setSearchQuery(ctx, row.block.id, { filter: { kind: 'tag', tag: 'genre' } } as never)
      loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      return resolveOptionNames(ctx, GENRE)
    })
    expect(names.sort()).toEqual(['Ambient', 'Jazz', 'Rock'])
  })
})
