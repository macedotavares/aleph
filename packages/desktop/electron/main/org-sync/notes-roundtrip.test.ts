// Block notes through the org file (O6, docs/plans/o6-block-notes.md).
//
// A note is the body text under a block's heading. The parser used to drop
// body lines and the writer never produced them; now they load into
// `blocks.note`, save back after the drawer, and earn no drawer of their own.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { createBlock, setBlockNote } from '../services/block-edits.js'
import { getBlock } from '../services/block-reads.js'
import { convertToClone } from '../services/clones.js'
import { getChildren } from '../services/child-rows.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { reserialize, withoutPropertyDrawers } from './test-support.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const HOME = '00000000-0000-0000-0000-000000000008'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const TARGET = 'dd000000-0000-4000-a000-000000000001'
const CLONED = 'dd000000-0000-4000-a000-000000000002'
const STATUS = 'dd000000-0000-4000-a000-000000000003'
const GHOST = 'dd000000-0000-4000-a000-000000000004'

const HEAD = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Home
:PROPERTIES:
:ID: ${HOME}
:CREATED: ${STAMP}
:END:
`

const SOURCE =
  HEAD +
  `*** Plain with a note
first line
,* not a heading

last line
*** Target
:PROPERTIES:
:ID: ${TARGET}
:CREATED: ${STAMP}
:END:
*** [[id:${CLONED}][Cloned]]
*** Holder of [[id:${TARGET}][Target]]
**** [[id:${CLONED}][Cloned]]
** Library
:PROPERTIES:
:ID: ${LIBRARY}
:CREATED: ${STAMP}
:END:
*** Cloned
:PROPERTIES:
:ID: ${CLONED}
:CREATED: ${STAMP}
:END:
the clone's note
** Calendar
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000003
:CREATED: ${STAMP}
:END:
*** 2026
**** 2026-09 September
***** 2026-09-26 Saturday
only a note on this day
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:CREATED: ${STAMP}
:END:
*** task
what a task is for
**** Fields
:PROPERTIES:
:ID: 0e000000-0000-4000-a000-0000000000f1
:CREATED: ${STAMP}
:KIND: fields
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** status
:PROPERTIES:
:ID: ${STATUS}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: false
:END:
where the work stands
** Favorites
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000006
:CREATED: ${STAMP}
:END:
`

function withCtx<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-notes-'))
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

/** A position after Home's last row. */
const homeEnd = (ctx: Ctx) => generateKeyBetween(getChildren(ctx, HOME).at(-1)?.placement.position ?? null, null)

const idOf = (ctx: Ctx, content: string) =>
  ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(content) as string

describe('notes through the org file', () => {
  it('load into the block, reach getChildren, and save back byte for byte', () => {
    withCtx(SOURCE, ctx => {
      const plain = idOf(ctx, 'Plain with a note')
      expect(getBlock(ctx, plain).note).toBe('first line\n* not a heading\n\nlast line')
      const row = present(getChildren(ctx, HOME).find(c => c.block.id === plain))
      expect(row.block.note).toBe('first line\n* not a heading\n\nlast line')
      expect(getBlock(ctx, TARGET).note).toBeUndefined()

      // The first save gives every row its drawer; from then on the file
      // goes through a load and a save byte for byte.
      const first = serializeWorkspace(ctx.db)
      expect(withoutPropertyDrawers(first)).toBe(withoutPropertyDrawers(SOURCE))
      loadWorkspace(ctx.db, first)
      expect(serializeWorkspace(ctx.db)).toBe(first)
      expect(reserialize(first)).toBe(first)
    })
  })

  it("a note follows its row's drawer", () => {
    const text = withCtx(SOURCE, ctx => serializeWorkspace(ctx.db))
    expect(text).toMatch(/\*\*\* Plain with a note\n:PROPERTIES:\n(?:.*\n)*?:END:\nfirst line\n/)
  })

  it("a clone's note is written once, at its canonical placement", () => {
    const text = withCtx(SOURCE, ctx => serializeWorkspace(ctx.db))
    expect(text.split("the clone's note").length - 1).toBe(1)
    expect(text).toContain(`**** [[id:${CLONED}][Cloned]]\n`)
    // Filed in the Library, the node is written there in full, with its
    // note; its other places are link lines.
    expect(text).toContain(`*** [[id:${CLONED}][Cloned]]\n*** Holder`)
    expect(text).toContain(
      `*** Cloned\n:PROPERTIES:\n:ID: ${CLONED}\n:CREATED: ${STAMP}\n:END:\nthe clone's note\n** Calendar`,
    )
  })

  it('a day kept only by its note is not pruned', () => {
    const text = withCtx(SOURCE, ctx => serializeWorkspace(ctx.db))
    expect(withoutPropertyDrawers(text)).toContain('***** 2026-09-26 Saturday\nonly a note on this day\n')
  })

  it('a tag and a property definition carry their notes', () => {
    withCtx(SOURCE, ctx => {
      expect(getBlock(ctx, STATUS).note).toBe('where the work stands')
      expect(getBlock(ctx, idOf(ctx, 'task')).note).toBe('what a task is for')
    })
  })

  it('a sole link with a note keeps a drawer, and reloads as a block with its note', () => {
    const text = withCtx(SOURCE, ctx => {
      const row = createBlock(ctx, `[[id:${TARGET}][Target]]`, null, HOME, homeEnd(ctx))
      setBlockNote(ctx, row.block.id, 'why this link is here')
      return serializeWorkspace(ctx.db)
    })
    expect(text).toMatch(
      /\*\*\* \[\[id:[^\]]+\]\[Target\]\]\n:PROPERTIES:\n:ID: [^\n]+\n(?::CREATED: [^\n]+\n)?(?::UPDATED: [^\n]+\n)?:END:\nwhy this link is here\n/,
    )
    withCtx(text, ctx => {
      const row = present(getChildren(ctx, HOME).find(c => c.block.content === `[[id:${TARGET}][Target]]`))
      expect(row.block.id).not.toBe(TARGET)
      expect(row.block.note).toBe('why this link is here')
    })
  })
})

