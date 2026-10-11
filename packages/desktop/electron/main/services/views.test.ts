// A list's view (V1, docs/plans/views.md): kept in the file as `:SORT:`,
// `:GROUP:` and `:FILTER:`, read back as written; a list in its view keeps
// your order and gives each row its place and group; done tasks hidden.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { updatePropertyDefinition } from './blocks.js'
import type { Ctx } from './context.js'
import { getChildren } from './placements.js'
import { getBlockView, setBlockView } from './views.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const TAGS = '00000000-0000-0000-0000-000000000004'
const PROPS = '00000000-0000-0000-0000-000000000005'
const LIST = 'vw000000-0000-4000-a000-000000000001'
const STATUS = 'vw000000-0000-4000-a000-000000000002'
const OPTIONS = 'vw000000-0000-4000-a000-000000000003'
const TODO = 'vw000000-0000-4000-a000-000000000004'
const DOING = 'vw000000-0000-4000-a000-000000000005'
const PEAR = 'vw000000-0000-4000-a000-000000000011'
const APPLE = 'vw000000-0000-4000-a000-000000000012'
const FIG = 'vw000000-0000-4000-a000-000000000013'
const DATE = 'vw000000-0000-4000-a000-000000000014'
const TASK_TAG = 'vw000000-0000-4000-a000-000000000020'
const DOSES = 'vw000000-0000-4000-a000-000000000030'
// Each row's value is a block of its own, as every value the app makes is.
const dose = (n: number) => `vw000000-0000-4000-a000-00000000004${n}`

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

const SOURCE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'Fruit', LIST, ':SORT: field status desc\n:GROUP: field status\n:FILTER: hide-done\n') +
  h(4, 'Pear', PEAR, `:status: [[id:${TODO}][To do]]\n:doses: [[id:${dose(1)}][4]]\n`) +
  h(4, 'Apple', APPLE, `:status: [[id:${DOING}][Doing]]\n:doses: [[id:${dose(2)}][2]]\n`) +
  h(4, 'DONE Fig', FIG, `:doses: [[id:${dose(3)}][4]]\n`) +
  h(4, 'Date', DATE, `:status: [[id:${TODO}][To do]]\n:doses: [[id:${dose(4)}][4]]\n`) +
  h(2, 'Tags', TAGS) +
  h(3, 'thing', TASK_TAG) +
  h(2, 'Properties', PROPS) +
  h(3, 'status', STATUS, ':TYPE: text\n:MULTI: false\n:VALUES: fixed\n') +
  h(4, 'Options', OPTIONS, ':KIND: options\n') +
  h(5, 'To do', TODO) +
  h(5, 'Doing', DOING) +
  h(3, 'doses', DOSES, ':TYPE: number\n:MULTI: false\n')

