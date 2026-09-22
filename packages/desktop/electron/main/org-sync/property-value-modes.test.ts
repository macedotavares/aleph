// What a property will accept as a value has to survive the org file.
//
// The declaration replaces an inference. Before it, the value editor read
// `optionsConstrained = resolvedOptions.length > 0`, so a definition that
// happened to gain a child silently became a constrained picker with no way
// to say otherwise. `:VALUES:` and `:SUGGEST:` are that declaration, and the
// `Options` container is the only place an option can live.
//
// CLAUDE.md is explicit that SQLite is derived and disposable: a declaration
// the file cannot hold is a declaration the user loses on the next save.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { getOptionsContainer, updatePropertyDefinition } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STATUS = 'a1000000-0000-4000-a000-000000000011'
const NOTES = 'a1000000-0000-4000-a000-000000000012'
const QUIET = 'a1000000-0000-4000-a000-000000000013'
const CONTAINER = 'a1000000-0000-4000-a000-0000000000c1'
const SEARCHER = 'a1000000-0000-4000-a000-0000000000c2'
const QUERY = '{"clauses":[{"kind":"tag","tag":"genre"}],"mode":"all"}'

/**
 * Three definitions, one per interesting declaration:
 *   status — fixed, with a real Options container
 *   notes  — no keys at all, i.e. every property as it was before the flags
 *   quiet  — suggestions explicitly off
 */
