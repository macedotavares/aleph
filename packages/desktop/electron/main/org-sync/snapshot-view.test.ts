// A search node's view in the phone's snapshot (backlog #1778,
// ./snapshot-view.ts): the sort, the group, done tasks hidden, the fields each
// result shows and its path, on the search node alone. With the rows that hold
// each result and the values its node carries, the phone's rule over them
// (`SavedSearchView.swift`) shows the path and the fields the Mac shows.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone, NO_VIEW, present, snapshotProblems, type BlockView, type GraphSnapshot, type SearchQuery } from '@aleph/shared'
import { openWorkspaceIndex } from '../open-workspace.js'
import { createBlock } from '../services/block-edits.js'
import { pinBlock } from '../services/favorites.js'
import type { Ctx } from '../services/context.js'
import { executeSearchQuery, setBlockKind } from '../services/search.js'
import { setSearchQuery } from '../services/search-queries.js'
import { setBlockView } from '../services/views.js'
import { loadWorkspace } from './load.js'
import { loadSerializeData } from './serialize-data.js'
import { buildSnapshot, withResults } from './snapshot.js'
import { snapshotView } from './snapshot-view.js'
import { writeFolderText } from './test-support.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const FAVORITES = '00000000-0000-0000-0000-000000000006'
const HOME = '00000000-0000-0000-0000-000000000008'
const GARDEN = 'f8000000-0000-4000-a000-000000000001'
const BEDS = 'f8000000-0000-4000-a000-000000000002'
const BEANS = 'f8000000-0000-4000-a000-000000000003'
const ROSES = 'f8000000-0000-4000-a000-000000000004'
const HEDGE = 'f8000000-0000-4000-a000-000000000005'
const SHED = 'f8000000-0000-4000-a000-000000000006'
const JOB = 'f8000000-0000-4000-a000-000000000011'
const STAGE = 'f8000000-0000-4000-a000-000000000021'
const DUE = 'f8000000-0000-4000-a000-000000000022'
const DOING = 'f8000000-0000-4000-a000-000000000031'

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

// A garden of #job rows: two in a bed, one done, with a stage and a due date;
// a hedge the Library holds alone; a shed in the Library, pinned once
// opened. #job
// gives stage and due.
const SOURCE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'Garden', GARDEN) +
  h(4, 'Beds', BEDS) +
  h(5, 'TODO Plant the beans  :job:', BEANS, `:stage: [[id:${DOING}][Doing]]\n:due: <2026-10-08 Thu>\n`) +
  h(5, 'DONE Water the roses  :job:', ROSES, ':due: <2026-10-01 Thu>\n') +
  h(2, 'Library', LIBRARY) +
  h(3, 'Trim the hedge  :job:', HEDGE, ':due: <2026-10-20 Tue>\n') +
  h(3, 'Fix the shed  :job:', SHED) +
  h(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'job', JOB) +
  h(4, 'Fields', 'f8000000-0000-4000-a000-000000000041', ':KIND: fields\n') +
  `***** [[ref:${STAGE}][stage]]\n` +
  `***** [[ref:${DUE}][due]]\n` +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'stage', STAGE, ':TYPE: free\n:MULTI: false\n') +
  h(4, 'Options', 'f8000000-0000-4000-a000-000000000042', ':KIND: options\n') +
  h(5, 'Doing', DOING) +
  h(3, 'due', DUE, ':TYPE: date\n:MULTI: false\n') +
  h(2, 'Favorites', FAVORITES)

const JOBS: SearchQuery = { filter: { kind: 'tag', op: 'has-any', tags: ['job'] } }

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** The workspace opened from its folder, with a search node for the jobs under Home, set to `view`. */
function workspace(view: BlockView | null): { db: Database; ctx: Ctx; search: string } {
  const root = mkdtempSync(join(tmpdir(), 'aleph-snapshot-view-'))
  dirs.push(root)
  const folder = join(root, 'w')
  writeFolderText(folder, SOURCE)
  const load = (db: Database, content: string, trash: string) => {
    loadWorkspace(db, content, { trash })
  }
  const opened = openWorkspaceIndex(join(root, 'index'), folder, { load, loadVersion: 'b', zone: hostTimeZone() })
  if (!opened.ok) throw opened.error
  const ctx: Ctx = { db: opened.db, requestOrgSync: () => {} }
  const search = createBlock(ctx, 'Jobs', null, HOME, 'zz').block.id
  setBlockKind(ctx, search, 'search')
  setSearchQuery(ctx, search, JOBS)
  if (view !== null) setBlockView(ctx, search, view)
  pinBlock(ctx, SHED)
  return { db: opened.db, ctx, search }
}