function withWorkspace(fn: (ctx: Ctx, db: Database) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-views-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    fn({ db, requestOrgSync: () => {} } as Ctx, db)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const drawerOf = (text: string, id: string) => {
  const at = text.indexOf(`:ID: ${id}`)
  return text.slice(at, text.indexOf(':END:', at))
}

describe("a list's view", () => {
  it('reads from the drawer, and writes back as it was', () => {
    withWorkspace((_ctx, db) => {
      expect(getBlockView(db, LIST)).toEqual({
        sort: { by: 'field', propertyId: STATUS, desc: true },
        groupPropertyId: STATUS,
        hideDone: true,
      })
      const drawer = drawerOf(serializeWorkspace(db), LIST)
      expect(drawer).toContain(':SORT: field status desc\n:GROUP: field status\n:FILTER: hide-done\n')
    })
  })

  it('names its field by the drawer key, which a rename moves', () => {
    withWorkspace((ctx, db) => {
      updatePropertyDefinition(ctx, STATUS, { name: 'stage' })
      expect(drawerOf(serializeWorkspace(db), LIST)).toContain(':SORT: field stage desc\n:GROUP: field stage\n')
    })
  })

  it('places rows by group in its options order, then by the sort, the done task left out', () => {
    withWorkspace((ctx, db) => {
      const rows = getChildren(ctx, LIST)
      // Your order is kept; the done task is gone.
      expect(rows.map(r => r.block.content)).toEqual(['Pear', 'Apple', 'Date'])
      const shown = [...rows].sort((a, b) => a.view!.rank - b.view!.rank)
      expect(shown.map(r => [r.view!.group?.label, r.block.content])).toEqual([
        ['To do', 'Pear'],
        ['To do', 'Date'],
        ['Doing', 'Apple'],
      ])
      expect(shown[0]!.view!.group?.nodeId).toBe(TODO)
    })
  })

  it('sorts by text, either way, and the rows with no text last', () => {
    withWorkspace((ctx) => {
      setBlockView(ctx, LIST, { sort: { by: 'text', propertyId: null, desc: true }, groupPropertyId: null, hideDone: false })
      const shown = [...getChildren(ctx, LIST)].sort((a, b) => a.view!.rank - b.view!.rank)
      expect(shown.map(r => r.block.content)).toEqual(['Pear', 'Fig', 'Date', 'Apple'])
      expect(shown.every(r => r.view!.group === null)).toBe(true)
    })
  })

  it('cleared, leaves the drawer and the list as they were', () => {
    withWorkspace((ctx, db) => {
      setBlockView(ctx, LIST, null)
      expect(getBlockView(db, LIST)).toBeNull()
      expect(drawerOf(serializeWorkspace(db), LIST)).not.toContain(':SORT:')
      const rows = getChildren(ctx, LIST)
      expect(rows.map(r => r.block.content)).toEqual(['Pear', 'Apple', 'Fig', 'Date'])
      expect(rows.every(r => r.view === undefined)).toBe(true)
    })
  })

  it('groups rows with no value last, under "No status"', () => {
    withWorkspace((ctx) => {
      setBlockView(ctx, LIST, { sort: null, groupPropertyId: STATUS, hideDone: false })
      const shown = [...getChildren(ctx, LIST)].sort((a, b) => a.view!.rank - b.view!.rank)
      expect(shown.map(r => [r.view!.group?.label, r.block.content])).toEqual([
        ['To do', 'Pear'],
        ['To do', 'Date'],
        ['Doing', 'Apple'],
        ['No status', 'Fig'],
      ])
    })
  })

  it('groups equal values that are blocks of their own as one, under a label', () => {
    withWorkspace((ctx) => {
      setBlockView(ctx, LIST, { sort: null, groupPropertyId: DOSES, hideDone: false })
      const shown = [...getChildren(ctx, LIST)].sort((a, b) => a.view!.rank - b.view!.rank)
      expect(shown.map(r => [r.view!.group?.label, r.block.content])).toEqual([
        ['2', 'Apple'],
        ['4', 'Pear'],
        ['4', 'Fig'],
        ['4', 'Date'],
      ])
      const fours = shown.filter(r => r.view!.group?.label === '4').map(r => r.view!.group)
      expect(new Set(fours.map(g => g!.key)).size).toBe(1)
      expect(fours.every(g => g!.nodeId === null)).toBe(true)
    })
  })
})

describe('a tag, a field and their containers', () => {
  const TAG = 'vw000000-0000-4000-a000-000000000050'
  const FIELDS = 'vw000000-0000-4000-a000-000000000051'
  const DEF = 'vw000000-0000-4000-a000-000000000052'
  const OPTS = 'vw000000-0000-4000-a000-000000000053'
  const source =
    h(1, 'Root', ROOT) +
    h(2, 'Tags', TAGS) +
    h(3, 'recipe', TAG, ':SORT: text\n') +
    h(4, 'Fields', FIELDS, ':KIND: fields\n:SORT: text\n') +
    `***** [[ref:${DEF}][time]]\n` +
    h(2, 'Properties', PROPS) +
    h(3, 'time', DEF, ':TYPE: text\n:MULTI: false\n:VALUES: fixed\n:SORT: text desc\n') +
    h(4, 'Options', OPTS, ':KIND: options\n:SORT: text\n') +
    h(5, 'Slow', 'vw000000-0000-4000-a000-000000000054') +
    h(5, 'Fast', 'vw000000-0000-4000-a000-000000000055')

  it('take no view: one in the file is left out', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-views-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      const ctx = { db, requestOrgSync: () => {} } as Ctx
      for (const id of [TAG, FIELDS, DEF, OPTS]) expect(getBlockView(db, id)).toBeNull()
      // The schema's order, and no view on the rows for their chips.
      const options = getChildren(ctx, OPTS)
      expect(options.map(r => r.block.content)).toEqual(['Slow', 'Fast'])
      expect(options.every(r => r.view === undefined)).toBe(true)
      expect(getChildren(ctx, TAGS).find(r => r.block.id === TAG)?.block.view).toBeUndefined()
      expect(() => setBlockView(ctx, TAG, { sort: { by: 'text', propertyId: null, desc: false }, groupPropertyId: null, hideDone: false })).toThrow()
      // A container's stays in the file as written; a tag's and a
      // definition's drawers never carried one.
      const out = serializeWorkspace(db)
      expect(drawerOf(out, FIELDS)).toContain(':SORT: text\n')
      expect(drawerOf(out, OPTS)).toContain(':SORT: text\n')
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