const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2026-09-11 Fri 14:07]
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: [2026-09-11 Fri 14:07]
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: [2026-09-11 Fri 14:07]
:END:
*** status
:PROPERTIES:
:ID: ${STATUS}
:CREATED: [2026-09-11 Fri 14:07]
:TYPE: text
:MULTI: false
:VALUES: fixed
:END:
**** Options
:PROPERTIES:
:ID: ${CONTAINER}
:CREATED: [2026-09-11 Fri 14:07]
:KIND: options
:END:
***** Backlog
***** Todo
***** All genres
:PROPERTIES:
:ID: ${SEARCHER}
:CREATED: [2026-09-11 Fri 14:07]
:KIND: search
:QUERY: ${QUERY}
:END:
*** notes
:PROPERTIES:
:ID: ${NOTES}
:CREATED: [2026-09-11 Fri 14:08]
:TYPE: text
:MULTI: false
:END:
**** a stray child
*** quiet
:PROPERTIES:
:ID: ${QUIET}
:CREATED: [2026-09-11 Fri 14:09]
:TYPE: text
:MULTI: false
:SUGGEST: false
:END:
`

function withDb<T>(fn: (db: ReturnType<typeof openDatabase>) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-valuemodes-'))
  try {
    const db = openDatabase(dir)
    try {
      return fn(db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function ctxFor(db: ReturnType<typeof openDatabase>): Ctx {
  return { db, requestOrgSync: () => {} }
}

interface DeclRow { id: string; values_mode: string; suggest_saved: number }

function declarations(db: ReturnType<typeof openDatabase>): Record<string, DeclRow> {
  const out: Record<string, DeclRow> = {}
  for (const r of db
    .prepare('SELECT id, values_mode, suggest_saved FROM property_definitions')
    .all() as DeclRow[]) {
    out[r.id] = r
  }
  return out
}

describe('the value-mode declaration survives the org file', () => {
  it('reads :VALUES: and :SUGGEST: off the definition', () => {
    const decls = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return declarations(db)
    })
    expect(decls[STATUS]).toMatchObject({ values_mode: 'fixed', suggest_saved: 1 })
    expect(decls[QUIET]).toMatchObject({ values_mode: 'freeform', suggest_saved: 0 })
  })

  it('treats a definition with no keys as freeform with suggestions on', () => {
    // The whole installed base. This pair is exactly what every property did
    // before the declaration existed, so no property changes behaviour when
    // the flags arrive.
    const decls = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return declarations(db)
    })
    expect(decls[NOTES]).toMatchObject({ values_mode: 'freeform', suggest_saved: 1 })
  })

  it('does not write the keys onto definitions that use the defaults', () => {
    // 52 definitions times two lines of drawer noise nobody asked for. The
    // absent key IS the default, so the file only records departures from it.
    const out = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return serializeWorkspace(db)
    })
    const lines = out.split('\n')
    const at = lines.indexOf('*** notes')
    const drawerEnd = lines.indexOf(':END:', at)
    const drawer = lines.slice(at, drawerEnd)
    expect(drawer.some(l => l.startsWith(':VALUES:'))).toBe(false)
    expect(drawer.some(l => l.startsWith(':SUGGEST:'))).toBe(false)
  })

  it('writes back only the declarations that depart from the default', () => {
    const out = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return serializeWorkspace(db)
    })
    expect(out).toContain(':VALUES: fixed\n')
    expect(out).toContain(':SUGGEST: false\n')
    expect(out).not.toContain(':VALUES: freeform')
    expect(out).not.toContain(':SUGGEST: true')
  })

  it('keeps the Options container, its :KIND: and its sources', () => {
    const rows = withDb((db) => {
      loadWorkspace(db, SOURCE)
      loadWorkspace(db, serializeWorkspace(db))
      return db
        .prepare(
          'SELECT b.id AS id, b.content AS content, b.kind AS kind, p.parent_id AS parent, ' +
            'q.query_json AS query ' +
            'FROM blocks b JOIN placements p ON p.block_id = b.id ' +
            'LEFT JOIN block_search_queries q ON q.block_id = b.id ' +
            'WHERE p.parent_id IN (?, ?) ORDER BY p.position ASC',
        )
        .all(STATUS, CONTAINER) as Array<{
        id: string
        content: string
        kind: string | null
        parent: string
        query: string | null
      }>
    })
    const container = rows.find(r => r.id === CONTAINER)
    expect(container).toMatchObject({ kind: 'options', parent: STATUS, content: 'Options' })
    const inside = rows.filter(r => r.parent === CONTAINER)
    expect(inside.map(r => r.content)).toEqual(['Backlog', 'Todo', 'All genres'])
    expect(inside.find(r => r.id === SEARCHER)).toMatchObject({ kind: 'search', query: QUERY })
  })

  it('leaves a freeform definition with children holding no options', () => {
    // The regression test for the trap. `notes` has a child and is freeform,
    // so it has no Options container and therefore no options — whatever the
    // child count says.
    const container = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return getOptionsContainer(ctxFor(db), NOTES)
    })
    expect(container).toBeNull()
  })

  it('is byte-stable across a flush-reload-flush cycle', () => {
    const [once, twice] = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const first = serializeWorkspace(db)
      loadWorkspace(db, first)
      return [first, serializeWorkspace(db)] as const
    })
    expect(twice).toBe(once)
  })
})

describe('declaring a property fixed, and taking it back', () => {
  it('creates the Options container on the way to fixed', () => {
    const [before, after] = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const ctx = ctxFor(db)
      const b = getOptionsContainer(ctx, NOTES)
      updatePropertyDefinition(ctx, NOTES, { valuesMode: 'fixed' })
      return [b, getOptionsContainer(ctx, NOTES)] as const
    })
    expect(before).toBeNull()
    expect(after).not.toBeNull()
  })

  it('does not create a second container when set to fixed twice', () => {
    const count = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const ctx = ctxFor(db)
      updatePropertyDefinition(ctx, NOTES, { valuesMode: 'fixed' })
      updatePropertyDefinition(ctx, NOTES, { valuesMode: 'fixed' })
      return (
        db
          .prepare(
            'SELECT COUNT(*) AS n FROM placements p JOIN blocks b ON b.id = p.block_id ' +
              "WHERE p.parent_id = ? AND b.kind = 'options'",
          )
          .get(NOTES) as { n: number }
      ).n
    })
    expect(count).toBe(1)
  })

  it('keeps the container and its options when set back to freeform', () => {
    // The container holds real user blocks. Going back to freeform stops the
    // list being enforced; it does not destroy it, and choosing fixed again
    // finds it intact.
    const { container, options } = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const ctx = ctxFor(db)
      updatePropertyDefinition(ctx, STATUS, { valuesMode: 'freeform' })
      return {
        container: getOptionsContainer(ctx, STATUS),
        options: (
          db
            .prepare(
              'SELECT b.content AS content FROM placements p JOIN blocks b ON b.id = p.block_id ' +
                'WHERE p.parent_id = ? ORDER BY p.position ASC',
            )
            .all(CONTAINER) as Array<{ content: string }>
        ).map(r => r.content),
      }
    })
    expect(container).toBe(CONTAINER)
    expect(options).toEqual(['Backlog', 'Todo', 'All genres'])
  })

  it('a patch changes one field and leaves the declaration alone', () => {
    // The hazard the patch shape exists to remove: a chip that only sets the
    // type used to resend name/type/multi, and anything it forgot was reset.
    const def = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return updatePropertyDefinition(ctxFor(db), STATUS, { type: 'number' })
    })
    expect(def).toMatchObject({
      name: 'status',
      type: 'number',
      valuesMode: 'fixed',
      suggestSaved: true,
    })
  })

  it('survives the org file after being declared fixed in the app', () => {
    const decls = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const ctx = ctxFor(db)
      updatePropertyDefinition(ctx, NOTES, { valuesMode: 'fixed', suggestSaved: false })
      loadWorkspace(db, serializeWorkspace(db))
      return declarations(db)
    })
    expect(decls[NOTES]).toMatchObject({ values_mode: 'fixed', suggest_saved: 0 })
  })
})
