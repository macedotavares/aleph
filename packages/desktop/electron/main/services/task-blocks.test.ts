// Task blocks (O8, docs/plans/o8-task-blocks.md): Org's `TODO` / `DONE` on
// the heading, through the loader, the index, the service and back out.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { getBlock } from './block-reads.js'
import { createBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { convertToClone } from './clones.js'
import { getChildren } from './child-rows.js'
import { withoutPropertyDrawers } from '../org-sync/test-support.js'
import { present } from '@aleph/shared'
import { setTaskState } from './task-state.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const PLATO = 'ta000000-0000-4000-a000-000000000001'
const SEARCH = 'ta000000-0000-4000-a000-000000000002'
const STATUS = 'ta000000-0000-4000-a000-000000000003'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const SOURCE = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Plan the trip
**** DONE Book flights
**** TODO Book hotel
**** Notes on the city
*** TODO Read [[id:${PLATO}][Plato]]
${drawer('ta000000-0000-4000-a000-000000000009')}*** DONE Call the plumber  :home:
${drawer('ta000000-0000-4000-a000-000000000008')}bring the key
*** Finder
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":null}\n')}*** Holder
${drawer('ta000000-0000-4000-a000-000000000007', `:status: [[id:ta000000-0000-4000-a000-000000000006][Doing]]\n`)}** Library
${drawer(LIBRARY)}*** Plato
${drawer(PLATO)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
${drawer(STATUS, ':TYPE: free\n:MULTI: false\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T, source = SOURCE): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tasks-'))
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

describe('a task through the org file', () => {
  it('loads the keyword as the block\'s task state, off its text', () => {
    withCtx(ctx => {
      const trip = getChildren(ctx, idOf(ctx, 'Plan the trip')).map(c => [c.block.content, c.block.task ?? null])
      expect(trip).toEqual([
        ['Book flights', 'done'],
        ['Book hotel', 'todo'],
        ['Notes on the city', null],
      ])
      const plumber = getBlock(ctx, idOf(ctx, 'Call the plumber'))
      expect(plumber.task).toBe('done')
      expect(plumber.note).toBe('bring the key')
      expect(getBlock(ctx, idOf(ctx, 'Plan the trip')).task).toBeUndefined()
    })
  })

  it('writes it back byte for byte', () => {
    withCtx(ctx => {
      const first = serializeWorkspace(ctx.db)
      expect(withoutPropertyDrawers(first)).toContain('**** DONE Book flights\n**** TODO Book hotel\n**** Notes on the city\n')
      expect(withoutPropertyDrawers(first)).toContain('*** DONE Call the plumber  :home:\n')
      loadWorkspace(ctx.db, first)
      expect(serializeWorkspace(ctx.db)).toBe(first)
    })
  })

  it('keeps a task whose text is a sole link a block of its own', () => {
    withCtx(ctx => {
      const text = serializeWorkspace(ctx.db)
      expect(text).toContain(`*** TODO [[id:${PLATO}][Plato]]\n:PROPERTIES:\n`)
      loadWorkspace(ctx.db, text)
      const row = present(getChildren(ctx, HOME).find(c => c.block.content === `[[id:${PLATO}][Plato]]`))
      expect(row.block.id).not.toBe(PLATO)
      expect(row.block.task).toBe('todo')
    }, SOURCE.replace(`*** TODO Read [[id:${PLATO}][Plato]]\n${drawer('ta000000-0000-4000-a000-000000000009')}`, `*** TODO [[id:${PLATO}][Plato]]\n${drawer('ta000000-0000-4000-a000-000000000009')}`))
  })
})

describe('setTaskState', () => {
  it('adds the keyword, ticks it, and takes it off', () => {
    withCtx(ctx => {
      const notes = idOf(ctx, 'Notes on the city')
      const trip = idOf(ctx, 'Plan the trip')
      // No tag maps its box onto a field, so no field was set (T9).
      expect(setTaskState(ctx, notes, 'todo')).toEqual({ parents: [trip], fields: [], repeat: null })
      expect(serializeWorkspace(ctx.db)).toContain('**** TODO Notes on the city\n')
      setTaskState(ctx, notes, 'done')
      expect(serializeWorkspace(ctx.db)).toContain('**** DONE Notes on the city\n')
      setTaskState(ctx, notes, null)
      expect(serializeWorkspace(ctx.db)).toContain('**** Notes on the city\n')
      expect(getBlock(ctx, notes).task).toBeUndefined()
    })
  })

  it('refuses structure: an anchor, a search node, a property definition, a value block', () => {
    withCtx(ctx => {
      expect(() => setTaskState(ctx, HOME, 'todo')).toThrow(/only content/)
      expect(() => setTaskState(ctx, SEARCH, 'todo')).toThrow(/search/)
      expect(() => setTaskState(ctx, STATUS, 'todo')).toThrow(/only content/)
      const value = ctx.db
        .prepare('SELECT ref_block_id FROM block_property_values LIMIT 1')
        .pluck()
        .get() as string
      expect(() => setTaskState(ctx, value, 'todo')).toThrow(/no place/)
      // Taking a box off is never refused.
      expect(() => setTaskState(ctx, HOME, null)).not.toThrow()
    })
  })

  it('refuses a calendar day', () => {
    const withDay = SOURCE.replace(
      '** Library',
      `** Calendar\n${drawer('00000000-0000-0000-0000-000000000003')}*** 2026\n**** September\n***** 26\n****** written that day\n** Library`,
    )
    withCtx(ctx => {
      expect(() => setTaskState(ctx, idOf(ctx, '26'), 'todo')).toThrow(/only content/)
      expect(() => setTaskState(ctx, idOf(ctx, 'written that day'), 'todo')).not.toThrow()
    }, withDay)
  })

  it('keeps a task row from being folded into a clone', () => {
    withCtx(ctx => {
      const row = createBlock(ctx, `[[id:${PLATO}][Plato]]`, null, HOME, 'zz')
      setTaskState(ctx, row.block.id, 'todo')
      expect(() => convertToClone(ctx, row.placement.id, PLATO)).toThrow(/task/)
    })
  })
})
