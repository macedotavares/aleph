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
import { getOptionsContainer, getPropertyDefinition, updatePropertyDefinition } from '../services/blocks.js'
import { getSearchQuery, setSearchQuery } from '../services/search.js'
import { PROPERTY_TYPE_CAPABILITIES, optionsApply, suggestionsApply } from '@aleph/shared'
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


describe('a property whose values are nodes with a tag (Part 1, Stage 4)', () => {
  /** The search nodes in a definition's Options container, with their titles. */
  function sources(db: ReturnType<typeof openDatabase>, defId: string) {
    const container = getOptionsContainer(ctxFor(db), defId)
    return db
      .prepare(
        "SELECT b.id AS id, b.content AS title FROM placements p JOIN blocks b ON b.id = p.block_id " +
          "WHERE p.parent_id = ? AND b.kind = 'search' ORDER BY p.position ASC",
      )
      .all(container) as Array<{ id: string; title: string }>
  }

  it('writes the tag as a search in Options, and reports it', () => {
    const { def, found } = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const def = updatePropertyDefinition(ctxFor(db), NOTES, { valuesMode: 'tagged', valuesTag: 'project' })
      return { def, found: sources(db, NOTES).map((s) => ({ ...s, query: getSearchQuery(ctxFor(db), s.id) })) }
    })
    expect(def).toMatchObject({ valuesMode: 'tagged', valuesTag: 'project' })
    expect(found).toEqual([
      {
        id: expect.any(String),
        title: 'Nodes tagged project',
        query: { filter: { kind: 'all', children: [{ kind: 'tag', op: 'has-any', tags: ['project'] }] } },
      },
    ])
  })

  it('survives the org file', () => {
    const def = withDb((db) => {
      loadWorkspace(db, SOURCE)
      updatePropertyDefinition(ctxFor(db), NOTES, { valuesMode: 'tagged', valuesTag: 'project' })
      const text = serializeWorkspace(db)
      expect(text).toMatch(/:VALUES: tagged\n/)
      loadWorkspace(db, text)
      return getPropertyDefinition(ctxFor(db), NOTES)
    })
    expect(def).toMatchObject({ valuesMode: 'tagged', valuesTag: 'project' })
  })

  it('a new tag rewrites the tag clause and keeps the rest of the search', () => {
    const { query, titles } = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const ctx = ctxFor(db)
      updatePropertyDefinition(ctx, NOTES, { valuesMode: 'tagged', valuesTag: 'project' })
      const [source] = sources(db, NOTES)
      // The user narrows the options with a clause of their own.
      setSearchQuery(ctx, source!.id, {
        filter: {
          kind: 'all',
          children: [{ kind: 'tag', op: 'has-any', tags: ['project'] }, { kind: 'task', state: 'todo' }],
        },
      })
      updatePropertyDefinition(ctx, NOTES, { valuesTag: 'client' })
      return { query: getSearchQuery(ctx, source!.id), titles: sources(db, NOTES).map((s) => s.title) }
    })
    expect(query).toEqual({
      filter: {
        kind: 'all',
        children: [{ kind: 'tag', op: 'has-any', tags: ['client'] }, { kind: 'task', state: 'todo' }],
      },
    })
    expect(titles).toEqual(['Nodes tagged client'])
  })

  it('reports no tag for the other modes, and none before one is chosen', () => {
    const defs = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const ctx = ctxFor(db)
      const fixed = getPropertyDefinition(ctx, STATUS)
      const untagged = updatePropertyDefinition(ctx, NOTES, { valuesMode: 'tagged' })
      return { fixed, untagged }
    })
    expect(defs.fixed.valuesTag).toBeNull()
    expect(defs.untagged).toMatchObject({ valuesMode: 'tagged', valuesTag: null })
  })
})

describe('which types the declarations bind on', () => {
  // `:VALUES: fixed` and `:SUGGEST:` both put candidates in front of the user
  // while a value is typed. That means something only where the values are
  // strings the user authors, drawn from an open set.
  it('binds on the types whose values the user writes', () => {
    for (const type of ['text', 'number', 'url', 'location'] as const) {
      expect(optionsApply(type), type).toBe(true)
      expect(suggestionsApply(type), type).toBe(true)
    }
  })

  it('does not bind where the type already defines its values', () => {
    // boolean has exactly two, and they are always the same two. An Options
    // container there would invite "Maybe" into a boolean.
    expect(optionsApply('boolean')).toBe(false)
    expect(suggestionsApply('boolean')).toBe(false)
  })

  it('does not bind on a date, which is picked from the calendar', () => {
    expect(optionsApply('date')).toBe(false)
    expect(suggestionsApply('date')).toBe(false)
  })

  it('does not bind on a payload type', () => {
    for (const type of ['image', 'file'] as const) {
      expect(optionsApply(type), type).toBe(false)
      expect(suggestionsApply(type), type).toBe(false)
    }
  })

  it('covers every primitive type', () => {
    // A new type added to PrimitiveType has to make this choice explicitly
    // rather than inheriting whatever the lookup happens to return.
    expect(Object.keys(PROPERTY_TYPE_CAPABILITIES).sort()).toEqual(
      ['boolean', 'date', 'file', 'image', 'location', 'number', 'text', 'url'],
    )
  })

  it('does not create an Options container on a type that cannot use one', () => {
    const container = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const ctx = ctxFor(db)
      updatePropertyDefinition(ctx, NOTES, { type: 'date', valuesMode: 'fixed' })
      return getOptionsContainer(ctx, NOTES)
    })
    expect(container).toBeNull()
  })

  it('keeps the declaration and the container when the type stops supporting it', () => {
    // Nothing is destroyed by a setting change. Retyping to `date` stops the
    // list being enforced; retyping back brings all of it straight back.
    const { afterRetype, afterRestore, options } = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const ctx = ctxFor(db)
      const afterRetype = updatePropertyDefinition(ctx, STATUS, { type: 'date' })
      const stillThere = getOptionsContainer(ctx, STATUS)
      const afterRestore = updatePropertyDefinition(ctx, STATUS, { type: 'text' })
      return {
        afterRetype,
        afterRestore,
        options: stillThere,
      }
    })
    expect(afterRetype).toMatchObject({ type: 'date', valuesMode: 'fixed' })
    expect(options).toBe(CONTAINER)
    expect(afterRestore).toMatchObject({ type: 'text', valuesMode: 'fixed' })
  })

  it('writes the declaration to the org file even where it does not bind', () => {
    const out = withDb((db) => {
      loadWorkspace(db, SOURCE)
      updatePropertyDefinition(ctxFor(db), STATUS, { type: 'date' })
      return serializeWorkspace(db)
    })
    expect(out).toContain(':VALUES: fixed')
  })
})
