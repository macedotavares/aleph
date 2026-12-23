// The nodes a day draws from its tag's Template, as a connection reads and
// writes them (backlog #1737, `connection-drawn.ts`): `today` and `read_node`
// list them where the day shows them, marked drawn, under the ids their
// copies will take; a write that names one makes its copy first, through the
// copying's own writer, in one step with the write. So the Alfred step
// (`scripts/alfred-log-search.py`) finds the Template's "Searches" and writes
// under it, and makes no second one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { dayBlockId, present } from '@aleph/shared'
import { drawer } from '../../../test-support/org-headings.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { settingsFromIndex, writeSettingsToIndex } from '../workspace-settings.js'
import { settleCalendarTags } from './calendar-tags.js'
import { getChildren } from './child-rows.js'
import { applyStepOps, runTool, type ToolAnswer } from './connection-tools.js'
import type { Ctx } from './context.js'
import { drawnTemplateOf } from './drawn-template.js'

const JOURNAL = 'ab000000-0000-4000-a000-000000000001'
const SEARCHES = 'ab000000-0000-4000-a000-000000000003'
const TOMORROW = 'ab000000-0000-4000-a000-000000000004'
const PINNED = 'ab000000-0000-4000-a000-000000000005'
const DAY = dayBlockId(2026, 9, 25)

