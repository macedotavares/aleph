// A tag's bindings are real clones under its `Fields` container.
//
// Stage 5 of docs/plans/tag-property-outline.md (decisions #1, #7, #8): a
// binding is a `[[ref:…]]` line inside Fields, readable in Emacs, and every
// tag has its Fields (2026-10-13).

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
:TYPE: free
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

/** A tag with its Fields and Template. */
const CONTAINERS = `${HEAD}*** album
**** Fields
:PROPERTIES:
:ID: cc000000-0000-4000-a000-000000000001
:CREATED: ${STAMP}
:KIND: fields
:REQUIRED: rating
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

describe('a tag typed in Emacs', () => {
  it('takes its Fields, and a heading under it goes into Template', () => {
    const out = withCtx((ctx) => {
      loadWorkspace(ctx.db, `${HEAD}*** lonely\n**** Tracklist\n${TAIL}`)
      return serializeWorkspace(ctx.db)
    })
    expect(out).toMatch(/^(\*+) lonely\n(?:.*\n)*?\1\* Fields\n:PROPERTIES:\n(?:.*\n)*?:KIND: fields\n/m)
    expect(out).toMatch(/^(\*+) Template\n:PROPERTIES:\n(?:.*\n)*?:KIND: template\n:END:\n\1\* Tracklist\n/m)
  })

  it('is stable: a second load adds no second container', () => {
    const counts = withCtx((ctx) => {
      loadWorkspace(ctx.db, `${HEAD}*** lonely\n**** Tracklist\n${TAIL}`)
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

  it('reads :REQUIRED: by drawer key', () => {
    const required = withCtx((ctx) => {
      loadWorkspace(ctx.db, CONTAINERS.replace(':REQUIRED: rating', ':REQUIRED: rating author'))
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
  const NO_TEMPLATE = CONTAINERS.replace(/\*\*\*\* Template\n(?:.*\n)*?\*\*\*\*\* Tracklist\n/, '')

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
    // Only the tag's own `Fields`.
    expect(containers).toBe(1)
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
  it('places a ref clone in the tag\'s Fields', () => {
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

