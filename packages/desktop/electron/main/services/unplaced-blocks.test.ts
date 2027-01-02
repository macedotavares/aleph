// A search beside a node someone else shared that the person's outline holds nowhere (macedotavares/aleph-backlog#2444):
// its rows are the newest edits there are, and a run finds the person's own nodes past them without asking again and
// again. The results kept from write to write stay what a run finds, when a row of the node gets a place of its own, is
// held by a field, or comes with the whole node. Each answer is held to one worked out from every block there is.
//
// Every name and every row is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone, type FilterNode, type SearchQuery } from '@aleph/shared'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import type { SharedRoom } from '../db/shared-rows.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock } from './block-edits.js'
import { recentBlocks, searchBlocks } from './block-search.js'
import { addPropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { searchAll, searchMatches } from './global-search.js'
import { liveAmong } from './library-filing.js'
import { createPlacement, removePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { SearchKeeper } from './search-kept.js'
import { setSearchQuery } from './search-queries.js'
import { executeSearchQuery, setBlockKind } from './search.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { fieldRowId } from './tag-fields.js'
import { restoreBlock, trashBlock } from './trash.js'
import { outOfReach } from './unplaced-blocks.js'

const ZONE = hostTimeZone()
const STAMP = '[2027-01-01 Fri 09:00]'
const id = (n: number): string => `019b5a10-0000-7000-8000-${String(n).padStart(12, '0')}`
const [TRIP, PACK, MAPS, FERRY, LIST, MINE, TIDES, VIA] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8)]

const h = (lvl: number, title: string, block: string, extra = ''): string =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${block}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Harbour trip', TRIP) +
  h(4, 'Harbour packing', PACK) +
  h(5, 'Harbour maps', MAPS) +
  h(4, 'Harbour ferry', FERRY) +
  h(3, 'Harbour list', LIST) +
  h(4, 'Harbour notes', MINE) +
  h(4, 'Harbour tides', TIDES) +
  h(2, 'Library', LIBRARY_BLOCK_ID) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'via', VIA, ':TYPE: node\n')

const THEIRS: SharedRoom = {
  room: 'ab'.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2027-01-01T09:00:00.000Z',
  owner: 'cd'.repeat(32),
  theirs: true,
  stay: 1,
}
const HARBOUR: FilterNode = { kind: 'text', text: 'harbour' }

