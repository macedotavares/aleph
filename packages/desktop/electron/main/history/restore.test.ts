// Restore stays inside the page (H2, docs/plans/history.md): rows added
// since stay, rows removed since come back, and nothing outside the page
// changes, a node that also lives elsewhere coming back as a copy. Undo and
// redo write the receipt's rows back exactly.

import { describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { changedSections, scanSections } from '@aleph/org'
import { runMigrations, seedIfNeeded } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from '../services/context.js'
import { trashBlock } from '../services/trash.js'
import { applyRestoreReceipt, nodeVersions, restoreVersion, subtreeIds } from './restore.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const STAMP = '[2026-10-08 Thu 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ROOT = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}`
const HOME = `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`

const PAGE = 'r0000000-0000-4000-a000-000000000001'
const KICKOFF = 'r0000000-0000-4000-a000-000000000002'
const BUDGET = 'r0000000-0000-4000-a000-000000000003'
const AGENDA = 'r0000000-0000-4000-a000-000000000004'
const OTHER = 'r0000000-0000-4000-a000-000000000005'
const SHARED = 'r0000000-0000-4000-a000-000000000006'
const ADDED = 'r0000000-0000-4000-a000-000000000007'

function index(text: string): Ctx {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  seedIfNeeded(db)
  loadWorkspace(db, text)
  return { db, requestOrgSync: () => {} }
}

const VERSION = `${ROOT}${HOME}*** Project
${drawer(PAGE)}**** Kickoff
${drawer(KICKOFF)}***** Agenda
${drawer(AGENDA)}**** Budget
${drawer(BUDGET)}**** Notes from the call
${drawer(SHARED)}*** Elsewhere
${drawer(OTHER)}**** [[id:${SHARED}][Notes from the call]]
`

/** The page's rows as text and children, outside the page left out. */
const sections = (ctx: Ctx) => scanSections(serializeWorkspace(ctx.db))
const children = (ctx: Ctx, id: string) => sections(ctx).byId.get(id)?.children ?? []
const text = (ctx: Ctx, id: string) => (ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined) ?? null

/** The blocks outside the page, the Library aside, and the nodes that also live there. */
function outsideIds(ctx: Ctx): string[] {
  const page = subtreeIds(ctx.db, PAGE)
  const ids = [...sections(ctx).byId.keys()].filter(id => !page.has(id) && id !== '00000000-0000-0000-0000-000000000002')
  return [...ids, SHARED, BUDGET]
}

/** Those blocks' own lines and children, as one string to compare. */
function outside(ctx: Ctx, ids: string[]): string {
  const s = sections(ctx)
  return ids.map(id => `${id}|${s.byId.get(id)?.own ?? ''}|${(s.byId.get(id)?.children ?? []).join(',')}`).join('\n')
}

describe('Restore', () => {
  it('puts text back, brings a removed row back with its id, and keeps a row added since', () => {
    const version = index(VERSION)
    const live = index(
      VERSION.replace('**** Kickoff\n', '**** Kickoff, rescheduled\n')
        .replace(`***** Agenda\n${drawer(AGENDA)}`, '')
        .replace(`**** Notes from the call\n`, `**** Added since\n${drawer(ADDED)}**** Notes from the call\n`),
    )
    const receipt = restoreVersion(live, version.db, PAGE)
    expect(text(live, KICKOFF)).toBe('Kickoff')
    expect(children(live, KICKOFF)).toEqual([AGENDA])
    expect(children(live, PAGE)).toEqual([KICKOFF, BUDGET, ADDED, SHARED])
    expect(receipt.copied).toBe(0)
  })

  it('takes a row out of the trash, with its id', () => {
    const version = index(VERSION)
    const live = index(VERSION)
    trashBlock(live, BUDGET)
    restoreVersion(live, version.db, PAGE)
    expect(live.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(BUDGET)).toBeUndefined()
    expect(children(live, PAGE)).toContain(BUDGET)
  })

  it('a clone whose text changed comes back as a copy; the node elsewhere is untouched', () => {
    const version = index(VERSION)
    const live = index(VERSION.replace('**** Notes from the call\n', '**** Notes, edited from Elsewhere\n'))
    const ids = outsideIds(live)
    const before = outside(live, ids)
    const receipt = restoreVersion(live, version.db, PAGE)
    expect(text(live, SHARED)).toBe('Notes, edited from Elsewhere')
    const kids = children(live, PAGE)
    expect(kids).not.toContain(SHARED)
    const copy = kids[kids.length - 1]!
    expect(text(live, copy)).toBe('Notes from the call')
    expect(receipt.copied).toBe(1)
    expect(children(live, OTHER)).toEqual([SHARED])
    expect(outside(live, ids)).toBe(before)
  })

  it('a clone that is as it was stays the clone', () => {
    const version = index(VERSION)
    const live = index(VERSION.replace('**** Budget\n', '**** Budget for Q4\n'))
    restoreVersion(live, version.db, PAGE)
    expect(children(live, PAGE)).toEqual([KICKOFF, BUDGET, SHARED])
  })

  it('a row moved to another page since comes back as a copy, and stays where it went', () => {
    const version = index(VERSION)
    const live = index(
      VERSION.replace(`**** Budget\n${drawer(BUDGET)}`, '').replace(
        `**** [[id:${SHARED}]`,
        `**** Budget\n${drawer(BUDGET)}**** [[id:${SHARED}]`,
      ),
    )
    const ids = outsideIds(live)
    const before = outside(live, ids)
    restoreVersion(live, version.db, PAGE)
    const kids = children(live, PAGE)
    expect(kids).toHaveLength(3)
    expect(kids).not.toContain(BUDGET)
    expect(text(live, kids[1]!)).toBe('Budget')
    expect(children(live, OTHER)).toEqual([BUDGET, SHARED])
    expect(outside(live, ids)).toBe(before)
  })

  it('a row moved within the page goes back where it was', () => {
    const version = index(VERSION)
    const live = index(
      VERSION.replace(`**** Budget\n${drawer(BUDGET)}`, '').replace(
        `***** Agenda\n`,
        `***** Budget\n${drawer(BUDGET)}***** Agenda\n`,
      ),
    )
    restoreVersion(live, version.db, PAGE)
    expect(children(live, PAGE)).toEqual([KICKOFF, BUDGET, SHARED])
    expect(children(live, KICKOFF)).toEqual([AGENDA])
  })

  it('undo writes the page back as it was, and redo as the restore left it', () => {
    const version = index(VERSION)
    const live = index(
      VERSION.replace('**** Kickoff\n', '**** Kickoff, rescheduled\n')
        .replace('**** Notes from the call\n', '**** Notes, edited from Elsewhere\n')
        .replace(`***** Agenda\n${drawer(AGENDA)}`, ''),
    )
    const was = serializeWorkspace(live.db)
    const receipt = restoreVersion(live, version.db, PAGE)
    const restored = serializeWorkspace(live.db)
    applyRestoreReceipt(live, receipt, 'before')
    expect(changedSections(scanSections(was), scanSections(serializeWorkspace(live.db))).blocks.size).toBe(0)
    applyRestoreReceipt(live, receipt, 'after')
    expect(changedSections(scanSections(restored), scanSections(serializeWorkspace(live.db))).blocks.size).toBe(0)
  })
})

/** A film whose `summary` holds a typed value, a node that lives in that field, with a row under it. */
const FILM = 'r0000000-0000-4000-a000-000000000011'
const SUMMARY = 'r0000000-0000-4000-a000-000000000012'
const TYPED = 'r0000000-0000-4000-a000-000000000013'
const SCENE = 'r0000000-0000-4000-a000-000000000014'
const FILMED = `${ROOT}${HOME}*** A film
${drawer(FILM)}**** Properties
:PROPERTIES:
:KIND: properties
:END:
***** [[id:${SUMMARY}][summary]]
****** A slow first act
${drawer(TYPED)}******* the kitchen scene
${drawer(SCENE)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** summary
${drawer(SUMMARY, ':TYPE: free\n')}`

describe('Restore, a value that lives in the page’s field', () => {
  it('is what the fixture says: a node with no row, held by the film’s field', () => {
    const live = index(FILMED)
    expect(live.db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(TYPED)).toBe(0)
    expect(live.db.prepare('SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?').pluck().get(TYPED)).toBe(1)
    expect(live.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(SCENE)).toEqual([TYPED])
  })

  it('undo writes the value’s text back as it was', () => {
    const version = index(FILMED)
    const live = index(FILMED.replace('A slow first act\n', 'A slow first act, cut\n'))
    const was = serializeWorkspace(live.db)
    const receipt = restoreVersion(live, version.db, FILM)
    applyRestoreReceipt(live, receipt, 'before')
    expect(serializeWorkspace(live.db)).toBe(was)
  })
})

describe('a node’s versions', () => {
  it('is empty without a history', async () => {
    expect(await nodeVersions(index(VERSION), PAGE)).toEqual([])
  })
})
