// A property's values can come from a search query.
//
// One of the two parity cases the user set on 2026-09-22
// (`docs/plans/tag-property-outline.md` §10a): "give a property a list of
// accepted [values] by assigning them a search query, typed under its
// respective configuration node." Since 2026-11-24 that property's Values
// are Nodes (a type of its own, Search result, from 2026-09-29 until then),
// and the search sits directly under the definition; a
// search inside a Fixed property's Options adds nothing, since Options hold
// values (docs/plans/property-types.md).
//
// This walks the production sequence with the SAME service calls the UI
// makes — `setBlockKind` + `setSearchQuery` are exactly what the context
// menu's "Turn into search node" runs — and then mirrors `resolveOptions`'
// dispatch (`src/lib/property-options.ts`) against real data, because that
// function lives in the renderer and reads the same rows through the same
// IPC.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { picksNodes, present, type BlockWithPlacement } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { createBlock } from '../services/block-edits.js'
import { getOptionsContainer, getPropertyDefinition, updatePropertyDefinition } from '../services/property-definitions.js'
import { getChildren } from '../services/child-rows.js'
import {
  executeSearchQuery,
  setBlockKind,
} from '../services/search.js'
import { getSearchQuery, setSearchQuery } from '../services/search-queries.js'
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
:TYPE: free
:MULTI: true
:END:
`

async function withCtx<T>(fn: (ctx: Ctx, db: ReturnType<typeof openDatabase>) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-optsearch-'))
  try {
    const db = openDatabase(dir)
    try {
      return await fn({ db, requestOrgSync: () => {} }, db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * `resolveOptions`' dispatch, against the main-process services.
 *   - Values · nodes         → the results of the definition's searches
 *   - Options, search        → nothing
 *   - Options, with children → its children
 *   - Options, leaf          → itself
 */
async function resolveOptionNames(ctx: Ctx, defId: string): Promise<string[]> {
  const def = getPropertyDefinition(ctx, defId)
  const nodes = picksNodes(def.type, def.valuesMode)
  const containerId = nodes ? defId : getOptionsContainer(ctx, defId)
  if (containerId === null) return []
  const out: BlockWithPlacement[] = []
  const seen = new Set<string>()
  for (const src of getChildren(ctx, containerId)) {
    let resolved: BlockWithPlacement[]
    if (src.block.kind === 'search') {
      const q = nodes ? getSearchQuery(ctx, src.block.id) : null
      resolved = q ? await executeSearchQuery(ctx, src.block.id, q) : []
    } else if (nodes) {
      resolved = []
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

/** Type a row under `parentId` and turn it into a search for #genre. */
function genreSearchUnder(ctx: Ctx, parentId: string): void {
  const row = createBlock(ctx, 'All genres', null, parentId, 'a0')
  setBlockKind(ctx, row.block.id, 'search')
  setSearchQuery(ctx, row.block.id, { filter: { kind: 'tag', op: 'has-any', tags: ['genre'] } })
}

describe('a search query supplies a property’s values', () => {
  it('resolves the search results as the choices', async () => {
    const names = await withCtx(async (ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      // 1. Values says the values are nodes a search finds.
      updatePropertyDefinition(ctx, GENRE, { valuesMode: 'nodes' })
      // 2. Type a row under the definition, then "Turn into search node":
      //    exactly the two service calls the context menu makes.
      const row = createBlock(ctx, 'All genres', null, GENRE, 'a0')
      setBlockKind(ctx, row.block.id, 'search')
      setSearchQuery(ctx, row.block.id, {
        filter: { kind: 'tag', op: 'has-any', tags: ['genre'] },
      } as never)
      return await resolveOptionNames(ctx, GENRE)
    })
    expect(names.sort()).toEqual(['Ambient', 'Jazz', 'Rock'])
  })

  it('tracks the query — a newly tagged block joins the options', async () => {
    // The point of a query over a list: nobody maintains the option set.
    const [before, after] = await withCtx(async (ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      updatePropertyDefinition(ctx, GENRE, { valuesMode: 'nodes' })
      genreSearchUnder(ctx, GENRE)
      const before = (await resolveOptionNames(ctx, GENRE)).length
      const fresh = createBlock(ctx, 'Dub', null, '00000000-0000-0000-0000-000000000008', 'z0')
      ctx.db
        .prepare('INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)')
        .run(fresh.block.id, 'genre', Date.now())
      return [before, (await resolveOptionNames(ctx, GENRE)).length] as const
    })
    expect(before).toBe(3)
    expect(after).toBe(4)
  })

  it('survives the org file and still resolves after a reload', async () => {
    // The whole reason stage 1 and 2 existed: an option source that the
    // file cannot hold is one the user loses on the next launch.
    const names = await withCtx(async (ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      updatePropertyDefinition(ctx, GENRE, { valuesMode: 'nodes' })
      genreSearchUnder(ctx, GENRE)
      loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      return await resolveOptionNames(ctx, GENRE)
    })
    expect(names.sort()).toEqual(['Ambient', 'Jazz', 'Rock'])
  })

  it('adds nothing from a search inside a Fixed property’s Options, which hold values', async () => {
    const names = await withCtx(async (ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      updatePropertyDefinition(ctx, GENRE, { valuesMode: 'fixed' })
      const containerId = present(getOptionsContainer(ctx, GENRE))
      createBlock(ctx, 'Folk', null, containerId, 'Z0')
      genreSearchUnder(ctx, containerId)
      return await resolveOptionNames(ctx, GENRE)
    })
    expect(names).toEqual(['Folk'])
  })
})
