// Every row keeps its :ID: and its times in the file
// (docs/plans/row-ids-and-times.md): `:CREATED:` on every heading, whatever
// its id holds (since 2026-11-21), and `:UPDATED:` where an edit landed in a
// later minute (EA12c, docs/plans/ea12-the-folder-of-org-files.md).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { createPlacement, movePlacement } from '../services/placement-edits.js'
import { getChildren } from '../services/child-rows.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { reserialize } from './test-support.js'
import { createdOfId, formatOrgTimestamp } from '@aleph/org'
import { readIndexZone } from '../org-file-state.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-20 Sun 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const CALENDAR = '00000000-0000-0000-0000-000000000003'
const TAGS = '00000000-0000-0000-0000-000000000004'
const NOTE = 'ab000000-0000-4000-a000-000000000001'

// Written before every row kept a drawer: Alpha and the day's row have none.
const OLD = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Alpha
*** Note
${drawer(NOTE)}** Calendar
${drawer(CALENDAR)}*** 2026
**** 2026-09 September
***** 2026-09-24 Thursday
****** breakfast with Ana
** Tags
${drawer(TAGS)}*** person
`

function withCtx<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-row-ids-'))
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
const times = (ctx: Ctx, id: string) =>
  ctx.db.prepare('SELECT created_at AS created, updated_at AS updated FROM blocks WHERE id = ?').get(id) as {
    created: number
    updated: number
  }
/** The drawer written under the first heading reading `heading`: its id, and its times where written. */
const drawerUnder = (text: string, heading: string) =>
  new RegExp(
    `\\n\\*+ ${heading}\\n:PROPERTIES:\\n:ID: ([^\\n]+)\\n(?::CREATED: (\\[[^\\]]+\\])\\n)?(?::UPDATED: (\\[[^\\]]+\\])\\n)?`,
    'u',
  ).exec(text)

describe('every row keeps its ID and its times', () => {
  it('gives a plain row a drawer, and keeps its ID and times through a reload', () => {
    let zone = ''
    const first = withCtx(OLD, ctx => {
      zone = readIndexZone(ctx.db)
      return serializeWorkspace(ctx.db)
    })
    const alpha = drawerUnder(first, 'Alpha')
    expect(alpha).not.toBeNull()
    // Its id holds its time, and the drawer writes it too, for any Org tool.
    expect(createdOfId(present(present(alpha)[1]))).not.toBeNull()
    expect(present(alpha)[2]).toBe(formatOrgTimestamp(present(createdOfId(present(present(alpha)[1]))), zone))
    expect(present(alpha)[3]).toBeUndefined()
    withCtx(first, ctx => {
      expect(idOf(ctx, 'Alpha')).toBe(present(alpha)[1])
      expect(times(ctx, present(present(alpha)[1]))).toEqual({ created: createdOfId(present(present(alpha)[1])), updated: createdOfId(present(present(alpha)[1])) })
      expect(serializeWorkspace(ctx.db)).toBe(first)
    })
    expect(reserialize(first)).toBe(first)
  })

  it('an edit moves the edited time and leaves the created time', () => {
    withCtx(OLD, ctx => {
      const before = times(ctx, NOTE)
      updateBlock(ctx, NOTE, 'Note, edited', null)
      const after = times(ctx, NOTE)
      expect(after.created).toBe(before.created)
      expect(after.updated).toBeGreaterThan(before.updated)
      const text = serializeWorkspace(ctx.db)
      const written = present(drawerUnder(text, 'Note, edited'))
      expect(written[2]).toBe(STAMP)
      expect(written[3]).not.toBe(STAMP)
    })
  })

  it('a move leaves the edited time alone', () => {
    withCtx(OLD, ctx => {
      const note = present(getChildren(ctx, HOME).find(c => c.block.id === NOTE))
      const before = times(ctx, NOTE)
      movePlacement(ctx, note.placement.id, HOME, 'a0')
      expect(times(ctx, NOTE)).toEqual(before)
      // Edited in its creation's minute: no :UPDATED: line.
      const written = present(drawerUnder(serializeWorkspace(ctx.db), 'Note'))
      expect(written[2]).toBe(STAMP)
      expect(written[3]).toBeUndefined()
    })
  })

  it('a row made in the app writes :CREATED: beside the id that holds it, and keeps its times through a reload', () => {
    let zone = ''
    const first = withCtx(OLD, ctx => {
      zone = readIndexZone(ctx.db)
      createBlock(ctx, 'Made today', null, HOME, 'z0')
      return serializeWorkspace(ctx.db)
    })
    const made = present(drawerUnder(first, 'Made today'))
    expect(made[2]).toBe(formatOrgTimestamp(present(createdOfId(present(made[1]))), zone))
    expect(made[3]).toBeUndefined()
    withCtx(first, ctx => {
      expect(times(ctx, present(made[1]))).toEqual({ created: createdOfId(present(made[1])), updated: createdOfId(present(made[1])) })
      expect(serializeWorkspace(ctx.db)).toBe(first)
    })
  })

  it("a row the file dates nowhere takes its calendar day's date", () => {
    withCtx(OLD, ctx => {
      const breakfast = times(ctx, idOf(ctx, 'breakfast with Ana'))
      expect(breakfast.created).toBe(new Date(2026, 8, 24).getTime())
      expect(breakfast.updated).toBe(breakfast.created)
      // Anywhere else, the load's own time.
      expect(Date.now() - times(ctx, idOf(ctx, 'Alpha')).created).toBeLessThan(60_000)
    })
  })

  it('a second heading with an ID already loaded is a copy', () => {
    const copied = OLD.replace('** Calendar\n', `*** Note\n${drawer(NOTE)}** Calendar\n`).replace(
      '*** Note\n',
      '*** Note, the original\n',
    )
    withCtx(copied, ctx => {
      const rows = getChildren(ctx, HOME).map(c => [c.block.id, c.block.content] as const)
      expect(rows.map(([, content]) => content)).toEqual(['Alpha', 'Note, the original', 'Note'])
      expect(present(rows[1])[0]).toBe(NOTE)
      expect(present(rows[2])[0]).not.toBe(NOTE)
    })
  })

  it('a tag block gets a drawer too, so a link to it survives a reload', () => {
    const first = withCtx(OLD, ctx => {
      const person = idOf(ctx, 'person')
      createBlock(ctx, `see [[id:${person}][person]]`, null, HOME, 'z0')
      return serializeWorkspace(ctx.db)
    })
    const tag = present(drawerUnder(first, 'person'))
    withCtx(first, ctx => {
      expect(idOf(ctx, 'person')).toBe(tag[1])
      expect(getChildren(ctx, HOME).some(c => c.block.content === `see [[id:${String(tag[1])}][person]]`)).toBe(true)
    })
  })

  it('a placement line stays bare', () => {
    const text = withCtx(OLD, ctx => {
      createPlacement(ctx, idOf(ctx, 'Alpha'), NOTE, 'a0')
      return serializeWorkspace(ctx.db)
    })
    expect(text).toMatch(/\n\*\*\*\* \[\[id:[^\]]+\]\[Alpha\]\]\n\*\* Library\n/)
  })
})
