// A date is linked. It is never cloned.
//
// TASKS.md, 2026-09-25: an @-mention of 25 September typed alone in the 26th
// went through `convertToClone`, which placed the day under the 26th and filed
// it in the Library. The Library placement counted as canonical, so opening
// the day from a pill landed on "Library › 25", and the next save moved the
// day's whole body under the Library. Now the conversion refuses a calendar
// block, the row stays a block holding the link, and every load drops a Library
// placement a calendar block carries.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween } from '@aleph/shared'
import { LIBRARY_BLOCK_ID } from '@aleph/org'
import { openDatabase } from '../db/index.js'
import { createBlock } from '../services/block-edits.js'
import { convertToClone } from '../services/clones.js'
import { getChildren } from '../services/child-rows.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { withoutPropertyDrawers } from './test-support.js'

const DAY = 'dd000000-0000-4000-a000-000000000024'
const NEXT_DAY = 'dd000000-0000-4000-a000-000000000025'
const STAMP = '[2026-09-24 Thu 09:00]'
const LINK = `[[id:${DAY}][Thursday, 24 September]]`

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
`

const DAY_WITH_BODY = (level: number) => `${'*'.repeat(level)} 2026-09-24 Thursday
:PROPERTIES:
:ID: ${DAY}
:CREATED: ${STAMP}
:END:
${'*'.repeat(level + 1)} breakfast with Ana
`

const CALENDAR_OPEN = `** Calendar
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000003
:CREATED: ${STAMP}
:END:
*** 2026
**** 2026-09 September
`

const NEXT = `***** 2026-09-25 Friday
:PROPERTIES:
:ID: ${NEXT_DAY}
:CREATED: ${STAMP}
:END:
****** a note
`

const SOURCE = HEAD + CALENDAR_OPEN + DAY_WITH_BODY(5) + NEXT

// What an older build wrote once the mention had filed the day: a link line in
// the Library, the body still in the calendar, the clone under the 25th.
const FILED_BODY_IN_CALENDAR =
  HEAD + `*** [[id:${DAY}][24]]\n` + CALENDAR_OPEN + DAY_WITH_BODY(5) + NEXT +
  `****** [[ref:${DAY}][24]]\n`

// ...and what its next save made of that: the body moved under the Library.
const FILED_BODY_IN_LIBRARY =
  HEAD + DAY_WITH_BODY(3) + CALENDAR_OPEN + `***** [[id:${DAY}][24]]\n` + NEXT

function withDb<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-datelinks-'))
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

const parentsOf = (ctx: Ctx, blockId: string) =>
  ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(blockId) as string[]

function addMention(ctx: Ctx, parent: string) {
  const last = getChildren(ctx, parent).at(-1)?.placement.position ?? null
  return createBlock(ctx, LINK, null, parent, generateKeyBetween(last, null))
}

describe('an @-mention of a day, alone on its row', () => {
  it('stays a row holding the link, and files nothing in the Library', () => {
    withDb(SOURCE, ctx => {
      const row = addMention(ctx, NEXT_DAY)
      expect(() => convertToClone(ctx, row.placement.id, DAY)).toThrow(/a calendar date can only be linked/)
      expect(contents(ctx, NEXT_DAY)).toEqual(['a note', LINK])
      expect(parentsOf(ctx, DAY)).not.toContain(LIBRARY_BLOCK_ID)
      expect(parentsOf(ctx, DAY)).not.toContain(NEXT_DAY)
    })
  })

  it('survives a save and reload as that row', () => {
    const text = withDb(SOURCE, ctx => {
      addMention(ctx, NEXT_DAY)
      return serializeWorkspace(ctx.db)
    })
    // The row keeps a drawer: written bare, it would read back as a clone.
    expect(text).toContain(`****** ${LINK}\n:PROPERTIES:\n`)
    withDb(text, ctx => {
      // The 25th earns no :ID: once nothing links to it, so it is found again
      // by its label.
      const next = ctx.db.prepare("SELECT id FROM blocks WHERE content = '2026-09-25 Friday'").pluck().get() as string
      expect(contents(ctx, next)).toEqual(['a note', LINK])
      expect(parentsOf(ctx, DAY)).toHaveLength(1)
    })
  })

  it('a month is refused the same way', () => {
    withDb(SOURCE, ctx => {
      const month = ctx.db.prepare("SELECT id FROM blocks WHERE content = '2026-09 September'").pluck().get() as string
      const last = getChildren(ctx, NEXT_DAY).at(-1)?.placement.position ?? null
      const row = createBlock(ctx, `[[id:${month}][September]]`, null, NEXT_DAY, generateKeyBetween(last, null))
      expect(() => convertToClone(ctx, row.placement.id, month)).toThrow(/a calendar date can only be linked/)
    })
  })
})

describe('a day an older build filed in the Library', () => {
  it('loses the Library placement on load and keeps its body', () => {
    withDb(FILED_BODY_IN_CALENDAR, ctx => {
      expect(parentsOf(ctx, DAY)).not.toContain(LIBRARY_BLOCK_ID)
      expect(contents(ctx, DAY)).toEqual(['breakfast with Ana'])
      // The clone the mention made becomes the row a date mention makes now
      // (docs/plans/clones-pills-links.md, decision 7).
      expect(parentsOf(ctx, DAY)).not.toContain(NEXT_DAY)
      expect(contents(ctx, NEXT_DAY)).toEqual(['a note', LINK])
    })
  })

  it('moves its body back under the calendar on the next save', () => {
    const text = withDb(FILED_BODY_IN_LIBRARY, ctx => serializeWorkspace(ctx.db))
    expect(text).not.toContain(`[[id:${DAY}]`)
    // Nothing links to the day any more, so it goes back to a plain heading.
    expect(withoutPropertyDrawers(text)).toContain('**** 2026-09 September\n***** 2026-09-24 Thursday\n****** breakfast with Ana\n')
  })
})

// A day cloned before dates became links (2026-09-25), as a workspace
// file's `25` row in 26 September: the load makes its row a block holding the
// day's link, labelled as a date mention is, and the next save writes that
// block with a drawer, so a second load finds the same row.
describe('a day clone from before dates were links', () => {
  const CLONED = SOURCE + `****** [[ref:${DAY}][24]]\n`

  it('becomes a row holding the link at load, and the day keeps one place', () => {
    withDb(CLONED, ctx => {
      expect(parentsOf(ctx, DAY)).toHaveLength(1)
      expect(contents(ctx, NEXT_DAY)).toEqual(['a note', LINK])
      // The day is still the day, body and all.
      expect(contents(ctx, DAY)).toEqual(['breakfast with Ana'])
    })
  })

  it('is written as that row, and reads back the same', () => {
    const text = withDb(CLONED, ctx => serializeWorkspace(ctx.db))
    expect(text).toContain(`****** ${LINK}\n:PROPERTIES:\n`)
    expect(text).not.toContain(`[[ref:${DAY}]`)
    const again = withDb(text, ctx => serializeWorkspace(ctx.db))
    expect(again).toBe(text)
  })

  it('leaves a pinned day alone', () => {
    const PINNED = SOURCE + `** Favorites\n:PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000006\n:CREATED: ${STAMP}\n:END:\n*** [[id:${DAY}][24]]\n`
    withDb(PINNED, ctx => {
      expect(parentsOf(ctx, DAY)).toContain('00000000-0000-0000-0000-000000000006')
    })
  })
})

describe('a tagged day', () => {
  it('is not filed in the Library by the load backfill', () => {
    const tagged = SOURCE.replace('***** 2026-09-24 Thursday\n', '***** 2026-09-24 Thursday  :diary:\n')
    withDb(tagged, ctx => {
      expect(parentsOf(ctx, DAY)).not.toContain(LIBRARY_BLOCK_ID)
    })
  })
})
