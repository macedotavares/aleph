// Every row keeps its :ID: and its times in the file
// (docs/plans/row-ids-and-times.md).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { createBlock, updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { createPlacement, getChildren, movePlacement } from '../services/placements.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { reserialize } from './test-support.js'

const STAMP = '[2026-09-20 Sun 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const CALENDAR = '00000000-0000-0000-0000-000000000003'
const TAGS = '00000000-0000-0000-0000-000000000004'
const SCHEMA = '00000000-0000-0000-0000-000000000007'
const NOTE = 'ab000000-0000-4000-a000-000000000001'

// Written before every row kept a drawer: Alpha and the day's row have none.
const OLD = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Alpha
*** Note
${drawer(NOTE)}** Calendar
${drawer(CALENDAR)}*** 2026
**** September
***** 24
****** breakfast with Ana
** Schema
${drawer(SCHEMA)}*** Tags
${drawer(TAGS)}**** person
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
/** The drawer written under the first heading reading `heading`. */
const drawerUnder = (text: string, heading: string) =>
  new RegExp(`\\n\\*+ ${heading}\\n:PROPERTIES:\\n:ID: ([^\\n]+)\\n:CREATED: (\\[[^\\]]+\\])\\n:UPDATED: (\\[[^\\]]+\\])\\n`, 'u').exec(text)

describe('every row keeps its ID and its times', () => {
  it('gives a plain row a drawer, and keeps its ID and times through a reload', () => {
    const first = withCtx(OLD, ctx => serializeWorkspace(ctx.db))
    const alpha = drawerUnder(first, 'Alpha')
    expect(alpha).not.toBeNull()
    withCtx(first, ctx => {
      expect(idOf(ctx, 'Alpha')).toBe(alpha![1])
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
      const written = drawerUnder(text, 'Note, edited')!
      expect(written[2]).toBe(STAMP)
      expect(written[3]).not.toBe(STAMP)
    })
  })

  it('a move leaves the edited time alone', () => {
    withCtx(OLD, ctx => {
      const note = getChildren(ctx, HOME).find(c => c.block.id === NOTE)!
      movePlacement(ctx, note.placement.id, HOME, 'a0')
      expect(drawerUnder(serializeWorkspace(ctx.db), 'Note')![3]).toBe(STAMP)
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
      expect(rows[1]![0]).toBe(NOTE)
      expect(rows[2]![0]).not.toBe(NOTE)
    })
  })

  it('a tag block gets a drawer too, so a link to it survives a reload', () => {
    const first = withCtx(OLD, ctx => {
      const person = idOf(ctx, 'person')
      createBlock(ctx, `see [[id:${person}][person]]`, null, HOME, 'z0')
      return serializeWorkspace(ctx.db)
    })
    const tag = drawerUnder(first, 'person')!
    withCtx(first, ctx => {
      expect(idOf(ctx, 'person')).toBe(tag[1])
      expect(getChildren(ctx, HOME).some(c => c.block.content === `see [[id:${tag[1]}][person]]`)).toBe(true)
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
