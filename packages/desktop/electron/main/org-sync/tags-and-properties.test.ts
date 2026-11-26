// Tags and Properties are anchors under Root, each a section of its own
// (2026-10-14), and schema blocks are not filed in the Library.
//
// The workspace below has a property definition that picked up a Library
// placement from `convertToClone`. The standard is that no production path
// loses data: an anchor moved back to Root carries its whole subtree, and
// unfiling a definition must not unmake it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
} from '@aleph/org'
import { dropSchemaBlocksFromLibrary } from '../services/schema-blocks.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { writtenValues } from '../../../test-support/org-text.js'

const STATUS = 'a1000000-0000-4000-a000-000000000021'
const TASK = 'aa000000-0000-4000-a000-000100000001'
const DOING = 'aa000000-0000-4000-a000-000100000009'
const STAMP = '[2026-09-11 Fri 14:07]'

/**
 * A workspace with Tags and Properties under Root.
 *
 * `status` appears three times over: as the definition under the Properties
 * anchor, as a binding inside #task's `Fields` container, and — the part this
 * file is about — as a Library entry of its own, which is what the real
 * workspace grew for `difficulty` and `company`.
 */
const LIBRARY_AND_ROOT = `* Root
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
`

const TAGS = `** Tags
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
`

const PROPERTIES = `** Properties
:PROPERTIES:
:ID: ${PROPERTIES_BLOCK_ID}
:CREATED: ${STAMP}
:END:
*** status
:PROPERTIES:
:ID: ${STATUS}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: false
:END:
**** Doing
`

const WORKSPACE = LIBRARY_AND_ROOT + TAGS + PROPERTIES

/** The same workspace with Properties moved under the Library, as an edit in Emacs could. */
const MISPLACED = LIBRARY_AND_ROOT + PROPERTIES.replace(/^\*/gm, '**') + TAGS

function withDb<T>(fn: (db: ReturnType<typeof openDatabase>) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-anchors-'))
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

describe('the Tags and Properties anchors', () => {
  it('sit under Root', () => {
    const [tags, props] = withDb((db) => {
      loadWorkspace(db, WORKSPACE)
      return [parentsOf(db, TAGS_BLOCK_ID), parentsOf(db, PROPERTIES_BLOCK_ID)] as const
    })
    expect(tags).toEqual([ROOT_BLOCK_ID])
    expect(props).toEqual([ROOT_BLOCK_ID])
  })

  it('carries the whole subtree when an anchor moves back to Root', () => {
    // The move is an UPDATE of the anchor's own placement. Children reference
    // the parent BLOCK, so nothing below should notice — but a
    // delete-and-reinsert would have taken the subtree with it.
    const { parents, tagBound, defType, options } = withDb((db) => {
      loadWorkspace(db, MISPLACED)
      return {
        parents: parentsOf(db, PROPERTIES_BLOCK_ID),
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
    expect(parents).toEqual([ROOT_BLOCK_ID])
    expect(tagBound).toEqual([{ tag: 'task', property_id: STATUS }])
    expect(defType?.type).toBe('free')
    expect(options.n).toBe(1)
  })

  it('writes them at the top level', () => {
    const out = withDb((db) => {
      loadWorkspace(db, MISPLACED)
      return serializeWorkspace(db)
    })
    expect(out).toContain(`\n** Tags\n:PROPERTIES:\n:ID: ${TAGS_BLOCK_ID}\n`)
    expect(out).toContain(`\n** Properties\n:PROPERTIES:\n:ID: ${PROPERTIES_BLOCK_ID}\n`)
    // No Properties anchor below the top: a holder's Properties outline
    // (docs/plans/fields-as-rows.md) has no id.
    expect(out).not.toMatch(/^\*{3,} Properties\n:PROPERTIES:\n:ID: /mu)
    expect(out).not.toMatch(/schema/i)
  })

  it('is byte-stable', () => {
    const [once, twice] = withDb((db) => {
      loadWorkspace(db, WORKSPACE)
      const first = serializeWorkspace(db)
      loadWorkspace(db, first)
      return [first, serializeWorkspace(db)] as const
    })
    expect(twice).toBe(once)
  })

  it('keeps the anchors out of the trash', () => {
    const rows = withDb((db) => {
      loadWorkspace(db, WORKSPACE)
      const trash = db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)')
      trash.run(TAGS_BLOCK_ID, Date.now())
      trash.run(PROPERTIES_BLOCK_ID, Date.now())
      loadWorkspace(db, serializeWorkspace(db))
      return db
        .prepare('SELECT COUNT(*) AS n FROM trash WHERE block_id IN (?, ?)')
        .get(TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID) as { n: number }
    })
    expect(rows.n).toBe(0)
  })
})

describe('schema blocks are not filed in the Library', () => {
  it('unfiles a definition the file lists there', () => {
    const parents = withDb((db) => {
      loadWorkspace(db, WORKSPACE)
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
      loadWorkspace(db, WORKSPACE)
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
    // Its label follows Doing, stored empty (EA15b part 2); the file writes the name.
    expect(value?.value).toBe('')
    expect(value?.ref).toBe(DOING)
    expect(writtenValues(out, TASK)).toEqual([{ property: 'status', definition: STATUS, title: `[[id:${DOING}][Doing]]`, id: null }])
    // The Library link line for the definition is gone from the file. The
    // task's Properties outline still names it, deeper (fields as rows).
    expect(out).not.toMatch(new RegExp(`^\\*\\*\\* \\[\\[id:${STATUS}\\]`, 'm'))
  })

  it('keeps a value block filed in the Library', () => {
    // `Doing` is an ordinary block used as a value. It is not schema, so it
    // keeps its Library entry — the rule stops at tags and definitions.
    const parents = withDb((db) => {
      loadWorkspace(db, WORKSPACE)
      return parentsOf(db, DOING)
    })
    expect(parents).toContain(LIBRARY_BLOCK_ID)
  })

  it('never unfiles a block whose only placement is the Library one', () => {
    const parents = withDb((db) => {
      loadWorkspace(db, WORKSPACE)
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
