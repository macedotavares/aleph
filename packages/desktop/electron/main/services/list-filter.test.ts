// A list's filter (docs/plans/view-filter.md, `list-filter.ts`): the rows
// under a list its query matches, each under its parents up to the list.
// The kept rows equal a fresh build after every write of the writer's
// random walk, and every list whose shown rows changed is named in its
// change set, which a window reads again. A window under the filter reads
// its shown rows alone, says where the others sit, and counts a row's rows
// as the filter shows them.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { formatViewWhere, NO_VIEW, type FilterNode, type SearchQuery } from '@aleph/shared'
import { DETAIL, HOME, PROJECT, SOURCE, STEP, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { throughLine, throughLineAt } from '../../../test-support/through-line.js'
import { changedOutside, reloadInSlices, rowsToChange } from '../../../test-support/outside-reload.js'
import { ChangeSets, type ChangeSetBody } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { createBlock, updateBlock } from './blocks.js'
import type { Ctx } from './context.js'
import { ListFilters } from './list-filter.js'
import { readChildrenWindow } from './list-window.js'
import { positionAfterLast } from './positions.js'
import { TrashHeldWatch } from './trash-held.js'
import { setBlockView } from './views.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-list-filter-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const where = (filter: FilterNode): SearchQuery => ({ filter })
const filterOn = (ctx: Ctx, list: string, filter: FilterNode) => setBlockView(ctx, list, { ...NO_VIEW, where: where(filter) })
const placementOf = (block: string) => db.prepare('SELECT id FROM placements WHERE block_id = ? ORDER BY rowid LIMIT 1').pluck().get(block) as string

describe('a filtered list', () => {
  it('shows the rows its query matches under their parents, and leaves the rest out', async () => {
    const filters = new ListFilters()
    const ctx: Ctx = { db, requestOrgSync: () => {}, filters }
    filterOn(ctx, HOME, { kind: 'text', text: 'detail' })
    const kept = (await filters.ready(ctx, HOME))!
    // "A detail" stands under "A step" under "Project", and in Home's own
    // rows too: both shown, with their parents; the rest of Home out.
    const details = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id IN (?, ?)').pluck().all(DETAIL, STEP, HOME) as string[]
    expect(details).toHaveLength(2)
    expect([...kept.shown].sort()).toEqual([placementOf(PROJECT), placementOf(STEP), ...details].sort())
    expect(kept.matchedRows).toBe(2)
    const home = readChildrenWindow(ctx, { parentId: HOME, at: { index: 0 }, count: 50, within: HOME })
    expect(home.rows.map((r) => r.block.id)).toEqual([PROJECT, DETAIL])
    expect(home.length).toBe(2)
    // The others' places, for an edit to step round (P4).
    expect(home.hidden!.length).toBeGreaterThan(0)
    // Project's count is of the rows the filter shows under it.
    expect(home.rows[0]!.facts?.children).toBe(1)
    // Unfiltered, the same list reads whole.
    expect(readChildrenWindow(ctx, { parentId: HOME, at: { index: 0 }, count: 50 }).rows.length).toBeGreaterThan(1)
  })

  it('keeps the row you type in until you leave it', async () => {
    const notified: Array<Array<string | null>> = []
    const filters = new ListFilters((lists) => notified.push([...lists]))
    const ctx: Ctx = { db, requestOrgSync: () => {}, filters }
    const writer = new OrgWriter(db)
    writer.install()
    const changes = new ChangeSets(db)
    changes.install()
    filterOn(ctx, HOME, { kind: 'text', text: 'detail' })
    changes.drain()
    await filters.ready(ctx, HOME)
    filters.hold(HOME, placementOf(DETAIL))
    updateBlock(ctx, DETAIL, 'A thing', null)
    filters.take(ctx, changes.drain()!)
    expect(filters.get(HOME)!.shown.has(placementOf(DETAIL))).toBe(true)
    expect(filters.get(HOME)!.matchedRows).toBe(0)
    // A row Enter makes stays while the row held is the same.
    const made = createBlock(ctx, 'Unmatched new row', null, STEP, positionAfterLast(db, STEP)).block.id
    filters.take(ctx, changes.drain()!)
    expect(filters.get(HOME)!.shown.has(placementOf(made))).toBe(true)
    // Left, it goes, and the lists it leaves are told.
    filters.hold(HOME, null)
    expect(filters.get(HOME)!.shown.size).toBe(0)
    expect(notified.at(-1)).toContain(STEP)
  })
})

/** The filters the walk keeps: on Home and on Project, by text, by a tag, by a field, by a task's state. */
const FILTERS: Array<[list: string, filter: FilterNode]> = [
  [HOME, { kind: 'text', text: 'a' }],
  [HOME, { kind: 'tag', op: 'has-any', tags: ['task'] }],
  [PROJECT, { kind: 'text', text: 'step' }],
  [HOME, { kind: 'property', key: 'status', op: 'exists', values: [] }],
]

// A reload of many headings lands in slices (EA15b part 4, step 7): the
// filter takes each slice's change set, on an index where a heading whose
// rows were dropped is not yet written again.
describe.each([
  ['a tag', { kind: 'tag', op: 'has-any', tags: ['task'] }],
  ['words', { kind: 'text', text: 'outside' }],
] as Array<[string, FilterNode]>)('a filter on Home by %s', (_name, filter) => {
  it('follows a change of many headings made outside Aleph, landed in slices', async () => {
    const writer = new OrgWriter(db)
    writer.install()
    writer.render()
    const trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    const changes = new ChangeSets(db)
    changes.install()
    const filters = new ListFilters()
    const ctx: Ctx = { db, requestOrgSync: () => trashHeld.settle(), filters }
    filterOn(ctx, HOME, filter)
    const rows = rowsToChange(ctx)
    changes.drain()
    await filters.ready(ctx, HOME)
    const before = new Map(filters.get(HOME)!.shownIn)
    const bodies: ChangeSetBody[] = []
    const slice = () => {
      const part = changes.drain()
      if (part === null) return
      filters.take(ctx, part)
      bodies.push(part)
    }
    const { size, slices } = await reloadInSlices(db, text => changedOutside(text, rows), slice)
    ctx.requestOrgSync()
    slice()
    expect(size).toBeGreaterThanOrEqual(50)
    expect(slices).toBeGreaterThan(50)
    // Kept through it: no slice let the filter go.
    const kept = filters.get(HOME)!
    expect(kept).not.toBeNull()
    const fresh = (await new ListFilters().ready(ctx, HOME))!
    // A row new to the list stays shown until the row held changes, with its parents.
    const expected = new Set(fresh.shown)
    const add = (id: string) => {
      if (expected.has(id) || !fresh.rows.has(id)) return
      expected.add(id)
      for (const parent of fresh.rows.get(id)!.parents) if (parent !== null) add(parent)
    }
    for (const id of filters.heldIn(HOME)) add(id)
    expect([...kept.shown].sort()).toEqual([...expected].sort())
    expect(kept.matchedRows).toBe(fresh.matchedRows)
    expect(fresh.matchedRows).toBeGreaterThan(5)
    // Every list whose shown rows changed was named, for a window to read it again.
    const named = new Set(bodies.flatMap(b => b.lists))
    for (const parent of new Set([...before.keys(), ...kept.shownIn.keys()])) {
      const was = [...(before.get(parent) ?? [])].sort().join()
      const now = [...(kept.shownIn.get(parent) ?? [])].sort().join()
      if (was !== now) expect(named.has(parent), `${parent} not named`).toBe(true)
    }
  }, 60_000)
})

const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 300)