describe('setBlockNote', () => {
  it('stores the note as the file will hold it, and clears it with an empty string', () => {
    withCtx(SOURCE, ctx => {
      expect(setBlockNote(ctx, TARGET, '\r\n  one  \r\n\r\ntwo\t\n\n')).toBe('  one\n\ntwo')
      expect(getBlock(ctx, TARGET).note).toBe('  one\n\ntwo')
      setBlockNote(ctx, TARGET, '   \n')
      expect(getBlock(ctx, TARGET).note).toBeUndefined()
    })
  })

  it('refuses a block with no place in the outline', () => {
    withCtx(SOURCE, ctx => {
      const orphan = createBlock(ctx, 'a value', null, null, 'a0')
      expect(() => setBlockNote(ctx, orphan.block.id, 'nowhere to write this')).toThrow(/a block with no place in the outline cannot hold a note/)
    })
  })
})

describe('a note is content', () => {
  it('a sole-link row with a note is not folded into a clone', () => {
    withCtx(SOURCE, ctx => {
      const row = createBlock(ctx, `[[id:${TARGET}][Target]]`, null, HOME, homeEnd(ctx))
      setBlockNote(ctx, row.block.id, 'kept')
      expect(() => convertToClone(ctx, row.placement.id, TARGET)).toThrow(/a row with a note stays a block of its own/)
      expect(getBlock(ctx, row.block.id).note).toBe('kept')
    })
  })

  it('an empty template copy with a note is not trashed as a ghost', () => {
    const source = HEAD + `*** \n:PROPERTIES:\n:ID: ${GHOST}\n:CREATED: ${STAMP}\n:TEMPLATE_TAG: task\n:END:\nfill this in\n`
    withCtx(source, ctx => {
      const trashed = ctx.db.prepare('SELECT COUNT(*) FROM trash WHERE block_id = ?').pluck().get(GHOST)
      expect(trashed).toBe(0)
    })
  })
})
