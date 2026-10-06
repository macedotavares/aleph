// A row that is one link and nothing else becomes a clone at load
// (docs/plans/sole-link-wrappers-at-load.md, docs/plans/clones-pills-links.md,
// decision 1). Xavier's report, 2026-10-02: a pill followed by spaces looked
// like a clone and behaved as an empty row. The spaces are trimmed since
// 2026-10-04; a row like it that arrives from a file (an edit outside Aleph,
// an older build, a refused conversion whose reason has gone) still loaded
// as a block of its own, and only a save and a second load healed it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import type { Ctx } from '../services/context.js'
import { getChildren } from '../services/placements.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const HOME = '00000000-0000-0000-0000-000000000008'
const ANA = 'cr000000-0000-4000-a000-000000000001'
const WRAPPER = 'cr000000-0000-4000-a000-000000000002'
const NOTES = 'cr000000-0000-4000-a000-000000000003'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

/** Ana, with a row of her own, and under Notes a heading that is her link and a drawer. */
const source = (wrapper: string, extra = '') => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Ana
${drawer(ANA)}**** what Ana knows
*** Notes
${drawer(NOTES)}${wrapper}${extra}`

const WRAPPED = `**** [[id:${ANA}][Ana]]\n${drawer(WRAPPER)}`

function withCtx<T>(text: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-clone-repairs-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, text)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const under = (ctx: Ctx, parent: string) => getChildren(ctx, parent).map(c => c.block.id)
const exists = (ctx: Ctx, id: string) =>
  ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get(id) === 1

describe('a row that is one link and nothing else, at load', () => {
  it('becomes a placement of the node, and the row goes', () => {
    withCtx(source(WRAPPED), ctx => {
      expect(under(ctx, NOTES)).toEqual([ANA])
      expect(exists(ctx, WRAPPER)).toBe(false)
      // Not in the trash: nobody deleted it.
      expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
      // A clone made by a mention: a reference.
      const ref = ctx.db.prepare('SELECT is_reference FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(ANA, NOTES)
      expect(ref).toBe(1)
    })
  })

  it('is written as a placement line, and reads back the same', () => {
    const text = withCtx(source(WRAPPED), ctx => serializeWorkspace(ctx.db))
    expect(text).toContain(`[[ref:${ANA}][Ana]]\n`)
    expect(text).not.toContain(WRAPPER)
    expect(withCtx(text, ctx => serializeWorkspace(ctx.db))).toBe(text)
  })

  it('stays a row when its parent already holds the node', () => {
    withCtx(source(WRAPPED, `**** [[ref:${ANA}][Ana]]\n`), ctx => {
      expect(exists(ctx, WRAPPER)).toBe(true)
    })
  })

  it('stays a row with a note, a row under it, a tag, or other names', () => {
    for (const shape of [
      `**** [[id:${ANA}][Ana]]\n${drawer(WRAPPER)}a note\n`,
      `${WRAPPED}***** what she said\n`,
      `**** [[id:${ANA}][Ana]]  :person:\n${drawer(WRAPPER)}`,
      `**** [[id:${ANA}][Ana]]\n${drawer(WRAPPER, ':ALIASES: "A."\n')}`,
    ]) {
      withCtx(source(shape), ctx => {
        expect(exists(ctx, WRAPPER)).toBe(true)
      })
    }
  })

  it('stays a row when something links to it', () => {
    withCtx(source(WRAPPED, `**** see [[id:${WRAPPER}][this]]\n`), ctx => {
      expect(exists(ctx, WRAPPER)).toBe(true)
    })
  })

  it('stays a row when the node is inside it', () => {
    // A link to Notes from inside Notes: placed there, Notes would hold itself.
    const self = `**** [[id:${NOTES}][Notes]]\n${drawer(WRAPPER)}`
    withCtx(source(self), ctx => {
      expect(exists(ctx, WRAPPER)).toBe(true)
    })
  })

  it('leaves a row under an anchor other than Home', () => {
    const text = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Ana
${drawer(ANA)}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${ANA}][Ana]]
${drawer(WRAPPER)}`
    withCtx(text, ctx => {
      expect(exists(ctx, WRAPPER)).toBe(true)
    })
  })
})
