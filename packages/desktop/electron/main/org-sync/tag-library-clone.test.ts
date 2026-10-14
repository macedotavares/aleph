// Tagging a block gives it a Library placement at once, wherever it lives.
//
// TASKS.md, 2026-09-24: "tagged nodes only get cloned into the library after
// reloading". The Library filing (then `ensureLibraryPlacement`, now
// ./services/library-filing.ts) refused any block with the Calendar
// anchor among its ancestors, meaning to exclude the year/month/day blocks
// themselves, and so skipped every block written inside a day. The loader's
// backfill has no such rule, so the clone appeared on the next launch.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { addTag } from '../services/blocks.js'
import { reconcileLibraryFiling } from '../services/library-filing.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'

const LIBRARY = '00000000-0000-0000-0000-000000000002'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const DAY_NOTE = 'aa000000-0000-4000-a000-000000000002'
const STAMP = '[2026-09-24 Thu 09:00]'

const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: ${LIBRARY}
:CREATED: ${STAMP}
:END:
*** A note
:PROPERTIES:
:ID: ${NOTE}
:CREATED: ${STAMP}
:END:
** Calendar
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000003
:CREATED: ${STAMP}
:END:
*** 2026
**** 2026-09 September
***** 2026-09-24 Thursday
****** Written on the day
:PROPERTIES:
:ID: ${DAY_NOTE}
:CREATED: ${STAMP}
:END:
`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-taglibrary-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function inLibrary(ctx: Ctx, blockId: string): boolean {
  return (
    ctx.db
      .prepare('SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?')
      .pluck()
      .get(blockId, LIBRARY) as number
  ) > 0
}

function blockByContent(ctx: Ctx, content: string): string {
  return ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(content) as string
}

describe('tagging clones into the Library', () => {
  it('a block inside a day node gets its Library placement on tagging', () => {
    withCtx(ctx => {
      expect(inLibrary(ctx, DAY_NOTE)).toBe(false)
      addTag(ctx, DAY_NOTE, 'journal')
      expect(inLibrary(ctx, DAY_NOTE)).toBe(true)
    })
  })

  it('a block already in the Library keeps its one placement', () => {
    withCtx(ctx => {
      addTag(ctx, NOTE, 'journal')
      const n = ctx.db
        .prepare('SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?')
        .pluck()
        .get(NOTE, LIBRARY)
      expect(n).toBe(1)
    })
  })

  it('the calendar’s own year, month and day blocks never go to the Library', () => {
    withCtx(ctx => {
      for (const label of ['2026', 'September', '24']) {
        const id = blockByContent(ctx, label)
        reconcileLibraryFiling(ctx, id)
        expect(inLibrary(ctx, id)).toBe(false)
      }
    })
  })
})
