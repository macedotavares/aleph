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
import { removeValue } from '../services/value-removal.js'
import { addPropertyValue } from '../services/block-properties.js'
import { fieldRowId } from '../services/tag-fields.js'
import { DocumentReader } from '../document/reader.js'
import type { WorkspaceHistory } from './workspace-history.js'
import { getBlockView, setBlockView } from '../services/views.js'
import { applyRestoreReceipt, nodeVersions, restoreVersion } from './restore.js'
import { subtreeIds } from './subtree.js'
import { dayBlockId, present } from '@aleph/shared'
import { settingsFromIndex, writeSettingsToIndex } from '../workspace-settings.js'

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
    const copy = present(kids[kids.length - 1])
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
    expect(text(live, present(kids[1]))).toBe('Budget')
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

describe('Restore and the published mark', () => {
  const marked = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT published FROM blocks WHERE id = ?').pluck().get(id) as string | null
  it('leaves a node’s mark as it is now, since History takes nothing back from the instance', () => {
    const version = index(VERSION)
    const live = index(VERSION.replace(`**** Kickoff\n${drawer(KICKOFF)}`, `**** Kickoff, renamed\n${drawer(KICKOFF, ':PUBLISHED: pub.alephweb.org\n')}`))
    restoreVersion(live, version.db, PAGE)
    expect(text(live, KICKOFF)).toBe('Kickoff')
    expect(marked(live, KICKOFF)).toBe('pub.alephweb.org')
    // Published back then and taken down since: the restore brings no mark back.
    const before = index(VERSION.replace(`**** Kickoff\n${drawer(KICKOFF)}`, `**** Kickoff\n${drawer(KICKOFF, ':PUBLISHED: pub.alephweb.org\n')}`))
    const now = index(VERSION.replace('**** Kickoff\n', '**** Kickoff, renamed\n'))
    restoreVersion(now, before.db, PAGE)
    expect(text(now, KICKOFF)).toBe('Kickoff')
    expect(marked(now, KICKOFF)).toBeNull()
  })

  it('gives a copy under a new id no mark, and the node elsewhere keeps its own', () => {
    const published = VERSION.replace(`**** Notes from the call\n${drawer(SHARED)}`, `**** Notes from the call\n${drawer(SHARED, ':PUBLISHED: pub.alephweb.org\n')}`)
    const version = index(published)
    const live = index(published.replace('**** Notes from the call\n', '**** Notes, edited from Elsewhere\n'))
    restoreVersion(live, version.db, PAGE)
    const copy = present(children(live, PAGE).at(-1))
    expect(text(live, copy)).toBe('Notes from the call')
    expect(marked(live, copy)).toBeNull()
    expect(marked(live, SHARED)).toBe('pub.alephweb.org')
  })
})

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

