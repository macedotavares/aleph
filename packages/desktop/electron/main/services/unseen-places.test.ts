// A search for nodes in more than one place counts the places the person can see (macedotavares/aleph-backlog#2433): a
// place inside a node someone else shared counts once their outline holds that node, as a row's clone mark counts it
// (#2330). The search node's kept results, a list's filter and the Library's filter are each held to a fresh run after
// every write, a write inside the shared node and the placing of it included.
//
// Every name and every row is invented.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, LIBRARY_RESTING_VIEW, NO_VIEW, ROOT_BLOCK_ID, hostTimeZone, type FilterNode } from '@aleph/shared'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import type { SharedRoom } from '../db/shared-rows.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import { shownPlaceCounts } from './clone-rule.js'
import type { Ctx } from './context.js'
import { ListFilters } from './list-filter.js'
import { createPlacement, removePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { SearchKeeper } from './search-kept.js'
import { setSearchQuery } from './search-queries.js'
import { executeSearchQuery, setBlockKind } from './search.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { addTag } from './tag-edits.js'
import { trashBlock } from './trash.js'
import { setBlockView } from './views.js'

const ZONE = hostTimeZone()
const STAMP = '[2027-01-01 Fri 09:00]'
const id = (n: number): string => `019b5a10-0000-7000-8000-${String(n).padStart(12, '0')}`
const [TRIP, TICKETS, NOTES, CARD, CHART, LIST, VIA] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7)]

const h = (lvl: number, title: string, block: string, extra = ''): string =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${block}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const row = (lvl: number, to: string, label: string): string => `${'*'.repeat(lvl)} [[id:${to}][${label}]]\n`

/** A trip plan that holds the person's notes as a row and their card as a row and a value, and a chart they placed twice. */
const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  row(4, NOTES, 'Harbour notes') +
  row(4, CARD, 'Ferry card') +
  h(4, 'Tickets', TICKETS, `:via: [[id:${CARD}][Ferry card]]\n`) +
  h(3, 'My list', LIST) +
  h(4, 'Harbour notes', NOTES) +
  h(4, 'Ferry card', CARD) +
  h(4, 'Tide chart', CHART) +
  row(3, CHART, 'Tide chart') +
  h(2, 'Library', LIBRARY_BLOCK_ID) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'via', VIA, ':TYPE: free\n')

const THEIRS: SharedRoom = {
  room: 'ab'.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2027-01-01T09:00:00.000Z',
  owner: 'cd'.repeat(32),
  theirs: true,
  stay: 1,
}
const TWICE: FilterNode = { kind: 'shape', shape: 'multi-placed' }
const ONCE: FilterNode = { kind: 'not', child: TWICE }
const MINE = [NOTES, CARD, CHART]

let dir: string
let db: Database
let plain: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-unseen-places-'))
  db = openDatabase(dir)
  plain = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  // The node as it arrives from Network: its home under Shared, and no place.
  moveHomeToShared(plain, TRIP, THEIRS)
  db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOME_BLOCK_ID)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const add = (ctx: Ctx, block: string, parent: string): void => {
  createPlacement(ctx, block, parent, positionAfterLast(db, parent))
}
const take = (ctx: Ctx, block: string, parent: string): void => {
  removePlacement(ctx, db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string)
}
/** Which of the person's three nodes a run of the query finds, with nothing kept. */
const found = async (filter: FilterNode): Promise<string[]> => {
  const hits = new Set((await executeSearchQuery(plain, LIST, { filter })).map((r) => r.block.id))
  return MINE.filter((n) => hits.has(n))
}
/** Those the clone mark counts in two places or more. */
const marked = (): string[] => MINE.filter((n) => (shownPlaceCounts(plain, MINE).get(n)?.places ?? 0) > 1)

