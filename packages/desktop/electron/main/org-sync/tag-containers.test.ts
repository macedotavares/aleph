// A tag's bindings are real clones under a `Fields` container.
//
// Stage 5 of docs/plans/tag-property-outline.md (decisions #1, #7, #8).
// The `:SCHEMA:` drawer this replaces held a bare uuid list: invisible to a
// human reading the org file, unverifiable by the parser, and silent when it
// lost entries — which is how all 17 tags lost their bindings, twice.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { addTag, addTagProperty, createBlock, removeTagProperty, syncTagTemplate, updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const AUTHOR = 'a1000000-0000-4000-a000-000000000001'
const RATING = 'a1000000-0000-4000-a000-000000000005'
const STAMP = '[2026-09-22 Tue 15:01]'

const HEAD = `* Root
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
`
const TAIL = `** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** author
:PROPERTIES:
:ID: ${AUTHOR}
:CREATED: ${STAMP}
:TYPE: text
:MULTI: false
:END:
*** Rating
:PROPERTIES:
:ID: ${RATING}
:CREATED: [2026-09-22 Tue 15:02]
:TYPE: number
:MULTI: false
:END:
`

/** Encoding A — the `:SCHEMA:` drawer, plus loose template children. */
const SCHEMA_DRAWER = `${HEAD}*** album
:PROPERTIES:
:SCHEMA: ${AUTHOR} ${RATING}
:END:
**** Tracklist
**** Notes
${TAIL}`