// #journal's Template: Searches, then Tomorrow with Pinned under it. The day holds one row of its own.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-09 September
***** 2026-09-25 Friday
****** written today
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** journal
${drawer(JOURNAL)}**** Template
${drawer('ab000000-0000-4000-a000-000000000002', ':KIND: template\n')}***** Searches
${drawer(SEARCHES)}***** Tomorrow
${drawer(TOMORROW)}****** Pinned
${drawer(PINNED)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}`

interface Row {
  id: string
  text: string
  drawn?: true
  rows?: Row[]
}

let dir: string
let db: Database

beforeEach(() => {
  // Noon on the day, so `today` names it whatever the clock says.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 25, 12, 0))
  dir = mkdtempSync(join(tmpdir(), 'aleph-connection-drawn-'))
  db = openDatabase(dir)
  loadWorkspace(db, ORG)
  writeSettingsToIndex(db, { ...settingsFromIndex(db), calendarTags: { year: null, month: null, day: JOURNAL } }, Date.now())
  settleCalendarTags(db)
})

afterEach(() => {
  vi.useRealTimers()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const call = (name: string, args: Record<string, unknown>) => runTool(ctx(), 'Alfred', name, args)
const rowsOf = (answer: ToolAnswer) => (JSON.parse(answer.text) as { rows: Row[] }).rows
const today = async () => rowsOf(await call('today', {}))
const shape = (rows: Row[]): unknown[] => rows.map((r) => [r.text, ...(r.drawn ? ['drawn'] : []), ...(r.rows ? [shape(r.rows)] : [])])
const own = (parent: string) => getChildren(ctx(), parent).map((r) => r.block.content)
const drawnSources = () => (drawnTemplateOf(ctx(), DAY)?.rows ?? []).map((r) => r.sourceId)
const markOf = (id: string) => db.prepare('SELECT template_source_id AS source, template_tag AS tag FROM blocks WHERE id = ?').get(id)
const undo = (answer: ToolAnswer) => applyStepOps(ctx(), present(answer.step).undo, null)
const redo = (answer: ToolAnswer) => applyStepOps(ctx(), present(answer.step).redo, 'Alfred')

/** What the Alfred step does: the row named Searches among today's, made at the end when there is none, and the search under it. */
async function alfred(entry: string): Promise<ToolAnswer> {
  const find = async () => (await today()).find((r) => r.text === 'Searches')?.id
  let parent = await find()
  if (parent === undefined) {
    await call('add_nodes', { parent: 'today', nodes: [{ text: 'Searches' }] })
    parent = await find()
  }
  return call('add_nodes', { parent: present(parent), nodes: [{ text: entry }] })
}

/** The index is what a load of the files it writes builds. */
function loadsAlike(): void {
  const written = serializeWorkspace(db)
  const againDir = mkdtempSync(join(tmpdir(), 'aleph-connection-drawn-again-'))
  const again = openDatabase(againDir)
  try {
    loadWorkspace(again, written)
    expect(serializeWorkspace(again)).toBe(written)
  } finally {
    again.close()
    rmSync(againDir, { recursive: true, force: true })
  }
}

describe('the nodes a day draws from its tag’s Template, through a connection (#1737)', () => {
  it('lists them where the day shows them, marked drawn, under the same ids at every read, and writes nothing', async () => {
    const before = serializeWorkspace(db)
    const rows = await today()
    expect(shape(rows)).toEqual([['Searches', 'drawn'], ['Tomorrow', 'drawn', [['Pinned', 'drawn']]], ['written today']])
    const page = rowsOf(await call('read_node', { id: '2026-09-25' }))
    expect(page.map((r) => r.id)).toEqual(rows.map((r) => r.id))
    expect(serializeWorkspace(db)).toBe(before)
    expect(own(DAY)).toEqual(['written today'])
  })

  it('puts an Alfred search under the Searches the Template gives the day, made the day’s own copy, and makes no second one', async () => {
    await alfred('olive oil')
    await alfred('tide tables')
    expect(own(DAY)).toEqual(['Searches', 'written today'])
    const copy = present(getChildren(ctx(), DAY)[0]).block.id
    expect(markOf(copy)).toEqual({ source: SEARCHES, tag: 'journal' })
    expect(own(copy)).toEqual(['olive oil', 'tide tables'])
    expect(drawnSources()).toEqual([TOMORROW, PINNED])
    expect(shape(await today())).toEqual([['Searches', [['olive oil'], ['tide tables']]], ['Tomorrow', 'drawn', [['Pinned', 'drawn']]], ['written today']])
    expect(serializeWorkspace(db)).toContain(`:TEMPLATE_SOURCE: ${SEARCHES}`)
    loadsAlike()
  })

  it('undoes the search and the copy as one step, the Template’s node drawn again, and redoes both', async () => {
    const drawnId = present((await today()).find((r) => r.text === 'Searches')).id
    const step = await alfred('olive oil')
    expect(step.step?.label).toBe('Alfred: a node under Searches')
    undo(step)
    expect(own(DAY)).toEqual(['written today'])
    expect(drawnSources()).toEqual([SEARCHES, TOMORROW, PINNED])
    expect((await today()).find((r) => r.text === 'Searches')).toEqual({ id: drawnId, text: 'Searches', drawn: true })
    redo(step)
    expect(own(DAY)).toEqual(['Searches', 'written today'])
    expect(markOf(drawnId)).toEqual({ source: SEARCHES, tag: 'journal' })
    expect(own(drawnId)).toEqual(['olive oil'])
    loadsAlike()
  })

  it('makes the copy of a drawn node any write names, with the drawn nodes above it, and a delete keeps it out of the day until its undo', async () => {
    const rows = await today()
    const tomorrow = present(rows.find((r) => r.text === 'Tomorrow'))
    await call('edit_node', { id: tomorrow.id, text: 'Tomorrow: call the plumber' })
    expect(own(DAY)).toEqual(['Searches', 'Tomorrow: call the plumber', 'written today'])
    expect(markOf(tomorrow.id)).toEqual({ source: TOMORROW, tag: 'journal' })
    expect(drawnSources()).toEqual([PINNED])
    const pinned = present(tomorrow.rows?.[0]).id
    const deleted = await call('delete_node', { id: pinned })
    expect(drawnSources()).toEqual([])
    expect(own(tomorrow.id)).toEqual([])
    loadsAlike()
    // Its undo draws it again; its redo keeps it out again.
    undo(deleted)
    expect(drawnSources()).toEqual([PINNED])
    redo(deleted)
    expect(drawnSources()).toEqual([])
    loadsAlike()
  })

  it('refuses a read that names a drawn node, saying where it shows, and a write refused takes its copy back', async () => {
    const searches = present((await today()).find((r) => r.text === 'Searches')).id
    await expect(call('read_node', { id: searches })).rejects.toThrow(/drawn/)
    await expect(call('set_property', { id: searches, property: 'Nothing like it', value: { list: true } })).rejects.toThrow(/value or node is needed/)
    expect(own(DAY)).toEqual(['written today'])
    expect(drawnSources()).toEqual([SEARCHES, TOMORROW, PINNED])
  })

  it('lists what a day not made yet draws without making it, and a write naming one makes the day and the copy under the id read before', async () => {
    // The next morning: the app ran overnight, and nothing made the day.
    vi.setSystemTime(new Date(2026, 8, 26, 9, 0))
    const next = dayBlockId(2026, 9, 26)
    const blocks = () => db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()
    const before = blocks()
    const rows = await today()
    expect(shape(rows)).toEqual([
      ['Searches', 'drawn'],
      ['Tomorrow', 'drawn', [['Pinned', 'drawn']]],
    ])
    expect(rowsOf(await call('read_node', { id: '2026-09-26' })).map((r) => r.id)).toEqual(rows.map((r) => r.id))
    expect(blocks()).toBe(before)
    const searches = present(rows[0]).id
    const step = await alfred('olive oil')
    expect(own(next)).toEqual(['Searches'])
    expect(markOf(searches)).toEqual({ source: SEARCHES, tag: 'journal' })
    expect(own(searches)).toEqual(['olive oil'])
    expect(shape(await today())).toEqual([
      ['Searches', [['olive oil']]],
      ['Tomorrow', 'drawn', [['Pinned', 'drawn']]],
    ])
    loadsAlike()
    // Its undo takes the copy away and leaves the day, as add_nodes leaves a day it made; the row is drawn again under its id.
    undo(step)
    expect(own(next)).toEqual([])
    expect((await today())[0]).toEqual({ id: searches, text: 'Searches', drawn: true })
    redo(step)
    expect(own(searches)).toEqual(['olive oil'])
  })

  it('lists only the day’s own nodes when its level gives no tag', async () => {
    writeSettingsToIndex(db, { ...settingsFromIndex(db), calendarTags: { year: null, month: null, day: null } }, Date.now())
    settleCalendarTags(db)
    expect(shape(await today())).toEqual([['written today']])
  })
})