// Five gaps found by reading `restoreVersion` for backlog #96's plan. Each leaves the page as the version showed it, and
// the index as a load of the files it writes builds it.
describe('Restore, where a row’s places, its Trash and its links meet', () => {
  const places = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id').pluck().all(id)
  const inTrash = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
  const LIBRARY = '00000000-0000-0000-0000-000000000002'
  const PROPERTIES = '00000000-0000-0000-0000-000000000005'
  /** The files written and loaded again: each row's places, the Library's among them, and each field row's source. */
  const reloaded = (ctx: Ctx) => {
    const read = (c: Ctx) => ({
      places: c.db.prepare('SELECT b.content, p.parent_id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id IS NOT NULL ORDER BY p.parent_id, b.content').raw().all(),
      sources: c.db.prepare('SELECT block_id, key, source FROM block_properties ORDER BY block_id, key').raw().all(),
    })
    return { kept: read(ctx), rebuilt: read(index(serializeWorkspace(ctx.db))) }
  }

  it('a row moved within the page and then deleted comes back where the version held it, alone (backlog #1916)', () => {
    const version = index(VERSION)
    const live = index(VERSION.replace(`**** Budget\n${drawer(BUDGET)}`, '').replace(`***** Agenda\n${drawer(AGENDA)}`, `***** Agenda\n${drawer(AGENDA)}***** Budget\n${drawer(BUDGET)}`))
    expect(places(live, BUDGET)).toEqual([KICKOFF])
    trashBlock(live, BUDGET)
    const receipt = restoreVersion(live, version.db, PAGE)
    expect(places(live, BUDGET)).toEqual([PAGE])
    expect(children(live, KICKOFF)).toEqual([AGENDA])
    applyRestoreReceipt(live, receipt, 'before')
    expect([places(live, BUDGET), inTrash(live, BUDGET)]).toEqual([[KICKOFF], true])
    applyRestoreReceipt(live, receipt, 'after')
    expect([places(live, BUDGET), inTrash(live, BUDGET)]).toEqual([[PAGE], false])
  })

  it('a link to a node gone for good gets a node of its name in the Library, as a load gives it (backlog #1917)', () => {
    const GONE = 'r0000000-0000-4000-a000-000000000021'
    const linked = VERSION.replace('**** Budget\n', `**** Budget from [[id:${GONE}][The old plan]]\n`)
    const version = index(linked.replace(`*** Elsewhere\n`, `*** The old plan\n${drawer(GONE)}*** Elsewhere\n`))
    const live = index(VERSION)
    const was = serializeWorkspace(live.db)
    const receipt = restoreVersion(live, version.db, PAGE)
    expect(text(live, GONE)).toBe('The old plan')
    expect(places(live, GONE)).toEqual([LIBRARY])
    const { kept, rebuilt } = reloaded(live)
    expect(kept).toEqual(rebuilt)
    applyRestoreReceipt(live, receipt, 'before')
    expect(text(live, GONE)).toBeNull()
    expect(serializeWorkspace(live.db)).toBe(was)
    applyRestoreReceipt(live, receipt, 'after')
    expect([text(live, GONE), places(live, GONE)]).toEqual(['The old plan', [LIBRARY]])
  })

  it('a property row’s source is what the node’s tags give now, not what they gave then (backlog #1918)', () => {
    const TAG = 'r0000000-0000-4000-a000-000000000022'
    const COST = 'r0000000-0000-4000-a000-000000000023'
    const cost = `***** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n****** [[id:${COST}][cost]]\n******* 40\n${drawer('r0000000-0000-4000-a000-000000000024')}`
    const defs = (bound: boolean) =>
      `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** trip\n${drawer(TAG)}${bound ? `**** Fields\n:PROPERTIES:\n:KIND: fields\n:END:\n***** [[ref:${COST}][cost]]\n` : ''}` +
      `** Properties\n${drawer(PROPERTIES)}*** cost\n${drawer(COST, ':TYPE: free\n')}`
    const page = (title: string) => VERSION.replace(`**** Budget\n${drawer(BUDGET)}`, `**** ${title}  :trip:\n${drawer(BUDGET)}${cost}`)
    const version = index(page('Budget') + defs(true))
    const live = index(page('Budget, cut') + defs(false))
    const source = (ctx: Ctx) => ctx.db.prepare('SELECT source FROM block_properties WHERE block_id = ?').pluck().get(BUDGET)
    expect([source(version), source(live)]).toEqual(['tag', 'adhoc'])
    restoreVersion(live, version.db, PAGE)
    expect(text(live, BUDGET)).toBe('Budget')
    expect(source(live)).toBe('adhoc')
    const { kept, rebuilt } = reloaded(live)
    expect(kept).toEqual(rebuilt)
  })

  it('two places of a node that comes back as a copy are two places of one copy (backlog #1919)', () => {
    const twice = VERSION.replace(`***** Agenda\n${drawer(AGENDA)}`, `***** Agenda\n${drawer(AGENDA)}***** [[id:${SHARED}][Notes from the call]]\n`)
    const version = index(twice)
    const live = index(twice.replace('**** Notes from the call\n', '**** Notes, edited from Elsewhere\n'))
    const receipt = restoreVersion(live, version.db, PAGE)
    const copy = present(children(live, PAGE).at(-1))
    expect(copy).not.toBe(SHARED)
    // A node in two places is filed in the Library, as any is.
    expect(places(live, copy)).toEqual([LIBRARY, PAGE, KICKOFF])
    expect(text(live, copy)).toBe('Notes from the call')
    expect(receipt.copied).toBe(1)
    expect(places(live, SHARED).filter(p => p !== LIBRARY)).toEqual([OTHER])
  })

  it('a row in the Trash that a property outside the page names comes back as a copy, and the property stays as it is (backlog #1920)', () => {
    const PLAN = 'r0000000-0000-4000-a000-000000000025'
    const held = `${VERSION}**** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n***** [[id:${PLAN}][plan]]\n****** [[id:${BUDGET}][Budget]]\n** Properties\n${drawer(PROPERTIES)}*** plan\n${drawer(PLAN, ':TYPE: free\n')}`
    const version = index(held)
    const live = index(held)
    const holding = () => live.db.prepare('SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?').pluck().all(OTHER)
    expect(holding()).toEqual([BUDGET])
    trashBlock(live, BUDGET)
    const receipt = restoreVersion(live, version.db, PAGE)
    expect(inTrash(live, BUDGET)).toBe(true)
    expect(holding()).toEqual([BUDGET])
    const copy = present(children(live, PAGE)[1])
    expect([copy === BUDGET, text(live, copy), receipt.copied]).toEqual([false, 'Budget', 1])
  })
})

describe('a node’s versions', () => {
  it('is empty without a history', async () => {
    expect(await nodeVersions(index(VERSION), PAGE)).toEqual([])
  })
})

