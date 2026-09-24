// Tags and Properties live under the Schema anchor, and schema blocks are not
// filed in the Library.
//
// Both halves are one-way format transitions, so the only file shape that has
// to keep working is the one every existing workspace carries: Tags and
// Properties as direct children of Root, with a property definition that
// picked up a Library placement from `convertToClone` along the way. The
// standard is that no production path loses data — the move has to carry the
// whole subtree, and unfiling a definition must not unmake it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  SCHEMA_BLOCK_ID,
  TAGS_BLOCK_ID,
} from '@aleph/org'
import { dropSchemaBlocksFromLibrary } from '../services/schema-blocks.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STATUS = 'a1000000-0000-4000-a000-000000000021'
const TASK = 'aa000000-0000-4000-a000-000100000001'
const DOING = 'aa000000-0000-4000-a000-000100000009'
const STAMP = '[2026-09-11 Fri 14:07]'

/**
 * A workspace in the pre-Schema shape.
 *
 * `status` appears three times over: as the definition under the Properties
 * anchor, as a binding inside #task's `Fields` container, and — the part this
 * file is about — as a Library entry of its own, which is what the real
 * workspace grew for `difficulty` and `company`.
 */
const LEGACY = `* Root
:PROPERTIES:
:ID: ${ROOT_BLOCK_ID}
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: ${LIBRARY_BLOCK_ID}
:CREATED: ${STAMP}
:END:
*** Write the thing  :task:
:PROPERTIES:
:ID: ${TASK}
:CREATED: ${STAMP}
:status: [[id:${DOING}][Doing]]
:END:
*** Doing
:PROPERTIES:
:ID: ${DOING}
:CREATED: ${STAMP}
:END:
*** [[id:${STATUS}][status]]
** Tags
:PROPERTIES:
:ID: ${TAGS_BLOCK_ID}
:CREATED: ${STAMP}
:END:
*** task
**** Fields
:PROPERTIES:
:ID: cc000000-0000-4000-a000-000000000001
:CREATED: ${STAMP}
:KIND: fields
:END:
***** [[ref:${STATUS}][status]]
** Properties
:PROPERTIES:
:ID: ${PROPERTIES_BLOCK_ID}
:CREATED: ${STAMP}
:END:
*** status
:PROPERTIES:
:ID: ${STATUS}
:CREATED: ${STAMP}
:TYPE: text
:MULTI: false
:END:
**** Doing
`