/** The snapshot as a run writes it: built, then the search's results. */
async function snapshotOf(ctx: Ctx, search: string): Promise<GraphSnapshot> {
  const results = (await executeSearchQuery(ctx, search, JOBS)).map((r) => r.block.id)
  return withResults(present(buildSnapshot(ctx, loadSerializeData(ctx.db))), new Map([[search, results]]), 'sha')
}

/**
 * The path the phone draws above a result, from the snapshot alone
 * (`SearchIndex.crumbs`): up the rows that hold each node, a place outside
 * the Library first, then the Library, Favorites last; Root and Favorites
 * left out, and none when the path is the Library alone.
 */
function phonePath(s: GraphSnapshot, id: string): string[] {
  const parents = new Map<string, string[]>()
  for (const [holder, node] of Object.entries(s.nodes)) {
    if (node.kind === 'search') continue
    for (const row of node.rows ?? []) parents.set(row.id, [...(parents.get(row.id) ?? []), holder])
  }
  const rank = (p: string) => (p === FAVORITES ? 2 : p === LIBRARY ? 1 : 0)
  const out: string[] = []
  for (let at = id; ; ) {
    const next = (parents.get(at) ?? [])
      .filter((p) => p !== id && !out.includes(p))
      .sort((a, b) => rank(a) - rank(b) || present(s.nodes[a]).created - present(s.nodes[b]).created || (a < b ? -1 : 1))[0]
    if (next === undefined || next === ROOT) break
    out.unshift(next)
    at = next
  }
  const named = out.filter((p) => p !== FAVORITES)
  return named.length === 1 && named[0] === LIBRARY ? [] : named
}

/** The path the Mac draws above a result (`EntryPath`, `pathCrumbs`): Root and Favorites left out, none when it is the Library alone. */
function macPath(path: ReadonlyArray<{ blockId: string }> | undefined): string[] {
  const named = (path ?? []).map((a) => a.blockId).filter((id) => id !== ROOT && id !== FAVORITES)
  return named.length === 1 && named[0] === LIBRARY ? [] : named
}

/**
 * The values the phone shows at a result's end, from the snapshot alone: the
 * view's fields, or the sort's, each value a node's date or title, or its text.
 */
function phoneDetails(s: GraphSnapshot, search: string, id: string): Array<{ field: string; values: string[] }> {
  const view = present(s.nodes[search]).view
  const shown = view?.show ?? (view?.sort?.by === 'field' && view.sort.field !== undefined ? [view.sort.field] : [])
  const fields = present(s.nodes[id]).fields ?? []
  return shown.flatMap((field) => {
    const values = fields
      .filter((f) => f.field === field)
      .flatMap((f) => f.values)
      .map((v) => s.nodes[v]?.date ?? s.nodes[v]?.title ?? v)
    return values.length === 0 ? [] : [{ field, values }]
  })
}

