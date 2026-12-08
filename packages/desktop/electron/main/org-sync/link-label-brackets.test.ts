// A link line to a block whose text holds `[[` (docs/plans/link-label-escaping.md).
//
// Found 2026-10-19, moving the archived backlog into the workspace: a row
// whose text shows Org's link syntax in code (`~[[id:…][X]]~`, its `[[`
// broken in code as the writer breaks it) has it in the label of every
// link line to it as text. Written raw, the label's `[[id:` read as a
// nested link, the line was no link alone, and a load made it a block of
// its own with a fresh ID. The label's `[[` is escaped now, as its `]]` is.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { getChildren } from '../services/child-rows.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const NOTE = 'bb000000-0000-4000-a000-000000000001'
const DAY = 'bb000000-0000-4000-a000-000000000002'
const STAMP = '[2026-10-19 Mon 09:00]'
const TEXT = 'The mention writes ~[\u200b[id:…][X]]~, and Emacs keeps it'

const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: ${LIBRARY_BLOCK_ID}
:CREATED: ${STAMP}
:END:
*** ${TEXT} :nota:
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
**** 2026-10 October
***** 2026-10-19 Monday
:PROPERTIES:
:ID: ${DAY}
:CREATED: ${STAMP}
:END:
****** [[id:${NOTE}][a label the writer replaces]]
`

function withDb<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-labelbrackets-'))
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

describe('a link line to a block whose text holds [[', () => {
  it('loads back as the block, with no block of its own', () => {
    const saved = withDb(SOURCE, ctx => serializeWorkspace(ctx.db))
    expect(saved).toContain(`[[id:${NOTE}][The mention writes [\u200b[id:…][X]\u200b], and Emacs keeps it]]`)
    withDb(saved, ctx => {
      expect(getChildren(ctx, DAY).map(c => c.block.id)).toEqual([NOTE])
      expect(getChildren(ctx, LIBRARY_BLOCK_ID).map(c => c.block.content)).toEqual([TEXT])
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE content LIKE ?').pluck().get('%[id:…]%')).toBe(1)
      expect(serializeWorkspace(ctx.db)).toBe(saved)
    })
  })
})