function withDb<T>(fn: (db: ReturnType<typeof openDatabase>) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-schema-'))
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

function parentsOf(db: ReturnType<typeof openDatabase>, blockId: string): string[] {
  return (
    db
      .prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY rowid')
      .all(blockId) as Array<{ parent_id: string | null }>
  ).map(r => r.parent_id ?? '')
}

describe('the Schema anchor', () => {
  it('adopts Tags and Properties from a file that has them under Root', () => {
    const [tags, props, schema] = withDb((db) => {
      loadWorkspace(db, LEGACY)
      return [
        parentsOf(db, TAGS_BLOCK_ID),
        parentsOf(db, PROPERTIES_BLOCK_ID),
        parentsOf(db, SCHEMA_BLOCK_ID),
      ] as const
    })
    expect(tags).toEqual([SCHEMA_BLOCK_ID])
    expect(props).toEqual([SCHEMA_BLOCK_ID])
    expect(schema).toEqual([ROOT_BLOCK_ID])
  })

  it('carries the whole subtree across the move', () => {
    // The move is an UPDATE of the anchor's own placement. Children reference
    // the parent BLOCK, so nothing below should notice — but a
    // delete-and-reinsert would have taken the subtree with it.
    const { tagBound, defType, options } = withDb((db) => {
      loadWorkspace(db, LEGACY)
      return {
        tagBound: db
          .prepare('SELECT tag, property_id FROM tag_properties')
          .all() as Array<{ tag: string; property_id: string }>,
        defType: db.prepare('SELECT type FROM property_definitions WHERE id = ?').get(STATUS) as
          | { type: string }
          | undefined,
        options: db
          .prepare('SELECT COUNT(*) AS n FROM placements WHERE parent_id = ?')
          .get(STATUS) as { n: number },
      }
    })
    expect(tagBound).toEqual([{ tag: 'task', property_id: STATUS }])
    expect(defType?.type).toBe('text')
    expect(options.n).toBe(1)
  })

  it('writes the nested shape back out', () => {
    const out = withDb((db) => {
      loadWorkspace(db, LEGACY)
      return serializeWorkspace(db)
    })
    expect(out).toContain(`** Schema\n:PROPERTIES:\n:ID: ${SCHEMA_BLOCK_ID}\n`)
    expect(out).toContain(`*** Tags\n:PROPERTIES:\n:ID: ${TAGS_BLOCK_ID}\n`)
    expect(out).toContain(`*** Properties\n:PROPERTIES:\n:ID: ${PROPERTIES_BLOCK_ID}\n`)
    // Neither survives at the old depth.
    expect(out).not.toContain('\n** Tags\n')
    expect(out).not.toContain('\n** Properties\n')
  })

  it('is byte-stable once it has written the new shape', () => {
    const [once, twice] = withDb((db) => {
      loadWorkspace(db, LEGACY)
      const first = serializeWorkspace(db)
      loadWorkspace(db, first)
      return [first, serializeWorkspace(db)] as const
    })
    expect(twice).toBe(once)
  })

  it('keeps the anchor out of the trash', () => {
    const rows = withDb((db) => {
      loadWorkspace(db, LEGACY)
      db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(
        SCHEMA_BLOCK_ID,
        Date.now(),
      )
      loadWorkspace(db, serializeWorkspace(db))
      return db.prepare('SELECT COUNT(*) AS n FROM trash WHERE block_id = ?').get(SCHEMA_BLOCK_ID) as {
        n: number
      }
    })
    expect(rows.n).toBe(0)
  })
})

describe('schema blocks are not filed in the Library', () => {
  it('unfiles a definition that a legacy file lists there', () => {
    const parents = withDb((db) => {
      loadWorkspace(db, LEGACY)
      return parentsOf(db, STATUS)
    })
    expect(parents).not.toContain(LIBRARY_BLOCK_ID)
    // Still under the Properties anchor, so it is still in the tree.
    expect(parents).toContain(PROPERTIES_BLOCK_ID)
  })

  it('leaves the property working everywhere it is used', () => {
    // The whole point of the rule: the Library's child list loses an entry,
    // and nothing else changes. `Write the thing` still carries `status`, and
    // the value still points at the block it named.
    const { value, out } = withDb((db) => {
      loadWorkspace(db, LEGACY)
      loadWorkspace(db, serializeWorkspace(db))
      return {
        value: db
          .prepare(
            'SELECT v.value AS value, v.ref_block_id AS ref FROM block_property_values v ' +
              'JOIN block_properties p ON p.id = v.property_id ' +
              'WHERE p.block_id = ? AND p.property_id = ?',
          )
          .get(TASK, STATUS) as { value: string; ref: string | null } | undefined,
        out: serializeWorkspace(db),
      }
    })
    expect(value?.value).toBe('Doing')
    expect(value?.ref).toBe(DOING)
    expect(out).toContain(`:status: [[id:${DOING}][Doing]]`)
    // The Library link line for the definition is gone from the file.
    expect(out).not.toContain(`*** [[id:${STATUS}][status]]`)
  })

  it('keeps a value block filed in the Library', () => {
    // `Doing` is an ordinary block used as a value. It is not schema, so it
    // keeps its Library entry — the rule stops at tags and definitions.
    const parents = withDb((db) => {
      loadWorkspace(db, LEGACY)
      return parentsOf(db, DOING)
    })
    expect(parents).toContain(LIBRARY_BLOCK_ID)
  })

  it('never unfiles a block whose only placement is the Library one', () => {
    const parents = withDb((db) => {
      loadWorkspace(db, LEGACY)
      // Strip the definition back to a single Library placement, which is the
      // one shape the pass must refuse to act on: removing it would drop the
      // block out of the tree, and the serializer writes what Root reaches.
      db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id != ?').run(
        STATUS,
        LIBRARY_BLOCK_ID,
      )
      db.prepare(
        'INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at) ' +
          "VALUES ('p-lib-only', ?, ?, 'a0', ?)",
      ).run(STATUS, LIBRARY_BLOCK_ID, Date.now())
      dropSchemaBlocksFromLibrary(db)
      return parentsOf(db, STATUS)
    })
    expect(parents).toEqual([LIBRARY_BLOCK_ID])
  })
})