/** Encoding D — what this stage writes. */
const CONTAINERS = `${HEAD}*** album
**** Fields
:PROPERTIES:
:ID: cc000000-0000-4000-a000-000000000001
:CREATED: ${STAMP}
:KIND: fields
:REQUIRED: ${RATING}
:END:
***** [[ref:${AUTHOR}][author]]
***** [[ref:${RATING}][Rating]]
**** Template
:PROPERTIES:
:ID: cc000000-0000-4000-a000-000000000002
:CREATED: ${STAMP}
:KIND: template
:END:
***** Tracklist
${TAIL}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tagcont-'))
  try {
    const db = openDatabase(dir)
    try {
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function bindings(ctx: Ctx, tag = 'album'): string[] {
  return (
    ctx.db
      .prepare('SELECT property_id FROM tag_properties WHERE tag = ? ORDER BY position ASC')
      .all(tag) as Array<{ property_id: string }>
  ).map(r => r.property_id)
}

function containerChildren(ctx: Ctx, kind: string): string[] {
  return (
    ctx.db
      .prepare(
        'SELECT b.content AS content FROM placements p JOIN blocks b ON b.id = p.block_id ' +
          'WHERE p.parent_id = (SELECT id FROM blocks WHERE kind = ?) ORDER BY p.position ASC',
      )
      .all(kind) as Array<{ content: string }>
  ).map(r => r.content)
}

describe('migrating a tag off the :SCHEMA: drawer', () => {
  it('turns the drawer into Fields clones and the loose children into Template', () => {
    const out = withCtx((ctx) => {
      loadWorkspace(ctx.db, SCHEMA_DRAWER)
      return serializeWorkspace(ctx.db)
    })
    expect(out).toContain(':KIND: fields')
    expect(out).toContain(`***** [[ref:${AUTHOR}][author]]`)
    expect(out).toContain(`***** [[ref:${RATING}][Rating]]`)
    expect(out).toContain(':KIND: template')
    expect(out).toContain('***** Tracklist')
    expect(out).toContain('***** Notes')
    // The drawer it replaces is gone.
    expect(out).not.toContain(':SCHEMA:')
  })

  it('keeps the bindings, in order, through the migration', () => {
    const got = withCtx((ctx) => {
      loadWorkspace(ctx.db, SCHEMA_DRAWER)
      loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      return bindings(ctx)
    })
    expect(got).toEqual([AUTHOR, RATING])
  })

  it('is idempotent — a second migration adds no second container', () => {
    const counts = withCtx((ctx) => {
      loadWorkspace(ctx.db, SCHEMA_DRAWER)
      loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      return ctx.db
        .prepare("SELECT kind, COUNT(*) AS n FROM blocks WHERE kind IN ('fields','template') GROUP BY kind")
        .all() as Array<{ kind: string; n: number }>
    })
    expect(counts).toEqual([
      { kind: 'fields', n: 1 },
      { kind: 'template', n: 1 },
    ])
  })

  it('settles byte-stably after the one-way transition', () => {
    const [once, twice] = withCtx((ctx) => {
      loadWorkspace(ctx.db, SCHEMA_DRAWER)
      const first = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, first)
      const second = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, second)
      return [second, serializeWorkspace(ctx.db)] as const
    })
    expect(twice).toBe(once)
  })

  it('gives a bare tag no containers at all', () => {
    // Thirty-four empty containers across seventeen tags would be exactly the
    // drawer noise this shape exists to remove.
    const out = withCtx((ctx) => {
      loadWorkspace(ctx.db, `${HEAD}*** lonely\n${TAIL}`)
      return serializeWorkspace(ctx.db)
    })
    expect(out).toContain('*** lonely')
    expect(out).not.toContain(':KIND: fields')
    expect(out).not.toContain(':KIND: template')
  })
})

describe('reading the container encoding', () => {
  it('restores the bindings from the Fields container', () => {
    const got = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS)
      return bindings(ctx)
    })
    expect(got).toEqual([AUTHOR, RATING])
  })

  it('carries :REQUIRED: on the container, both ways', () => {
    const { required, out } = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS)
      const required = (
        ctx.db
          .prepare('SELECT property_id FROM tag_properties WHERE tag = ? AND required = 1')
          .all('album') as Array<{ property_id: string }>
      ).map(r => r.property_id)
      return { required, out: serializeWorkspace(ctx.db) }
    })
    expect(required).toEqual([RATING])
    // Written as the field's drawer key, so the line reads in Emacs.
    expect(out).toContain(':REQUIRED: rating\n')
  })

  it('reads :REQUIRED: by drawer key as well as by id', () => {
    const required = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS.replace(`:REQUIRED: ${RATING}`, ':REQUIRED: rating author'))
      return (
        ctx.db
          .prepare('SELECT property_id FROM tag_properties WHERE tag = ? AND required = 1 ORDER BY position')
          .all('album') as Array<{ property_id: string }>
      ).map(r => r.property_id)
    })
    expect(required).toEqual([AUTHOR, RATING])
  })

  it('round-trips the container shape byte-for-byte', () => {
    const [once, twice] = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS)
      const first = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, first)
      return [first, serializeWorkspace(ctx.db)] as const
    })
    expect(twice).toBe(once)
  })

  it('keeps the binding a reference, never a categorization', () => {
    // `is_reference = 0` would say the definition LIVES under the tag, and
    // the next load would read it as one.
    const refs = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS)
      return ctx.db
        .prepare(
          'SELECT is_reference FROM placements WHERE block_id = ? ' +
            "AND parent_id = (SELECT id FROM blocks WHERE kind = 'fields')",
        )
        .all(AUTHOR) as Array<{ is_reference: number }>
    })
    expect(refs).toEqual([{ is_reference: 1 }])
  })
})

describe('the template broadcast', () => {
  it('seeds from the Template container, never from Fields', () => {
    // The one change in this stage that can damage a workspace: once Fields
    // is a child of the tag block, a broadcast sourced from the tag block
    // clones the container — and every binding in it — onto every tagged
    // block in the workspace.
    const seeded = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS)
      syncTagTemplate(ctx, 'album', Date.now())
      return (
        ctx.db
          .prepare(
            'SELECT b.content AS content, b.kind AS kind FROM placements p ' +
              'JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ?',
          )
          .all('aa000000-0000-4000-a000-000100000001') as Array<{
          content: string
          kind: string | null
        }>
      )
    })
    expect(seeded.map(r => r.content)).toEqual(['Tracklist'])
    expect(seeded.some(r => r.kind === 'fields')).toBe(false)
    expect(seeded.some(r => r.content === 'Fields')).toBe(false)
  })
})

describe('a tag with NO Template container', () => {
  // The case the first version of these tests missed, and it cost ~180 junk
  // blocks in the real workspace. `CONTAINERS` has a Template container, so
  // the fixture never took `syncTagTemplate`'s fallback to the tag block —
  // and that fallback cloned `Fields` onto every block carrying the tag.
  const NO_TEMPLATE = SCHEMA_DRAWER.replace('**** Tracklist\n**** Notes\n', '')

  it('broadcasts nothing at all', () => {
    const seeded = withCtx((ctx) => {
      loadWorkspace(ctx.db, NO_TEMPLATE)
      syncTagTemplate(ctx, 'album', Date.now())
      return (
        ctx.db
          .prepare(
            'SELECT b.content AS content FROM placements p JOIN blocks b ON b.id = p.block_id ' +
              'WHERE p.parent_id = ?',
          )
          .all('aa000000-0000-4000-a000-000100000001') as Array<{ content: string }>
      ).map(r => r.content)
    })
    expect(seeded).toEqual([])
  })

  it('never puts a container on a tagged block', () => {
    const containers = withCtx((ctx) => {
      loadWorkspace(ctx.db, NO_TEMPLATE)
      syncTagTemplate(ctx, 'album', Date.now())
      return (
        ctx.db
          .prepare("SELECT COUNT(*) AS n FROM blocks WHERE content IN ('Fields','Template','Options')")
          .get() as { n: number }
      ).n
    })
    // Only the tag's own `Fields`, created by the migration.
    expect(containers).toBe(1)
  })

  it('sweeps copies an older build already made', () => {
    // The repair for the damage that shipped. A copy whose
    // `template_source_id` points at a container should never have existed,
    // so it is trashed on the next load — along with its children, which are
    // as meaningless as the container.
    const remaining = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS)
      const fieldsId = ctx.db
        .prepare("SELECT id FROM blocks WHERE kind = 'fields'")
        .get() as { id: string }
      const copyId = 'dd000000-0000-4000-a000-000000000001'
      const now = Date.now()
      ctx.db
        .prepare(
          'INSERT INTO blocks (id, content, type, template_tag, template_source_id, created_at, updated_at) ' +
            "VALUES (?, 'Fields', NULL, 'album', ?, ?, ?)",
        )
        .run(copyId, fieldsId.id, now, now)
      ctx.db
        .prepare(
          'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run('dd000000-0000-4000-a000-0000000000p1', copyId, 'aa000000-0000-4000-a000-000100000001', 'a0', now)

      loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      return (
        ctx.db
          .prepare(
            "SELECT COUNT(*) AS n FROM blocks WHERE content = 'Fields' " +
              'AND template_source_id IS NOT NULL ' +
              // Trashing leaves the row in `blocks`; the org writer is what
              // drops it, so "gone" means "no longer reachable".
              'AND id NOT IN (SELECT block_id FROM trash)',
          )
          .get() as { n: number }
      ).n
    })
    expect(remaining).toBe(0)
  })
})

describe('a new tag (Miguel\'s answer of 2026-10-08, asked again 2026-10-13)', () => {
  /** The tag's Fields containers, by its name. */
  const fieldsOf = (ctx: Ctx, tag: string) =>
    ctx.db
      .prepare(
        "SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE b.kind = 'fields' " +
          'AND p.parent_id = (SELECT t.id FROM blocks t JOIN placements tp ON tp.block_id = t.id ' +
          "WHERE tp.parent_id = '00000000-0000-0000-0000-000000000004' AND t.content = ?)",
      )
      .pluck()
      .all(tag) as string[]

  it('typed as #tag starts with its Fields, empty, written and read back', () => {
    const { before, after, out } = withCtx((ctx) => {
      loadWorkspace(ctx.db, `${HEAD}${TAIL}`)
      addTag(ctx, 'aa000000-0000-4000-a000-000100000001', 'review')
      const before = fieldsOf(ctx, 'review')
      const out = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, out)
      return { before, after: fieldsOf(ctx, 'review'), out }
    })
    expect(before).toHaveLength(1)
    expect(out).toMatch(/^(\*+) review\n(?:.*\n)*?\1\* Fields\n:PROPERTIES:\n(?:.*\n)*?:KIND: fields\n/m)
    expect(after).toEqual(before)
  })

  it('named in the Tags list starts with its Fields', () => {
    const fields = withCtx((ctx) => {
      loadWorkspace(ctx.db, `${HEAD}${TAIL}`)
      const row = createBlock(ctx, '', null, '00000000-0000-0000-0000-000000000004', 'a5')
      updateBlock(ctx, row.block.id, 'poem', null)
      // A rename isn't a new tag: still one.
      updateBlock(ctx, row.block.id, 'poems', null)
      return fieldsOf(ctx, 'poems')
    })
    expect(fields).toHaveLength(1)
  })
})

describe('binding a property through the service', () => {
  it('creates the container on first use and places a ref clone', () => {
    const out = withCtx((ctx) => {
      loadWorkspace(ctx.db, `${HEAD}*** album\n${TAIL}`)
      addTagProperty(ctx, 'album', AUTHOR)
      return serializeWorkspace(ctx.db)
    })
    expect(out).toContain(':KIND: fields')
    expect(out).toContain(`***** [[ref:${AUTHOR}][author]]`)
  })

  it('removes the clone as well as the row, so it stays removed', () => {
    const [after, out] = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS)
      removeTagProperty(ctx, 'album', AUTHOR)
      const out = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, out)
      return [bindings(ctx), out] as const
    })
    expect(after).toEqual([RATING])
    expect(out).not.toContain(`[[ref:${AUTHOR}]`)
  })
})

describe('the legacy encodings still load', () => {
  it('reads the pre-Stage-2 child-link form', () => {
    const src = `${HEAD}*** album\n**** [[id:${AUTHOR}][author]]\n**** [[id:${RATING}][Rating]]\n${TAIL}`
    const got = withCtx((ctx) => {
      loadWorkspace(ctx.db, src)
      return bindings(ctx)
    })
    expect(got).toEqual([AUTHOR, RATING])
  })

  it('reads :SCHEMA_KEYS:, the name-based form', () => {
    const src = `${HEAD}*** album\n:PROPERTIES:\n:SCHEMA_KEYS: author,Rating\n:END:\n${TAIL}`
    const got = withCtx((ctx) => {
      loadWorkspace(ctx.db, src)
      return bindings(ctx)
    })
    expect(got).toEqual([AUTHOR, RATING])
  })

  it('migrates the child-link form to containers on the next save', () => {
    const src = `${HEAD}*** album\n**** [[id:${AUTHOR}][author]]\n**** Tracklist\n${TAIL}`
    const { out, tmpl } = withCtx((ctx) => {
      loadWorkspace(ctx.db, src)
      const out = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, out)
      return { out, tmpl: containerChildren(ctx, 'template') }
    })
    expect(out).toContain(':KIND: fields')
    expect(out).toContain(`***** [[ref:${AUTHOR}][author]]`)
    // The loose child was template content and stays template content.
    expect(tmpl).toEqual(['Tracklist'])
  })
})
