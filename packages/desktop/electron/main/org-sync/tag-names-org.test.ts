// Tag names Org can read (load pass 3a).
//
// Until 2026-09-27 a typed tag name joined its words with `-`, which Org's tag
// grammar does not allow: Emacs and uniorg read `:nova-etiqueta:` as part of
// the heading's title. The loader renames each such tag to its `_` form once,
// through `renameTag`, so everything that names the tag follows.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STAMP = '[2026-09-26 Sat 15:01]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const QUERY = '{"filter":{"kind":"all","children":[{"kind":"tag","tags":["nova-etiqueta"],"op":"has-any"}]}}'

const ORG = (extraTags = '') => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** isto  :nova-etiqueta:
${drawer('aa000000-0000-4000-a000-000100000001')}*** Labelled
${drawer('aa000000-0000-4000-a000-000100000002', `:KIND: search\n:QUERY: ${QUERY}\n`)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** nova-etiqueta
${extraTags}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tagnames-'))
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

const tagsOn = (ctx: Ctx, id: string) =>
  (ctx.db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').all(id) as Array<{ tag: string }>).map(r => r.tag)

describe('a tag with a `-` in its name', () => {
  it('takes `_` on load: its carriers, its tag block and the queries naming it', () => {
    const out = withCtx((ctx) => {
      loadWorkspace(ctx.db, ORG())
      expect(tagsOn(ctx, 'aa000000-0000-4000-a000-000100000001')).toEqual(['nova_etiqueta'])
      const query = ctx.db
        .prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?')
        .get('aa000000-0000-4000-a000-000100000002') as { query_json: string }
      expect(query.query_json).toContain('"nova_etiqueta"')
      return serializeWorkspace(ctx.db)
    })
    expect(out).toContain('*** isto  :nova_etiqueta:')
    expect(out).toMatch(/\*\*\* nova_etiqueta\n/)
    expect(out).not.toContain('nova-etiqueta')
  })

  it('changes nothing on a second pass', () => {
    const first = withCtx((ctx) => {
      loadWorkspace(ctx.db, ORG())
      return serializeWorkspace(ctx.db)
    })
    const second = withCtx((ctx) => {
      loadWorkspace(ctx.db, first)
      return serializeWorkspace(ctx.db)
    })
    expect(second).toBe(first)
  })

  it('keeps its `-` when the `_` name is already a tag', () => {
    const out = withCtx((ctx) => {
      loadWorkspace(ctx.db, ORG('*** nova_etiqueta\n'))
      expect(tagsOn(ctx, 'aa000000-0000-4000-a000-000100000001')).toEqual(['nova-etiqueta'])
      return serializeWorkspace(ctx.db)
    })
    expect(out).toContain(':nova-etiqueta:')
  })
})
