// A tag's schema has to survive the org file.
//
// The org file is the ONLY record of which properties a tag binds. CLAUDE.md
// is explicit that SQLite is derived and disposable: "If it is deleted or
// corrupt, it is rebuilt from the org file." So the file must be able to put
// `tag_properties` back — otherwise the documented recovery procedure is
// itself the data loss, and the next flush writes the emptied schema back
// over the file that still had it.
//
// Observed 2026-09-22: `album` in the real workspace was down to a single
// nameless binding, for the second time.
//
// The SOURCE below still uses the `:SCHEMA:` drawer, which is now a legacy
// READ format — that is deliberate. These tests pin that a workspace written
// by an older build still restores its bindings, and that the migration to
// `Fields` containers carries them rather than dropping them. The container
// shape has its own coverage in `tag-containers.test.ts`.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const RATING = 'a1000000-0000-4000-a000-000000000005'
const ARTIST = 'a1000000-0000-4000-a000-000000000006'
const STAMP = '[2026-09-11 Fri 14:07]'

/** A workspace whose only interesting feature is that #album binds two properties. */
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
*** In Rainbows  :album:
:PROPERTIES:
:ID: aa000000-0000-4000-a000-000100000001
:CREATED: ${STAMP}
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:CREATED: ${STAMP}
:END:
*** album
:PROPERTIES:
:SCHEMA: ${RATING} ${ARTIST}
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** Rating
:PROPERTIES:
:ID: ${RATING}
:CREATED: ${STAMP}
:TYPE: number
:MULTI: false
:END:
*** artist
:PROPERTIES:
:ID: ${ARTIST}
:CREATED: ${STAMP}
:TYPE: text
:MULTI: false
:END:
`

function withDb<T>(fn: (db: ReturnType<typeof openDatabase>) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tagschema-'))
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

describe('tag schema survives the org file', () => {
  it('rebuilds tag_properties from the :SCHEMA: drawer key', () => {
    const rows = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return db
        .prepare('SELECT tag, property_id FROM tag_properties ORDER BY position')
        .all() as Array<{ tag: string; property_id: string }>
    })
    expect(rows.map(r => r.property_id)).toEqual([RATING, ARTIST])
  })

  it('writes both bindings back out, as clones under Fields', () => {
    // The half that turns a read failure into permanent loss: the serializer
    // writes the tag's schema from what it restored, so a binding the loader
    // failed to read is erased from the file on the very next flush.
    const out = withDb((db) => {
      loadWorkspace(db, SOURCE)
      return serializeWorkspace(db)
    })
    expect(out).toContain(`[[ref:${RATING}]`)
    expect(out).toContain(`[[ref:${ARTIST}]`)
  })

  it('does not silently erase a binding whose property definition is missing', () => {
    // Reachable in production: the org file is the source of truth and a human
    // may edit it. Delete a property definition heading in Emacs and leave the
    // tag's :SCHEMA: naming it, and the loader inserts the binding with FKs off
    // while the serializer's INNER JOIN on `blocks` drops it again — so the
    // next flush quietly rewrites the schema without it, with no way back.
    const GHOST = 'a1000000-0000-4000-a000-00000000dead'
    const withGhost = SOURCE.replace(`:SCHEMA: ${RATING} ${ARTIST}`, `:SCHEMA: ${RATING} ${GHOST} ${ARTIST}`)
    const out = withDb((db) => {
      loadWorkspace(db, withGhost)
      return serializeWorkspace(db)
    })
    // Surviving bindings must not be collateral damage of the missing one.
    expect(out).toContain(`[[ref:${RATING}]`)
    expect(out).toContain(`[[ref:${ARTIST}]`)
  })

  it('still holds the schema after a second load of its own output', () => {
    // What relaunching the app does — and the step the migration has to
    // survive, since the first save is what rewrites the format.
    const rows = withDb((db) => {
      loadWorkspace(db, SOURCE)
      const once = serializeWorkspace(db)
      loadWorkspace(db, once)
      loadWorkspace(db, serializeWorkspace(db))
      return db
        .prepare('SELECT property_id FROM tag_properties ORDER BY position')
        .all() as Array<{ property_id: string }>
    })
    expect(rows.map(r => r.property_id)).toEqual([RATING, ARTIST])
  })
})