describe.each(FILTERS)('a filter on %s', (list, filter) => {
  it(`follows a random walk of ${STEPS} steps`, async () => {
    const writer = new OrgWriter(db)
    writer.install()
    writer.render()
    const trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    const changes = new ChangeSets(db)
    changes.install()
    const filters = new ListFilters()
    const ctx: Ctx = { db, requestOrgSync: () => trashHeld.settle(), filters }
    filterOn(ctx, list, filter)
    // Some rows the filter can match, made before the walk starts.
    for (const text of ['A step further', 'Another thing']) createBlock(ctx, text, null, list, positionAfterLast(db, list))
    changes.drain()
    await filters.ready(ctx, list)
    const random = seeded(Number(process.env['ALEPH_WALK_SEED'] ?? 0xf17e))
    const { ops, at, pick } = walkOps(ctx, random)
    for (at.n = 0; at.n < STEPS; at.n++) {
      const before = new Map(filters.get(list)?.shownIn ?? [])
      const write = () => {
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing, or rolls back what it began.
        }
      }
      // One step in ten is a large write of three (EA15b part 3): in slices,
      // inside one transaction, the filter taking each slice's change set,
      // whose named lists the check below reads with the last one's.
      const sliced: ChangeSetBody[] = []
      // A slice that lets the filter go (its view changed, or a definition)
      // leaves the slices after it no filter to name lists for: no window
      // reads until the write ends, and it reads the list whole then.
      let letGo = false
      const slice = () => {
        const part = changes.drain()
        if (part === null) return
        filters.take(ctx, part)
        sliced.push(part)
        if (filters.get(list) === null) letGo = true
      }
      if (throughLineAt(at.n)) await throughLine(db, [write, write, write], slice)
      else write()
      const body = changes.drain()
      if (body !== null) filters.take(ctx, body)
      const bodies = [...sliced, ...(body === null ? [] : [body])]
      // Let go (its view changed, or a definition): built again, as a read would.
      const kept = filters.get(list) ?? (await filters.ready(ctx, list))
      if (formatViewWhere(where(filter)) === null || kept === null) continue
      const fresh = (await new ListFilters().ready(ctx, list))!
      // A row new to the list stays shown until the row held changes, with its parents.
      const expected = new Set(fresh.shown)
      const add = (id: string) => {
        if (expected.has(id) || !fresh.rows.has(id)) return
        expected.add(id)
        for (const parent of fresh.rows.get(id)!.parents) if (parent !== null) add(parent)
      }
      for (const id of filters.heldIn(list)) add(id)
      expect([...kept.shown].sort(), `step ${at.n}`).toEqual([...expected].sort())
      expect(kept.matchedRows, `step ${at.n}`).toBe(fresh.matchedRows)
      // Every list whose shown rows changed was named, for a window to read it again.
      if (bodies.length === 0 || letGo || filters.get(list) === null) continue
      const named = new Set(bodies.flatMap(b => b.lists))
      for (const parent of new Set([...before.keys(), ...kept.shownIn.keys()])) {
        const was = [...(before.get(parent) ?? [])].sort().join()
        const now = [...(kept.shownIn.get(parent) ?? [])].sort().join()
        if (was !== now) expect(named.has(parent), `step ${at.n}: ${parent} not named`).toBe(true)
      }
    }
  }, 300_000)
})
