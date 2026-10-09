// What Emacs writes into the file survives Aleph's next save
// (docs/plans/emacs-org-file.md, "What breaks after an Emacs edit", changes
// 1–3). Before 2026-09-28 a save dropped the lines before the first heading,
// took a `:LOGBOOK:` drawer's `:END:` for the property drawer's and lost it,
// moved `SCHEDULED:` and `DEADLINE:` after the drawer as note text, where Org
// no longer reads them, and read a drawer Emacs had indented as note text.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { getBlock, setTaskState } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { reserialize, withoutPropertyDrawers } from './test-support.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const PLUMBER = 'ee000000-0000-4000-a000-0000000000e1'
const LINKED = 'ee000000-0000-4000-a000-0000000000e2'

const ANCHORS_TAIL = `** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}** Schema
${drawer('00000000-0000-0000-0000-000000000007')}*** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** Properties
${drawer('00000000-0000-0000-0000-000000000005')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}`

/** A file as Aleph writes it, with what Emacs adds to one. */
const SOURCE = `#+title: Notes
#+startup: overview

* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** TODO Water the plants
SCHEDULED: <2026-09-29 Tue +1w>
*** DONE Call the plumber
CLOSED: [2026-09-26 Sat 14:05] DEADLINE: <2026-09-27 Sun>
${drawer(PLUMBER)}:LOGBOOK:
CLOCK: [2026-09-26 Sat 13:40]--[2026-09-26 Sat 14:05] =>  0:25
:END:
bring the key
*** Links to [[id:${LINKED}][the plan]] and [[id:${PLUMBER}][the plumber]]
*** The plan
${drawer(LINKED)}${ANCHORS_TAIL}`

function withCtx<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-emacs-'))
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

const idOf = (ctx: Ctx, content: string) =>
  ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(content) as string

describe('an Emacs-edited file through load and save', () => {
  it('keeps the preamble, the planning line and a LOGBOOK drawer, byte for byte', () => {
    withCtx(SOURCE, ctx => {
      // The rows Emacs wrote bare get their drawers on the first save; the
      // rest of the file, the preamble, planning lines and LOGBOOK, is kept
      // byte for byte, and from then on the file round-trips exactly.
      const first = serializeWorkspace(ctx.db)
      expect(withoutPropertyDrawers(first)).toBe(withoutPropertyDrawers(SOURCE))
      loadWorkspace(ctx.db, first)
      expect(serializeWorkspace(ctx.db)).toBe(first)
      expect(reserialize(first)).toBe(first)
      // The LOGBOOK is the note's; the planning line is not.
      expect(getBlock(ctx, PLUMBER).note).toBe(
        ':LOGBOOK:\nCLOCK: [2026-09-26 Sat 13:40]--[2026-09-26 Sat 14:05] =>  0:25\n:END:\nbring the key',
      )
    })
  })

  it('keeps the schedule when Aleph ticks or unticks a task, and moves a repeating one on (DT3)', () => {
    withCtx(SOURCE, ctx => {
      setTaskState(ctx, idOf(ctx, 'Water the plants'), 'done')
      setTaskState(ctx, PLUMBER, 'todo')
      const text = serializeWorkspace(ctx.db)
      // `+1w` repeats, as in Emacs: the date moves on a week and the task
      // stays to do (docs/plans/datetime.md, DT3).
      expect(text).toMatch(/\*\*\* TODO Water the plants\nSCHEDULED: <2026-10-06 Tue \+1w>\n/)
      expect(text).toMatch(/:LAST_REPEAT: \[[^\]]+\]\n:END:/)
      expect(text).toContain('*** TODO Call the plumber\nDEADLINE: <2026-09-27 Sun>\n:PROPERTIES:\n')
      setTaskState(ctx, PLUMBER, 'done')
      expect(serializeWorkspace(ctx.db)).toMatch(/\*\*\* DONE Call the plumber\nCLOSED: \[[^\]]+\] DEADLINE: <2026-09-27 Sun>\n/)
    })
  })

  it('reads a drawer Emacs indented, and writes it back at column zero', () => {
    const indented = SOURCE.replace(
      `*** The plan\n${drawer(LINKED)}`,
      `*** The plan\n   SCHEDULED: <2026-10-01 Thu>\n   :PROPERTIES:\n   :ID: ${LINKED}\n   :CREATED: ${STAMP}\n   :END:\n   what it is\n`,
    )
    withCtx(indented, ctx => {
      // The link from Home still reaches it: the id was read.
      expect(getBlock(ctx, LINKED).content).toBe('The plan')
      expect(getBlock(ctx, LINKED).note).toBe('   what it is')
      const text = serializeWorkspace(ctx.db)
      expect(text).toContain(`*** The plan\nSCHEDULED: <2026-10-01 Thu>\n${drawer(LINKED)}   what it is\n`)
    })
  })

  it('keeps a planning line under a heading that is only a link', () => {
    const scheduled = SOURCE.replace(
      '*** The plan\n',
      `*** [[id:\${PLUMBER}][Call the plumber]]\nSCHEDULED: <2026-10-02 Fri>\n*** The plan\n`,
    )
    withCtx(scheduled, ctx => {
      const text = serializeWorkspace(ctx.db)
      expect(text).toMatch(/\*\*\* \[\[id:[^\]]+\]\[Call the plumber\]\]\nSCHEDULED: <2026-10-02 Fri>\n:PROPERTIES:\n/)
      loadWorkspace(ctx.db, text)
      expect(serializeWorkspace(ctx.db)).toBe(text)
    })
  })

  it('keeps the rows under a link-only heading, under it', () => {
    const wrapped = SOURCE.replace(
      '*** The plan\n',
      `*** [[id:\${LINKED}][the plan]]\n**** first step\n**** second step\n*** The plan\n`,
    )
    withCtx(wrapped, ctx => {
      const wrapper = ctx.db
        .prepare("SELECT p.block_id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = ?")
        .pluck()
        .get(HOME, `[[id:\${LINKED}][the plan]]`) as string
      expect(wrapper).toBeTruthy()
      const kids = ctx.db
        .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position')
        .pluck()
        .all(wrapper)
      expect(kids).toEqual(['first step', 'second step'])
      const text = serializeWorkspace(ctx.db)
      expect(text).toMatch(/\*\*\* \[\[id:[^\]]+\]\[the plan\]\]\n:PROPERTIES:\n:ID: [^\n]+\n/)
      expect(withoutPropertyDrawers(text)).toMatch(/\*\*\* \[\[id:[^\]]+\]\[the plan\]\]\n\*\*\*\* first step\n\*\*\*\* second step\n/)
      loadWorkspace(ctx.db, text)
      expect(serializeWorkspace(ctx.db)).toBe(text)
    })
  })

  it('writes no preamble for a file that has none', () => {
    const plain = SOURCE.replace('#+title: Notes\n#+startup: overview\n\n', '')
    withCtx(plain, ctx => {
      expect(serializeWorkspace(ctx.db).startsWith('* Root\n')).toBe(true)
    })
  })
})
