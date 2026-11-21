// A property's options have to survive the org file.
//
// Stage 3 made a property definition's OPTIONS be blocks, with no `:OPTIONS:`
// drawer and no options column. Since 2026-09-22 they are the children of the
// definition's `Options` container (`:KIND: options`,
// docs/plans/property-value-modes.md): a definition's direct children are
// ordinary rows, and nothing is an option outside the container. The
// serializer once synthesised the Properties anchor's children from
// `property_definitions` and returned without walking what sat under them, so
// every option was erased on the next flush.
//
// CLAUDE.md is explicit that SQLite is derived and disposable: "If it is
// deleted or corrupt, it is rebuilt from the org file." An option that the
// file cannot hold is an option the user loses on the next save.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STATUS = 'a1000000-0000-4000-a000-000000000011'
const PRIORITY = 'a1000000-0000-4000-a000-000000000012'
const OPTIONS = 'a1000000-0000-4000-a000-0000000000c1'
const DOING = 'a1000000-0000-4000-a000-0000000000d1'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const STAMP = '[2026-09-11 Fri 14:07]'

/**
 * A workspace whose only interesting feature is that `status` owns three
 * options and `priority` owns none.
 *
 * `Doing` carries an `:ID:` because the sole task block uses it as a ref
 * value. `Backlog` and `Todo` deliberately carry none, so the test also pins
 * that an option with no id in the file survives on content and position
 * alone.
 */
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
*** Ship the thing
:PROPERTIES:
:ID: aa000000-0000-4000-a000-000100000001
:CREATED: ${STAMP}
:status: [[id:${DOING}][Doing]]
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** status
:PROPERTIES:
:ID: ${STATUS}
:CREATED: [2026-09-11 Fri 14:07]
:TYPE: free
:MULTI: false
:END:
**** Options
:PROPERTIES:
:ID: ${OPTIONS}
:CREATED: ${STAMP}
:KIND: options
:END:
***** Backlog
***** Todo
***** Doing
:PROPERTIES:
:ID: ${DOING}
:CREATED: ${STAMP}
:END:
*** priority
:PROPERTIES:
:ID: ${PRIORITY}
:CREATED: [2026-09-11 Fri 14:08]
:TYPE: free
:MULTI: false
:END:
`

function withDb<T>(fn: (db: ReturnType<typeof openDatabase>) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-propoptions-'))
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

/** The Options container's child placements, which is what `resolveOptions` reads. */
function optionsOf(db: ReturnType<typeof openDatabase>, containerId: string): string[] {
  return (
    db
      .prepare(
        'SELECT b.content AS content FROM placements p JOIN blocks b ON b.id = p.block_id ' +
          'WHERE p.parent_id = ? ORDER BY p.position ASC',
      )
      .all(containerId) as Array<{ content: string }>
  ).map(r => r.content)
}

/**
 * The other two option SOURCES `resolveOptions` dispatches on: a search block,
 * whose results are the options, and a clone of a block that lives elsewhere.
 * Neither is a plain leaf, and both carry state — `:KIND:` / `:QUERY:`, and an
 * `is_reference` placement — that only the main tree pass knows how to load.
 */
const QUERY = '{"clauses":[{"kind":"tag","tag":"genre"}],"mode":"all"}'
const GENRES = 'a1000000-0000-4000-a000-0000000000f1'
const ROCK = 'a1000000-0000-4000-a000-0000000000f2'

const RICH_SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Home
:PROPERTIES:
:ID: ${HOME}
:CREATED: ${STAMP}
:END:
*** Rock
:PROPERTIES:
:ID: ${ROCK}
:CREATED: ${STAMP}
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** genre
:PROPERTIES:
:ID: ${STATUS}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: true
:END:
**** Options
:PROPERTIES:
:ID: ${OPTIONS}
:CREATED: ${STAMP}
:KIND: options
:END:
***** All genres
:PROPERTIES:
:ID: ${GENRES}
:CREATED: ${STAMP}
:KIND: search
:QUERY: ${QUERY}
:END:
***** [[ref:${ROCK}][Rock]]
`