describe('a node’s versions, with a history (MC8)', () => {
  const entry = (commit: string, blocks: string[] | null) => ({ commit, at: Date.UTC(2026, 9, 8, 9), writer: 'Mac', blocks })

  it('names the first version, the ones that changed the node itself, and how many rows under it each changed', async () => {
    const ctx = index(VERSION)
    const history = { versionsOf: () => Promise.resolve([entry('c3', [PAGE, KICKOFF, AGENDA]), entry('c2', [BUDGET]), entry('c1', null)]) } as unknown as WorkspaceHistory
    const versions = await nodeVersions({ ...ctx, history }, PAGE)
    expect(versions.map(v => [v.commit, v.first, v.self, v.changed])).toEqual([
      ['c3', false, true, 2],
      ['c2', false, false, 1],
      ['c1', true, true, 0],
    ])
  })
})

describe('Restore, the paths a version holds that the page may not (MC8)', () => {
  /** The definition `summary` gone from the index, as a delete for good leaves it, its fields with it. */
  const gone = (ctx: Ctx) => {
    ctx.db.prepare('DELETE FROM block_properties WHERE property_id = ?').run(SUMMARY)
    ctx.db.prepare('DELETE FROM property_definitions WHERE id = ?').run(SUMMARY)
  }
  const isReference = (ctx: Ctx, parent: string, id: string) =>
    ctx.db.prepare('SELECT is_reference FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, parent)

  it('brings a reference row back while its node is live, and not once its node is in the Trash', () => {
    const referenced = `${ROOT}${HOME}*** Project
${drawer(PAGE)}**** Kickoff
${drawer(KICKOFF)}**** [[ref:${SHARED}][Notes from the call]]
*** Elsewhere
${drawer(OTHER)}**** Notes from the call
${drawer(SHARED)}`
    const without = referenced.replace(`**** [[ref:${SHARED}][Notes from the call]]\n`, '')
    const version = index(referenced)
    expect(isReference(version, PAGE, SHARED)).toBe(1)
    const live = index(without)
    restoreVersion(live, version.db, PAGE)
    expect(isReference(live, PAGE, SHARED)).toBe(1)
    // The node in the Trash: nothing there to show, the reference stays out.
    const gone = index(without)
    trashBlock(gone, SHARED)
    restoreVersion(gone, version.db, PAGE)
    expect(isReference(gone, PAGE, SHARED)).toBeUndefined()
  })

  it('brings a row in the Trash back as a copy while it has a place outside the page', () => {
    const live = index(
      `${ROOT}${HOME}*** Project
${drawer(PAGE)}**** Budget
${drawer(BUDGET)}*** Elsewhere
${drawer(OTHER)}**** [[id:${BUDGET}][Budget]]
`,
    )
    trashBlock(live, BUDGET)
    const version = index(`${ROOT}${HOME}*** Project
${drawer(PAGE)}**** Budget
${drawer(BUDGET)}`)
    const receipt = restoreVersion(live, version.db, PAGE)
    expect(receipt.copied).toBe(1)
    // The row is not taken out of the Trash: its places outside the page would come back with it.
    expect(live.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(BUDGET)).toBeDefined()
    const copy = children(live, PAGE).find(id => id !== BUDGET)
    expect(copy).toBeDefined()
    expect(text(live, copy ?? '')).toBe('Budget')
  })

  it('leaves out a field whose definition went since, and keeps the others', () => {
    const version = index(FILMED)
    const live = index(FILMED.replace('A film', 'A film, cut'))
    gone(live)
    restoreVersion(live, version.db, FILM)
    expect(text(live, FILM)).toBe('A film')
    expect(live.db.prepare('SELECT COUNT(*) FROM block_properties WHERE block_id = ? AND property_id = ?').pluck().get(FILM, SUMMARY)).toBe(0)
    const again = index(FILMED.replace('A film', 'A film, cut'))
    restoreVersion(again, version.db, FILM)
    expect(again.db.prepare('SELECT COUNT(*) FROM block_properties WHERE block_id = ? AND property_id = ?').pluck().get(FILM, SUMMARY)).toBe(1)
  })

  it('brings the hidden fields, the Template rows taken out and the list’s view back with the version', () => {
    const version = index(FILMED)
    version.db.prepare('INSERT INTO block_hidden_fields (block_id, property_id, created_at) VALUES (?, ?, 0)').run(FILM, SUMMARY)
    version.db.prepare('INSERT INTO block_template_declines (block_id, source_id, created_at) VALUES (?, ?, 0)').run(FILM, TYPED)
    const shown = { sort: { by: 'field' as const, propertyId: SUMMARY, desc: true }, groupPropertyId: SUMMARY, hideDone: true, showFields: [SUMMARY], showPath: true }
    setBlockView(version, FILM, { ...shown, where: null })
    const live = index(FILMED.replace('A film', 'A film, cut'))
    restoreVersion(live, version.db, FILM)
    expect(live.db.prepare('SELECT property_id FROM block_hidden_fields WHERE block_id = ?').pluck().all(FILM)).toEqual([SUMMARY])
    expect(live.db.prepare('SELECT source_id FROM block_template_declines WHERE block_id = ?').pluck().all(FILM)).toEqual([TYPED])
    const restored = getBlockView(live.db, FILM)
    expect(restored).toEqual(getBlockView(version.db, FILM))
    expect(restored).toMatchObject({ sort: shown.sort, groupPropertyId: SUMMARY, hideDone: true, showPath: true })
  })

  it('takes a field off the hidden fields when the version never hid it', () => {
    const version = index(FILMED)
    const live = index(FILMED.replace('A film', 'A film, cut'))
    live.db.prepare('INSERT INTO block_hidden_fields (block_id, property_id, created_at) VALUES (?, ?, 0)').run(FILM, SUMMARY)
    restoreVersion(live, version.db, FILM)
    expect(live.db.prepare('SELECT COUNT(*) FROM block_hidden_fields WHERE block_id = ?').pluck().get(FILM)).toBe(0)
  })

  it('leaves a field gone since out of the hidden fields and the view', () => {
    const version = index(FILMED)
    version.db.prepare('INSERT INTO block_hidden_fields (block_id, property_id, created_at) VALUES (?, ?, 0)').run(FILM, SUMMARY)
    setBlockView(version, FILM, { sort: { by: 'field', propertyId: SUMMARY, desc: true }, groupPropertyId: SUMMARY, hideDone: true, showFields: [SUMMARY], showPath: false, where: null })
    const live = index(FILMED.replace('A film', 'A film, cut'))
    gone(live)
    restoreVersion(live, version.db, FILM)
    expect(live.db.prepare('SELECT COUNT(*) FROM block_hidden_fields WHERE block_id = ?').pluck().get(FILM)).toBe(0)
    expect(getBlockView(live.db, FILM)).toMatchObject({ sort: null, groupPropertyId: null, hideDone: true, showPath: false })
  })
})

// A tag for every day (backlog #59, docs/plans/calendar-tags.md): no version
// holds the tag a level gives, so a restore brings back the day's own tags
// alone and settles the level's tag by the setting of the moment.
describe('Restore, a day whose level has a tag', () => {
  const ENTRY = 'r0000000-0000-4000-a000-0000000000e1'
  const NOTE = 'r0000000-0000-4000-a000-0000000000e2'
  const DAY = dayBlockId(2026, 10, 8)
  const dated = (own: boolean, note = 'A note') =>
    `${ROOT}${HOME}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-10 October
***** 2026-10-08 Thursday${own ? '  :entry:' : ''}
****** ${note}
${drawer(NOTE)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** entry
${drawer(ENTRY)}`
  /** `index`, its settings naming #entry for every day before the load, as an open's index holds them. */
  function indexWithDayTag(text: string): Ctx {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    seedIfNeeded(db)
    writeSettingsToIndex(db, { ...settingsFromIndex(db), calendarTags: { year: null, month: null, day: ENTRY } }, 0)
    loadWorkspace(db, text)
    return { db, requestOrgSync: () => {} }
  }
  const tagRows = (ctx: Ctx) => ctx.db.prepare('SELECT tag, implied FROM block_tags WHERE block_id = ?').all(DAY)

  it('keeps the level’s tag on the day, and puts the text back', () => {
    const version = indexWithDayTag(dated(false))
    const live = indexWithDayTag(dated(false, 'A note, changed'))
    expect(tagRows(live)).toEqual([{ tag: 'entry', implied: 1 }])
    restoreVersion(live, version.db, DAY)
    expect(text(live, NOTE)).toBe('A note')
    expect(tagRows(live)).toEqual([{ tag: 'entry', implied: 1 }])
  })

  it('makes the tag the day’s own again where the version held it so', () => {
    const version = indexWithDayTag(dated(true))
    const live = indexWithDayTag(dated(false))
    restoreVersion(live, version.db, DAY)
    expect(tagRows(live)).toEqual([{ tag: 'entry', implied: 0 }])
  })

  it('gives the day the level’s tag back where the version held no tag of its own', () => {
    const version = indexWithDayTag(dated(false))
    const live = indexWithDayTag(dated(true))
    expect(tagRows(live)).toEqual([{ tag: 'entry', implied: 0 }])
    restoreVersion(live, version.db, DAY)
    expect(tagRows(live)).toEqual([{ tag: 'entry', implied: 1 }])
  })
})

// Backlog #96 (docs/plans/restore-through-properties.md): a restore reaches what lives in a page's properties by the
// rules it has for rows, and writes no value without a node (#107).
const PLAY = 'r0000000-0000-4000-a000-000000000015'
const DUE = 'r0000000-0000-4000-a000-000000000016'
const DIRECTOR = 'r0000000-0000-4000-a000-000000000017'
const LENA = 'r0000000-0000-4000-a000-000000000018'
const BORN = 'r0000000-0000-4000-a000-000000000019'
const SHELF = 'r0000000-0000-4000-a000-00000000001a'
const ELSE = 'r0000000-0000-4000-a000-00000000001b'

const stars = (n: number) => '*'.repeat(n)
const outlineAt = (n: number) => `${stars(n)} Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n`
/** The film at level `n`: its summary's typed value with a row under it, then `more`, property headings at `n + 2`. */
const filmAt = (n: number, more = '') =>
  `${stars(n)} A film\n${drawer(FILM)}${outlineAt(n + 1)}${stars(n + 2)} [[id:${SUMMARY}][summary]]\n` +
  `${stars(n + 3)} A slow first act\n${drawer(TYPED)}${stars(n + 4)} the kitchen scene\n${drawer(SCENE)}${more}`
const definitions = (more = '', summary = ':TYPE: free\n') =>
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}*** summary\n${drawer(SUMMARY, summary)}${more}`

/** The film's typed value held by a play's summary too, by a link line. */
const HELD = `${ROOT}${HOME}${filmAt(3)}*** A play\n${drawer(PLAY)}${outlineAt(4)}***** [[id:${SUMMARY}][summary]]\n****** [[id:${TYPED}][A slow first act]]\n${definitions()}`
/** The film on a shelf, and a row of it elsewhere. */
const SHELVED = `${ROOT}${HOME}*** A shelf\n${drawer(SHELF)}${filmAt(4)}*** Elsewhere\n${drawer(ELSE)}**** [[id:${FILM}][A film]]\n${definitions()}`
/** The film with a date in its due, a value written as its line. */
const DATED = `${ROOT}${HOME}${filmAt(3, `***** [[id:${DUE}][due]]\n****** <2026-12-01 Tue>\n`)}${definitions(`*** due\n${drawer(DUE, ':TYPE: date\n:MULTI: false\n')}`)}`
/** The film's director naming a node with a row of its own. */
const DIRECTED =
  `${ROOT}${HOME}${filmAt(3, `***** [[id:${DIRECTOR}][director]]\n****** [[id:${LENA}][Lena Varga]]\n`)}*** Lena Varga\n${drawer(LENA)}**** born in Faro\n${drawer(BORN)}` +
  definitions(`*** director\n${drawer(DIRECTOR, ':TYPE: free\n')}`)
/** The film's summary taking one value. */
const SINGLE = `${ROOT}${HOME}${filmAt(3)}${definitions('', ':TYPE: free\n:MULTI: false\n')}`

describe('Restore, through a node’s properties (backlog #96)', () => {
  const LIBRARY = '00000000-0000-0000-0000-000000000002'
  const one = (ctx: Ctx, sql: string, ...args: unknown[]): unknown => ctx.db.prepare(sql).pluck().get(...args)
  const all = <T>(ctx: Ctx, sql: string, ...args: unknown[]) => ctx.db.prepare(sql).pluck().all(...args) as T[]
  /** Values that name no node: none, after any restore. */
  const unnamed = (ctx: Ctx) => one(ctx, 'SELECT COUNT(*) FROM block_property_values WHERE ref_block_id IS NULL')
  /** The nodes `holder`'s property of the definition `field` names, in order. */
  const named = (ctx: Ctx, holder: string, field: string) =>
    all<string | null>(ctx, 'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND bp.property_id = ? ORDER BY v.position', holder, field)
  const holders = (ctx: Ctx, id: string) =>
    all<string>(ctx, 'SELECT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ? ORDER BY bp.block_id', id)
  const rowsUnder = (ctx: Ctx, id: string) => all<string>(ctx, 'SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position', id)
  const placesOf = (ctx: Ctx, id: string) => all<string>(ctx, 'SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id', id)
  const trashRow = (ctx: Ctx, id: string) =>
    ctx.db.prepare('SELECT root_id, value_from FROM trash WHERE block_id = ?').get(id) as { root_id: string | null; value_from: string | null } | undefined
  const valueId = (ctx: Ctx, ref: string) => one(ctx, 'SELECT id FROM block_property_values WHERE ref_block_id = ?', ref) as string
  const summaryOf = (holder: string) => ({ id: fieldRowId(holder, SUMMARY), blockId: holder, propertyId: SUMMARY })
  const retitled = (source: string) => source.replace(' A film\n', ' A film, again\n')
  const cut = (source: string) => source.replace('A slow first act\n', 'A slow first act, cut\n')

  it('HELD is what it says: the typed value has no row and two holders', () => {
    const live = index(HELD)
    expect([placesOf(live, TYPED), holders(live, TYPED)]).toEqual([[], [FILM, PLAY]])
  })

  it('SHELVED is what it says: the film has two rows', () => {
    const live = index(SHELVED)
    expect(placesOf(live, FILM).filter(p => p !== LIBRARY).sort()).toEqual([ELSE, SHELF].sort())
  })

  it('DATED is what it says: the due value’s node has no row and is written as its line', () => {
    const live = index(DATED)
    const due = present(named(live, FILM, DUE)[0])
    expect(placesOf(live, due)).toEqual([])
    expect(new DocumentReader(live.db).ownLine(due)).not.toBeNull()
  })

  it('DIRECTED is what it says: the director has a row of its own and one holder', () => {
    const live = index(DIRECTED)
    expect([placesOf(live, LENA).filter(p => p !== LIBRARY), holders(live, LENA)]).toEqual([['00000000-0000-0000-0000-000000000008'], [FILM]])
  })

  it('SINGLE is what it says: the summary takes one value', () => {
    expect(one(index(SINGLE), 'SELECT multi FROM property_definitions WHERE id = ?', SUMMARY)).toBe(0)
  })

  it('C1: a typed value takes back its text, and a row under it removed since comes back with its id', () => {
    const version = index(FILMED)
    const live = index(cut(FILMED).replace(`******* the kitchen scene\n${drawer(SCENE)}`, ''))
    const receipt = restoreVersion(live, version.db, FILM)
    expect(text(live, TYPED)).toBe('A slow first act')
    expect(rowsUnder(live, TYPED)).toEqual([SCENE])
    expect(text(live, SCENE)).toBe('the kitchen scene')
    expect(receipt.copied).toBe(0)
    expect(unnamed(live)).toBe(0)
  })

  it('C2: a typed value removed since comes out of the Trash into its property, with no Library entry', () => {
    const version = index(FILMED)
    const live = index(FILMED)
    removeValue(live, valueId(live, TYPED), true)
    expect(trashRow(live, TYPED)).toBeDefined()
    restoreVersion(live, version.db, FILM)
    expect(trashRow(live, TYPED)).toBeUndefined()
    expect(placesOf(live, TYPED)).toEqual([])
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED])
    expect(trashRow(live, SCENE)).toBeUndefined()
    expect(unnamed(live)).toBe(0)
  })

  it('C3: a typed value gone for good is made again with its id, and the row under it', () => {
    const version = index(FILMED)
    const live = index(FILMED.slice(0, FILMED.indexOf('**** Properties')) + FILMED.slice(FILMED.indexOf('\n** Properties\n') + 1))
    expect(text(live, TYPED)).toBeNull()
    restoreVersion(live, version.db, FILM)
    expect([text(live, TYPED), text(live, SCENE)]).toEqual(['A slow first act', 'the kitchen scene'])
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED])
    expect(unnamed(live)).toBe(0)
  })

  it('C4: undo puts the typed value back in the Trash and the Library, and redo takes it out again', () => {
    const version = index(FILMED)
    const live = index(FILMED)
    removeValue(live, valueId(live, TYPED), true)
    const receipt = restoreVersion(live, version.db, FILM)
    applyRestoreReceipt(live, receipt, 'before')
    expect(trashRow(live, TYPED)?.value_from).not.toBeNull()
    expect(placesOf(live, TYPED)).toEqual([LIBRARY])
    expect(named(live, FILM, SUMMARY)).toEqual([])
    applyRestoreReceipt(live, receipt, 'after')
    expect(trashRow(live, TYPED)).toBeUndefined()
    expect(placesOf(live, TYPED)).toEqual([])
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED])
    expect(trashRow(live, SCENE)).toBeUndefined()
    expect(unnamed(live)).toBe(0)
  })

  it('C5: a typed value a property outside the page holds too is never written; a copy takes its place here', () => {
    const version = index(HELD)
    const live = index(cut(HELD))
    const receipt = restoreVersion(live, version.db, FILM)
    expect(text(live, TYPED)).toBe('A slow first act, cut')
    expect(named(live, PLAY, SUMMARY)).toEqual([TYPED])
    const copy = present(named(live, FILM, SUMMARY)[0])
    expect(copy).not.toBe(TYPED)
    expect(text(live, copy)).toBe('A slow first act')
    expect(rowsUnder(live, copy).map(r => text(live, r))).toEqual(['the kitchen scene'])
    expect(receipt.copied).toBe(2)
    expect(unnamed(live)).toBe(0)
  })

  it('C6: a typed value held outside too that is as it was stays named', () => {
    const version = index(HELD)
    const live = index(retitled(HELD))
    const receipt = restoreVersion(live, version.db, FILM)
    expect(text(live, FILM)).toBe('A film')
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED])
    expect(receipt.copied).toBe(0)
    expect(unnamed(live)).toBe(0)
  })

  it('C7: a copy of a row copies the typed values in its properties, and the rows under them', () => {
    const version = index(SHELVED)
    const live = index(retitled(SHELVED))
    restoreVersion(live, version.db, SHELF)
    const copy = present(rowsUnder(live, SHELF)[0])
    expect(copy).not.toBe(FILM)
    const value = present(named(live, copy, SUMMARY)[0])
    expect(value).not.toBe(TYPED)
    expect(text(live, value)).toBe('A slow first act')
    expect(rowsUnder(live, value)).toHaveLength(1)
    expect(holders(live, TYPED)).toEqual([FILM])
    expect(unnamed(live)).toBe(0)
  })

  it('C8: a row held elsewhere whose typed value changed since comes back as a copy holding the version’s value', () => {
    const version = index(SHELVED)
    const live = index(cut(SHELVED))
    restoreVersion(live, version.db, SHELF)
    const copy = present(rowsUnder(live, SHELF)[0])
    expect(copy).not.toBe(FILM)
    expect(text(live, present(named(live, copy, SUMMARY)[0]))).toBe('A slow first act')
    expect([text(live, FILM), text(live, TYPED), named(live, FILM, SUMMARY)]).toEqual(['A film', 'A slow first act, cut', [TYPED]])
    expect(unnamed(live)).toBe(0)
  })

  it('C9: a property row’s copy of its labels is no difference', () => {
    const version = index(SHELVED)
    const live = index(SHELVED)
    live.db.prepare("UPDATE block_properties SET value = 'x' WHERE block_id = ?").run(FILM)
    const receipt = restoreVersion(live, version.db, SHELF)
    expect(rowsUnder(live, SHELF)).toEqual([FILM])
    expect(receipt.copied).toBe(0)
    expect(unnamed(live)).toBe(0)
  })

  it('C10: a date in a property is compared by its line, so a page as it was writes nothing', () => {
    const version = index(DATED)
    const live = index(DATED)
    expect(restoreVersion(live, version.db, FILM).blocks).toEqual([])
    expect(unnamed(live)).toBe(0)
  })

  it('C11: a date changed since comes back as a node of its own, the node of the new date gone; undo and redo', () => {
    const version = index(DATED)
    const live = index(DATED.replace('<2026-12-01 Tue>', '<2026-12-05 Sat>'))
    const fifth = present(named(live, FILM, DUE)[0])
    const was = serializeWorkspace(live.db)
    const receipt = restoreVersion(live, version.db, FILM)
    const due = named(live, FILM, DUE)
    expect(due).toHaveLength(1)
    expect(text(live, present(due[0]))).toBe('<2026-12-01 Tue>')
    expect(text(live, fifth)).toBeNull()
    expect(unnamed(live)).toBe(0)
    const restored = serializeWorkspace(live.db)
    applyRestoreReceipt(live, receipt, 'before')
    expect(serializeWorkspace(live.db)).toBe(was)
    applyRestoreReceipt(live, receipt, 'after')
    expect(serializeWorkspace(live.db)).toBe(restored)
  })

  it('C11b: a date whose node the file names by its id (as the writer writes it) leaves no node behind when its holder is written', () => {
    const STAMPED = 'r0000000-0000-4000-a000-00000000001c'
    const dated = DATED.replace('****** <2026-12-01 Tue>\n', `****** <2026-12-01 Tue>\n${drawer(STAMPED)}`)
    for (const live of [index(retitled(dated)), index(retitled(dated).replace('<2026-12-01 Tue>', '<2026-12-05 Sat>'))]) {
      const version = index(dated)
      expect(named(live, FILM, DUE)).toEqual([STAMPED])
      restoreVersion(live, version.db, FILM)
      const due = present(named(live, FILM, DUE)[0])
      expect(text(live, due)).toBe('<2026-12-01 Tue>')
      // No block is left that nothing holds: the files would write it nowhere.
      expect(live.db.prepare('SELECT COUNT(*) FROM blocks b WHERE b.id = ? AND NOT EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = b.id)').pluck().get(STAMPED)).toBe(0)
      expect(unnamed(live)).toBe(0)
    }
  })

  it('C12: a row written again keeps its date, with a node', () => {
    const version = index(DATED)
    const live = index(retitled(DATED))
    restoreVersion(live, version.db, FILM)
    expect(text(live, FILM)).toBe('A film')
    expect(text(live, present(named(live, FILM, DUE)[0]))).toBe('<2026-12-01 Tue>')
    expect(unnamed(live)).toBe(0)
  })

  it('C13: a named node gone for good comes back holding its name alone, with no row (#107); undo takes it away', () => {
    const version = index(DIRECTED)
    const live = index(
      retitled(DIRECTED)
        .replace(`*** Lena Varga\n${drawer(LENA)}**** born in Faro\n${drawer(BORN)}`, '')
        .replace(`***** [[id:${DIRECTOR}][director]]\n****** [[id:${LENA}][Lena Varga]]\n`, ''),
    )
    expect(text(live, LENA)).toBeNull()
    const receipt = restoreVersion(live, version.db, FILM)
    expect(text(live, LENA)).toBe('Lena Varga')
    expect(placesOf(live, LENA)).toEqual([])
    expect(text(live, BORN)).toBeNull()
    expect(named(live, FILM, DIRECTOR)).toEqual([LENA])
    expect(unnamed(live)).toBe(0)
    applyRestoreReceipt(live, receipt, 'before')
    expect(text(live, LENA)).toBeNull()
  })

  it('C14: a named node with a row of its own is named again and never written', () => {
    const version = index(DIRECTED)
    const live = index(retitled(DIRECTED).replace('*** Lena Varga\n', '*** Lena V.\n'))
    restoreVersion(live, version.db, FILM)
    expect(text(live, LENA)).toBe('Lena V.')
    expect(named(live, FILM, DIRECTOR)).toEqual([LENA])
    expect(unnamed(live)).toBe(0)
  })

  it('C15: a value typed since stays, after the version’s', () => {
    const version = index(FILMED)
    const live = index(retitled(FILMED))
    const added = present(addPropertyValue(live, summaryOf(FILM), 'The ending works', null).refBlockId)
    restoreVersion(live, version.db, FILM)
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED, added])
    expect(trashRow(live, added)).toBeUndefined()
    expect(unnamed(live)).toBe(0)
  })

  it('C16: in a property that takes one value, the value typed since goes to the Trash; undo and redo', () => {
    const version = index(SINGLE)
    const live = index(SINGLE)
    removeValue(live, valueId(live, TYPED), true)
    const added = present(addPropertyValue(live, summaryOf(FILM), 'A new summary', null).refBlockId)
    const receipt = restoreVersion(live, version.db, FILM)
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED])
    const left = trashRow(live, added)
    expect(left?.root_id).toBeNull()
    expect(left?.value_from).toContain(FILM)
    expect(left?.value_from).toContain(SUMMARY)
    expect(unnamed(live)).toBe(0)
    applyRestoreReceipt(live, receipt, 'before')
    expect(trashRow(live, added)).toBeUndefined()
    expect(named(live, FILM, SUMMARY)).toEqual([added])
    expect(trashRow(live, TYPED)).toBeDefined()
    applyRestoreReceipt(live, receipt, 'after')
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED])
    expect(trashRow(live, added)).toBeDefined()
  })

  it('C17: a holder the version does not hold keeps the value typed into it since, once', () => {
    const version = index(`${ROOT}${HOME}${definitions()}`)
    const live = index(`${ROOT}${HOME}${filmAt(3)}${definitions()}`)
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED])
    restoreVersion(live, version.db, FILM)
    expect(named(live, FILM, SUMMARY)).toEqual([TYPED])
    expect(one(live, 'SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?', TYPED)).toBe(1)
    expect(rowsUnder(live, TYPED)).toEqual([SCENE])
    expect(unnamed(live)).toBe(0)
  })
})

// Backlog #96, step 9: what the walk through properties costs. A screen frame is 16 ms; a gesture's answer, 250 ms.
describe('Restore, the measure of a page of 500 rows with values (backlog #96)', () => {
  it('brings every title back, every value naming a node, and prints its milliseconds', () => {
    const MEASURED = 'r0000000-0000-4000-b000-000000000000'
    const at = (n: number) => `r0000000-0000-4000-b000-${String(n).padStart(12, '0')}`
    const rows = (title: (i: number) => string) =>
      Array.from(
        { length: 500 },
        (_, i) =>
          `**** ${title(i)}\n${drawer(at(2 * i + 1))}${outlineAt(5)}****** [[id:${SUMMARY}][summary]]\n******* A note on row ${i}\n${drawer(at(2 * i + 2))}` +
          `****** [[id:${DUE}][due]]\n******* <2026-12-01 Tue>\n`,
      ).join('')
    const page = (title: (i: number) => string) =>
      `${ROOT}${HOME}*** A long page\n${drawer(MEASURED)}${rows(title)}${definitions(`*** due\n${drawer(DUE, ':TYPE: date\n:MULTI: false\n')}`)}`
    const version = index(page(i => `Row ${i}`))
    const live = index(page(i => `Row ${i}, again`))
    const started = performance.now()
    restoreVersion(live, version.db, MEASURED)
    const took = performance.now() - started
    console.log(`restore of 500 rows, each with a typed value and a date: ${took.toFixed(1)} ms`)
    expect(live.db.prepare("SELECT COUNT(*) FROM blocks WHERE content LIKE 'Row %, again'").pluck().get()).toBe(0)
    expect(live.db.prepare('SELECT COUNT(*) FROM block_property_values WHERE ref_block_id IS NULL').pluck().get()).toBe(0)
  })
})