describe('a search node’s view, on the phone (backlog #1778)', () => {
  it('carries the sort, the group, done tasks hidden, the fields each result shows and its path', async () => {
    const view: BlockView = {
      ...NO_VIEW,
      sort: { by: 'field', propertyId: DUE, desc: true },
      groupPropertyId: STAGE,
      hideDone: true,
      showFields: [STAGE, DUE],
      showPath: true,
    }
    const { db, ctx, search } = workspace(view)
    try {
      const s = await snapshotOf(ctx, search)
      expect(present(s.nodes[search]).view).toEqual({
        sort: { by: 'field', field: DUE, desc: true },
        group: STAGE,
        hideDone: true,
        show: [STAGE, DUE],
        paths: true,
      })
      expect(snapshotProblems(s)).toEqual([])
      // A list's view is no search's: the Garden's sort stays the Mac's own.
      setBlockView(ctx, GARDEN, { ...NO_VIEW, sort: { by: 'text', propertyId: null, desc: false }, showPath: true, layout: 'document' })
      expect(present(present(buildSnapshot(ctx, loadSerializeData(ctx.db))).nodes[GARDEN])).toMatchObject({ layout: 'document' })
      expect(present(present(buildSnapshot(ctx, loadSerializeData(ctx.db))).nodes[GARDEN]).view).toBeUndefined()
    } finally {
      db.close()
    }
  })

  it('shows each result the path and the fields the Mac shows, worked out from the snapshot', async () => {
    const view: BlockView = { ...NO_VIEW, sort: { by: 'field', propertyId: DUE, desc: false }, showPath: true }
    const { db, ctx, search } = workspace(view)
    try {
      const s = await snapshotOf(ctx, search)
      const mac = await executeSearchQuery(ctx, search, JOBS)
      // In the Mac's order, the sort's field shown: the Library's hedge has no path, and the pinned shed none either.
      expect(present(s.nodes[search]).results).toEqual(mac.map((r) => r.block.id))
      expect(mac.map((r) => r.block.id)).toEqual([ROSES, BEANS, HEDGE, SHED])
      for (const r of mac) {
        expect(phonePath(s, r.block.id), r.block.id).toEqual(macPath(r.view?.path))
        const macDetails = (r.view?.details ?? []).map((d) => ({ field: d.propertyId, values: d.values }))
        expect(phoneDetails(s, search, r.block.id), r.block.id).toEqual(macDetails)
      }
      expect(phonePath(s, BEANS)).toEqual([HOME, GARDEN, BEDS])
      expect(phonePath(s, HEDGE)).toEqual([])
      expect(phoneDetails(s, search, BEANS)).toEqual([{ field: DUE, values: ['2026-10-08'] }])
      expect(phoneDetails(s, search, SHED)).toEqual([])
    } finally {
      db.close()
    }
  })

  it('names the fields the view shows itself, an empty list when it shows none, and none past the view’s own', async () => {
    const shown = workspace({ ...NO_VIEW, showFields: [STAGE] })
    try {
      const s = await snapshotOf(shown.ctx, shown.search)
      expect(present(s.nodes[shown.search]).view).toEqual({ show: [STAGE] })
      expect(phoneDetails(s, shown.search, BEANS)).toEqual([{ field: STAGE, values: ['Doing'] }])
    } finally {
      shown.db.close()
    }
    const none = workspace({ ...NO_VIEW, sort: { by: 'field', propertyId: STAGE, desc: false }, showFields: [] })
    try {
      const s = await snapshotOf(none.ctx, none.search)
      expect(present(s.nodes[none.search]).view).toEqual({ sort: { by: 'field', field: STAGE }, show: [] })
      expect(phoneDetails(s, none.search, BEANS)).toEqual([])
    } finally {
      none.db.close()
    }
    const plain = workspace(null)
    try {
      expect(present((await snapshotOf(plain.ctx, plain.search)).nodes[plain.search]).view).toBeUndefined()
    } finally {
      plain.db.close()
    }
  })

  it('names no field the snapshot leaves out', () => {
    const listed = new Set([STAGE])
    const view: BlockView = { ...NO_VIEW, sort: { by: 'field', propertyId: DUE, desc: true }, groupPropertyId: DUE, showFields: [DUE, STAGE] }
    expect(snapshotView(view, 'search', listed)).toEqual({ view: { sort: { by: 'field', desc: true }, show: [STAGE] } })
    expect(snapshotView(view, undefined, listed)).toEqual({})
    expect(snapshotView({ ...NO_VIEW, layout: 'cards', sort: { by: 'created', propertyId: null, desc: true } }, 'search', listed)).toEqual({
      layout: 'cards',
      view: { sort: { by: 'created', desc: true } },
    })
    expect(snapshotView(null, 'search', listed)).toEqual({})
  })
})