describe('the other option sources survive the org file', () => {
  it('keeps a search block’s kind and query under the definition', () => {
    const row = withDb((db) => {
      loadWorkspace(db, RICH_SOURCE)
      loadWorkspace(db, serializeWorkspace(db))
      return db
        .prepare(
          'SELECT b.kind AS kind, q.query_json AS query, p.parent_id AS parent ' +
            'FROM blocks b LEFT JOIN block_search_queries q ON q.block_id = b.id ' +
            'LEFT JOIN placements p ON p.block_id = b.id WHERE b.id = ?',
        )
        .get(GENRES) as { kind: string | null; query: string | null; parent: string | null }
    })
    expect(row.parent).toBe(OPTIONS)
    expect(row.kind).toBe('search')
    expect(row.query).toBe(QUERY)
  })

  it('keeps a cloned option source as a reference placement', () => {
    const rows = withDb((db) => {
      loadWorkspace(db, RICH_SOURCE)
      loadWorkspace(db, serializeWorkspace(db))
      return db
        .prepare('SELECT parent_id, is_reference FROM placements WHERE block_id = ? ORDER BY rowid')
        .all(ROCK) as Array<{ parent_id: string; is_reference: number }>
    })
    // Still in Home, and still referenced by the Options container, where it
    // stays a reference. Two places, so the Library files it as well (O7).
    expect(rows.map(r => r.parent_id).sort()).toEqual([HOME, LIBRARY, OPTIONS].sort())
    expect(rows.find(r => r.parent_id === OPTIONS)?.is_reference).toBe(1)
  })

  it('is byte-stable across a flush-reload-flush cycle', () => {
    const [once, twice] = withDb((db) => {
      loadWorkspace(db, RICH_SOURCE)
      const first = serializeWorkspace(db)
      loadWorkspace(db, first)
      return [first, serializeWorkspace(db)] as const
    })
    expect(twice).toBe(once)
  })
})

describe('property options survive the org file', () => {
  it('loads a property definition’s Options container as its options', () => {
    const options = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return optionsOf(db, OPTIONS)
    })
    expect(options).toEqual(['Backlog', 'Todo', 'Doing'])
  })

  it('writes the options back out under their definition', () => {
    const out = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return serializeWorkspace(db)
    })
    // Level 5: Properties is level 2, so the def sits at level 3, its Options
    // container at 4 and the options one below that, each a heading of its
    // own (`Doing` too, which the value names: an option keeps its home in its
    // field's Options and files by no field, docs/plans/exact-clones.md).
    expect(out).toContain('\n**** Options\n')
    expect(out).toContain('\n***** Backlog\n')
    expect(out).toContain('\n***** Todo\n')
    expect(out).toContain('\n***** Doing\n')
  })

  it('still has the options after a second load of its own output', () => {
    // What relaunching the app does. A single missing recursion turns one
    // relaunch into permanent loss, so the flush-reload cycle is the test.
    const options = withDb((db) => {
      loadWorkspace(db, SOURCE)
      loadWorkspace(db, serializeWorkspace(db))
      return optionsOf(db, OPTIONS)
    })
    expect(options).toEqual(['Backlog', 'Todo', 'Doing'])
  })

  it('keeps the value pointing at the option it was set to', () => {
    // `Doing` is a ref value, so losing it from the file breaks the value on
    // the block too: the resurrection pass rebuilds the dangling target as a
    // Library stub, and the option and the value drift apart.
    const value = withDb((db) => {
      loadWorkspace(db, SOURCE)
      loadWorkspace(db, serializeWorkspace(db))
      const row = db
        .prepare(
          'SELECT v.ref_block_id AS ref FROM block_property_values v ' +
            'JOIN block_properties bp ON bp.id = v.property_id WHERE bp.property_id = ?',
        )
        .get(STATUS) as { ref: string | null } | undefined
      return row?.ref ?? null
    })
    expect(value).toBe(DOING)
    // Its one place is its row in the Options container: the value names it
    // without filing it in the Library.
    const parents = withDb((db) => {
      loadWorkspace(db, SOURCE)
      loadWorkspace(db, serializeWorkspace(db))
      return (
        db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').all(DOING) as
          Array<{ parent_id: string | null }>
      ).map(r => r.parent_id)
    })
    expect(parents).toEqual([OPTIONS])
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

  it('writes nothing extra for a definition with no options', () => {
    const out = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return serializeWorkspace(db)
    })
    const lines = out.split('\n')
    const at = lines.findIndex(l => l === '*** priority')
    expect(at).toBeGreaterThan(-1)
    // Drawer, then the next heading at its level or above — no synthesised
    // child under a bare def.
    const rest = lines.slice(at + 1)
    const next = rest.findIndex(l => /^\*{1,3} /.test(l))
    expect(rest.slice(0, next === -1 ? undefined : next).filter(l => l.startsWith('****'))).toEqual([])
  })
})