describe('in more than one place, beside a node someone else shared', () => {
  it('leaves out the places inside it until the person places it, and again once they take it away', async () => {
    expect(await found(TWICE)).toEqual([CHART])
    expect(await found(ONCE)).toEqual([NOTES, CARD])
    add(plain, TRIP, HOME_BLOCK_ID)
    expect(await found(TWICE)).toEqual([NOTES, CARD, CHART])
    expect(await found(ONCE)).toEqual([])
    take(plain, TRIP, HOME_BLOCK_ID)
    expect(await found(TWICE)).toEqual([CHART])
  })

  it('finds a node the person places twice themselves, whatever the shared node holds of it', async () => {
    add(plain, CARD, HOME_BLOCK_ID)
    expect(await found(TWICE)).toEqual([CARD, CHART])
    expect(await found(TWICE)).toEqual(marked())
  })
})

/** Writes, each with what the mark says after it. */
const STEPS: Array<[string, (ctx: Ctx) => void, string[]]> = [
  [
    'the chart gets a row in the shared node',
    (ctx) => {
      asSharing(db, () => {
        createBlock(ctx, `[[id:${CHART}][Tide chart]]`, null, TRIP, positionAfterLast(db, TRIP), { id: id(20) })
      })
    },
    [CHART],
  ],
  [
    'the chart loses its second place',
    (ctx) => {
      take(ctx, CHART, HOME_BLOCK_ID)
    },
    [],
  ],
  [
    'the notes get a second place',
    (ctx) => {
      add(ctx, NOTES, HOME_BLOCK_ID)
    },
    [NOTES],
  ],
  [
    'the node is placed',
    (ctx) => {
      add(ctx, TRIP, HOME_BLOCK_ID)
    },
    [NOTES, CARD, CHART],
  ],
  [
    'the card’s row goes from the placed node',
    (ctx) => {
      asSharing(db, () => {
        trashBlock(ctx, TICKETS)
      })
    },
    [NOTES, CARD, CHART],
  ],
  [
    'the node is taken away',
    (ctx) => {
      take(ctx, TRIP, HOME_BLOCK_ID)
    },
    [NOTES],
  ],
  [
    'the chart’s row in the node reads otherwise',
    (ctx) => {
      asSharing(db, () => {
        updateBlock(ctx, id(20), 'No chart', null)
      })
    },
    [NOTES],
  ],
  [
    'the chart gets a second place again',
    (ctx) => {
      add(ctx, CHART, HOME_BLOCK_ID)
    },
    [NOTES, CHART],
  ],
]

describe('kept current through each write', () => {
  it('a search node’s results, a list’s filter and the Library’s', async () => {
    const searches = new SearchKeeper({ margin: 2, movedRows: 3 })
    const filters = new ListFilters()
    const changes = new ChangeSets(db)
    changes.install()
    const ctx: Ctx = { ...plain, searches, filters }
    for (const n of MINE) addTag(ctx, n, 'task')
    const nodes = [TWICE, ONCE].map((filter) => {
      const node = createBlock(ctx, 'A search', null, HOME_BLOCK_ID, positionAfterLast(db, HOME_BLOCK_ID)).block.id
      setBlockKind(ctx, node, 'search')
      setSearchQuery(ctx, node, { filter })
      return { node, filter }
    })
    setBlockView(ctx, LIST, { ...NO_VIEW, where: { filter: TWICE } })
    setBlockView(ctx, LIBRARY_BLOCK_ID, { ...LIBRARY_RESTING_VIEW, where: { filter: TWICE } })
    changes.drain()
    const read = async () => {
      const kept = await Promise.all(nodes.map(async ({ node, filter }) => (await executeSearchQuery(ctx, node, { filter })).map((r) => r.block.id)))
      const list = (await filters.ready(ctx, LIST))?.matched
      const library = (await filters.library.ready(ctx))?.matched
      const among = (ids: Iterable<string> | undefined): string[] => MINE.filter((n) => new Set(ids).has(n))
      return { twice: among(kept[0]), once: among(kept[1]), list: among(list), library: among(library) }
    }
    const expected = (twice: string[]) => ({ twice, once: MINE.filter((n) => !twice.includes(n)), list: twice, library: twice })
    expect(await read()).toEqual(expected([CHART]))
    for (const [name, write, twice] of STEPS) {
      write(ctx)
      const body = changes.drain()
      if (body !== null) {
        searches.take(ctx, body)
        filters.take(ctx, body)
      }
      expect({ name, mark: marked(), ...(await read()) }).toEqual({ name, mark: twice, ...expected(twice) })
    }
  })
})
