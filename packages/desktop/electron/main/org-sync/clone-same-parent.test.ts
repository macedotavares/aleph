// A second rendering of a block under the parent that already holds it.
//
// TASKS.md, 2026-09-24: an @-mention typed alone in a day that already held
// the mentioned block vanished on Enter. `convertToClone` reused the existing
// placement (a block is placed under a parent at most once) and trashed the
// row. It now refuses, the row stays a block whose content is the link, and
// the serializer gives that block a drawer: written bare, it would read back
// as a second placement and the loader would collapse it into the first.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { createBlock } from '../services/block-edits.js'
import { convertToClone } from '../services/clones.js'
import { getChildren } from '../services/child-rows.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const MEXICO = 'aa000000-0000-4000-a000-000000000001'
const DAY = 'aa000000-0000-4000-a000-000000000002'
const OTHER_DAY = 'aa000000-0000-4000-a000-000000000003'
const STAMP = '[2026-09-24 Thu 09:00]'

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
*** [[id:${MEXICO}][Mexico]]
** Calendar
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000003
:CREATED: ${STAMP}
:END:
*** 2026
**** 2026-09 September
***** 2026-09-24 Thursday
:PROPERTIES:
:ID: ${DAY}
:CREATED: ${STAMP}
:END:
****** Mexico
:PROPERTIES:
:ID: ${MEXICO}
:CREATED: ${STAMP}
:END:
***** 2026-09-25 Friday
:PROPERTIES:
:ID: ${OTHER_DAY}
:CREATED: ${STAMP}
:END:
****** a note
`

function withDb<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-clonesameparent-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const contents = (ctx: Ctx, parent: string) => getChildren(ctx, parent).map(c => c.block.content)

function addMention(ctx: Ctx, parent: string) {
  const last = getChildren(ctx, parent).at(-1)?.placement.position ?? null
  return createBlock(ctx, `[[id:${MEXICO}][Mexico]]`, null, parent, generateKeyBetween(last, null))
}

describe('an @-mention alone, under a parent that already holds the block', () => {
  it('stays in the list as a link block', () => {
    withDb(SOURCE, ctx => {
      const row = addMention(ctx, DAY)
      expect(() => convertToClone(ctx, row.placement.id, MEXICO)).toThrow(/the referenced block is already placed under this parent/)
      expect(contents(ctx, DAY)).toEqual(['Mexico', `[[id:${MEXICO}][Mexico]]`])
    })
  })

  it('survives a save and reload', () => {
    const text = withDb(SOURCE, ctx => {
      addMention(ctx, DAY)
      return serializeWorkspace(ctx.db)
    })
    withDb(text, ctx => {
      // The day, found again by its heading.
      const day = ctx.db.prepare("SELECT id FROM blocks WHERE content = '2026-09-24 Thursday'").pluck().get() as string
      expect(contents(ctx, day)).toEqual(['Mexico', `[[id:${MEXICO}][Mexico]]`])
    })
  })

  it('under another parent it still becomes a clone', () => {
    withDb(SOURCE, ctx => {
      const row = addMention(ctx, OTHER_DAY)
      convertToClone(ctx, row.placement.id, MEXICO)
      const kids = getChildren(ctx, OTHER_DAY)
      expect(kids.map(k => k.block.id)).toContain(MEXICO)
      expect(kids.map(k => k.block.id)).not.toContain(row.block.id)
    })
  })
})