let dir: string
let db: Database
let plain: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-unplaced-blocks-'))
  db = openDatabase(dir)
  plain = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  moveHomeToShared(plain, TRIP, THEIRS)
  db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOME_BLOCK_ID)
})
afterEach(() => {
  vi.restoreAllMocks()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** `n` rows Bea adds to the node, newer than every row of the person's. */
function beaAdds(n: number, from = 100): void {
  const later = (db.prepare('SELECT MAX(updated_at) FROM blocks').pluck().get() as number) + 1
  asSharing(db, () => {
    for (let i = 0; i < n; i++) {
      const row = createBlock(plain, `Harbour row ${String(from + i)}`, null, TRIP, positionAfterLast(db, TRIP), { id: id(from + i) }).block.id
      db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(later + i, row)
    }
  })
}
// A single row of the node gets a place or a field's value only from a file or another computer today, so the guard is lifted.
const add = (ctx: Ctx, block: string, parent: string): void => {
  asSharing(db, () => createPlacement(ctx, block, parent, positionAfterLast(db, parent)))
}
const holdInField = (ctx: Ctx, block: string): void => {
  asSharing(db, () => addPropertyValue(ctx, { id: fieldRowId(MINE, VIA), blockId: MINE, propertyId: VIA }, 'a row', block))
}
const take = (ctx: Ctx, block: string, parent: string): void => {
  const place = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string
  asSharing(db, () => {
    removePlacement(ctx, place)
  })
}
/** The newest `limit` nodes of the outline whose text says "harbour". */
function wanted(limit: number): string[] {
  const all = db
    .prepare("SELECT id FROM blocks WHERE content LIKE 'Harbour%' AND id NOT IN (SELECT block_id FROM trash) ORDER BY updated_at DESC, rowid DESC")
    .pluck()
    .all() as string[]
  const held = liveAmong(db, all)
  return all.filter((n) => held.has(n)).slice(0, limit)
}
const found = async (ctx: Ctx, at: string, query: SearchQuery): Promise<string[]> => (await executeSearchQuery(ctx, at, query)).map((r) => r.block.id)

describe('a search beside a node the outline holds nowhere', () => {
  it('finds the person’s own nodes, running its statement once however many rows the node holds', async () => {
    let ran = 0
    const prepare = db.prepare.bind(db)
    vi.spyOn(db, 'prepare').mockImplementation((sql: string) => {
      const made = prepare(sql)
      if (!sql.includes('ORDER BY b.updated_at DESC, b.rowid DESC')) return made
      const all = made.all.bind(made)
      made.all = (...bound: unknown[]) => {
        ran++
        return all(...bound)
      }
      return made
    })
    beaAdds(60)
    expect(await found(plain, HOME_BLOCK_ID, { filter: HARBOUR, limit: 2 })).toEqual(wanted(2))
    expect(ran).toBe(1)
  })

  it('leaves out the node and its rows, but for a row with a place of its own and those under it', () => {
    expect([...outOfReach(db)].sort()).toEqual([TRIP, PACK, MAPS, FERRY])
    add(plain, PACK, LIST)
    expect([...outOfReach(db)].sort()).toEqual([TRIP, FERRY])
    holdInField(plain, FERRY)
    expect([...outOfReach(db)]).toEqual([TRIP])
    add(plain, TRIP, HOME_BLOCK_ID)
    expect(outOfReach(db).size).toBe(0)
  })
})

/** Writes after which the results kept have to be what a run finds. */
const STEPS: Array<[string, (ctx: Ctx) => void]> = [
  [
    'Bea adds rows',
    () => {
      beaAdds(20, 300)
    },
  ],
  [
    'a row of the node gets a place in the person’s list, with the row under it',
    (ctx) => {
      add(ctx, PACK, LIST)
    },
  ],
  [
    'it loses that place',
    (ctx) => {
      take(ctx, PACK, LIST)
    },
  ],
  [
    'a field of the person’s holds a row Bea added',
    (ctx) => {
      holdInField(ctx, id(301))
    },
  ],
  [
    'the node is placed',
    (ctx) => {
      add(ctx, TRIP, LIST)
    },
  ],
  [
    'the list that holds it goes to the Trash',
    (ctx) => {
      trashBlock(ctx, LIST)
    },
  ],
  [
    'the list comes back',
    (ctx) => {
      restoreBlock(ctx, LIST)
    },
  ],
  [
    'the node is taken away',
    (ctx) => {
      take(ctx, TRIP, LIST)
    },
  ],
  [
    'Bea adds rows again',
    () => {
      beaAdds(20, 400)
    },
  ],
]

describe('results kept beside it', () => {
  it('are kept, and are what the outline holds, after each write', async () => {
    const searches = new SearchKeeper({ margin: 2, movedRows: 3 })
    const changes = new ChangeSets(db)
    changes.install()
    const ctx: Ctx = { ...plain, searches }
    const queries = [3, 50].map((limit) => {
      const node = createBlock(ctx, 'A search', null, HOME_BLOCK_ID, positionAfterLast(db, HOME_BLOCK_ID)).block.id
      const query: SearchQuery = { filter: HARBOUR, limit }
      setBlockKind(ctx, node, 'search')
      setSearchQuery(ctx, node, query)
      return { node, query, limit }
    })
    beaAdds(60)
    changes.drain()
    const check = async (name: string): Promise<void> => {
      for (const { node, query, limit } of queries) {
        // What the keeper answers by itself: null would send the caller to a run of its own.
        expect({ name, limit, ids: await searches.ids(ctx, node, query) }).toEqual({ name, limit, ids: wanted(limit) })
        expect({ name, limit, run: await found(plain, node, query) }).toEqual({ name, limit, run: wanted(limit) })
      }
    }
    await check('at first')
    for (const [name, write] of STEPS) {
      write(ctx)
      const body = changes.drain()
      if (body !== null) searches.take(ctx, body)
      await check(name)
    }
  })
})

describe('a picker and Cmd+F beside it', () => {
  const OWN = [LIST, MINE, TIDES]
  // Aleph's own nodes start with an h too (Home), so only the harbour's are compared.
  const ids = (rows: Array<{ block: { id: string; content: string } }>): string[] =>
    rows.filter((r) => r.block.content.startsWith('Harbour')).map((r) => r.block.id)

  // 60 rows pass what a picker reads; 900 pass what Cmd+F ranks and what a walk of the newest rows reads in one page.
  it.each([60, 900])('list the person’s own nodes, and none of its %i rows', async (n) => {
    beaAdds(n)
    const opened = ids(recentBlocks(plain, 12))
    expect(opened).toEqual(expect.arrayContaining(OWN))
    expect(opened.filter((b) => outOfReach(db).has(b))).toEqual([])
    for (const typed of ['harbour', 'h', 'arbour']) {
      expect({ typed, ids: ids(searchBlocks(plain, typed)).sort() }).toEqual({ typed, ids: [...OWN].sort() })
      expect({ typed, ids: ids(searchMatches(plain, typed)).sort() }).toEqual({ typed, ids: [...OWN].sort() })
      expect({ typed, ids: ids(await searchAll(plain, typed)).sort() }).toEqual({ typed, ids: [...OWN].sort() })
    }
  })

  it('list its rows once it is placed', () => {
    add(plain, TRIP, LIST)
    expect(ids(searchBlocks(plain, 'harbour')).sort()).toEqual([TRIP, PACK, MAPS, FERRY, ...OWN].sort())
  })
})
