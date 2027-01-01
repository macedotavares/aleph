// The clone mark and the count of places a row shows leave out the places inside a node someone else shared while the
// person hasn't placed it (macedotavares/aleph-backlog#2330): a node of theirs in one place of their own reads as one.
// Placing the shared node brings the mark back, and taking it out again takes the mark away. What keeps or trashes a node
// by its places counts every one of them throughout.
//
// Every name and every row is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone, present } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { landingFor, mergeChanges } from '../../../src/lib/land-changes.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import type { SharedRoom } from '../db/shared-rows.js'
import { HANDLERS } from '../ipc/registry.js'
import { loadWorkspace } from '../org-sync/load.js'
import { loadSerializeData } from '../org-sync/serialize-data.js'
import { buildSnapshot } from '../org-sync/snapshot.js'
import { recordOrgFiles } from '../org-file-state.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  NOTES,
  TRIP,
  TRIP_WORKSPACE,
  heading,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
} from '../sharing/test-support.js'
import { updateBlock } from './block-edits.js'
import { getPlaceCount } from './block-reads.js'
import { getChildren } from './child-rows.js'
import { batchPlaceCounts } from './clone-rule.js'
import { runTool } from './connection-tools.js'
import { isClonePlacement, isListedClonePlacement, linkRowCloneOf, otherPlaces } from './complete-rows.js'
import type { Ctx } from './context.js'
import { createPlacement, removePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { moveHomeToShared } from './shared-home.js'
import { restoreBlock, trashBlock } from './trash.js'

const ZONE = hostTimeZone()
const id = (n: number): string => `019b5a10-0000-7000-8000-${(0xd000 + n).toString(16).padStart(12, '0')}`
const PLAN = id(1)
const BAGS = id(2)
const LINKED = id(3)
const TICKETS = id(4)
const NOTEBOOK = id(10)
const PACKING = id(11)
const STOVE = id(12)
const TENT = id(13)
const ROPE = id(14)
const ROPE_LINK = id(15)
const MINE = id(16)
const GEAR = id(30)

const linkTo = (to: string, label: string): string => `[[id:${to}][${label}]]`
const withField = (drawer: string, field: string): string => drawer.replace(':END:\n', `${field}\n:END:\n`)

/**
 * The person's notebook, whose rows a trip plan places in each way a place is counted: the packing list as a row of its
 * own, the stove by a link alone on a row, the tent by a field. The rope has a link of the person's alone on a row too.
 */
const SOURCE =
  heading(1, 'Root', ROOT_BLOCK_ID) +
  heading(2, 'Home', HOME_BLOCK_ID) +
  heading(3, 'Trip plan', PLAN) +
  heading(4, 'What goes in the bags', BAGS) +
  `***** [[ref:${PACKING}][Packing list]]\n` +
  heading(4, linkTo(STOVE, 'Stove'), LINKED) +
  withField(heading(4, 'Tickets', TICKETS), `:gear: ${linkTo(TENT, 'Tent')}`) +
  heading(3, 'Notebook', NOTEBOOK) +
  heading(4, 'Packing list', PACKING) +
  heading(5, 'Socks', id(20)) +
  heading(4, 'Stove', STOVE) +
  heading(4, 'Tent', TENT) +
  heading(4, 'Rope', ROPE) +
  heading(4, linkTo(ROPE, 'Rope'), ROPE_LINK) +
  heading(4, 'Mine', MINE) +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  withField(heading(3, 'gear', GEAR), ':TYPE: free')

const THEIRS: SharedRoom = {
  room: 'ab'.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2026-12-30T09:00:00.000Z',
  owner: 'cd'.repeat(32),
  theirs: true,
  stay: 1,
}

const placementOf = (db: Database, block: string, parent: string): string =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string

describe('a node with one place of the person’s, and one in a node someone else shared', () => {
  let dir: string
  let db: Database
  let ctx: Ctx

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'aleph-shared-clone-mark-'))
    db = openDatabase(dir)
    ctx = { db, requestOrgSync: () => {} }
    loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
    // The node as it arrives from Network: its home under Shared, and no place.
    moveHomeToShared(ctx, PLAN, THEIRS)
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(PLAN, HOME_BLOCK_ID)
  })
  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const place = (parent = HOME_BLOCK_ID): void => {
    createPlacement(ctx, PLAN, parent, positionAfterLast(db, parent))
  }
  const unplace = (parent = HOME_BLOCK_ID): void => {
    removePlacement(ctx, placementOf(db, PLAN, parent))
  }
  const rowOf = (block: string, parent = NOTEBOOK) => present(getChildren(ctx, parent).find((row) => row.block.id === block))

  /** Each read of `block`'s mark and its count: its list's row, a row read alone, a listing's row, and the count's own. */
  function seen(block: string) {
    const row = rowOf(block)
    return {
      marks: [row.isClone, isClonePlacement(ctx, row.placement.id), isListedClonePlacement(ctx, row.placement.id)],
      counts: [row.facts?.places, getPlaceCount(ctx, block), present(HANDLERS.get_place_count)(ctx, { id: block })],
    }
  }
  const ONE = { marks: [false, false, false], counts: [1, 1, 1] }
  const TWO = { marks: [true, true, true], counts: [2, 2, 2] }

  it.each([
    ['a row', PACKING],
    ['a link alone on a row', STOVE],
    ['a field', TENT],
  ])('shows no clone mark and one place while the node that holds it by %s isn’t placed', (_way, block) => {
    expect(seen(block)).toEqual(ONE)
    place()
    expect(seen(block)).toEqual(TWO)
    unplace()
    expect(seen(block)).toEqual(ONE)
  })

  it('keeps the places the person gave a node', () => {
    expect(seen(ROPE)).toEqual(TWO)
    expect(linkRowCloneOf(ctx, ROPE_LINK, ROPE)).toBe(ROPE)
  })

  it('follows a placed node that holds the shared one, into the Trash and back', () => {
    place(MINE)
    expect(seen(PACKING)).toEqual(TWO)
    trashBlock(ctx, MINE)
    expect(seen(PACKING)).toEqual(ONE)
    restoreBlock(ctx, MINE)
    expect(seen(PACKING)).toEqual(TWO)
  })

  it('reads on the shared node’s own page as on any page', () => {
    const row = rowOf(PACKING, BAGS)
    expect([row.isClone, row.facts?.places, isClonePlacement(ctx, row.placement.id)]).toEqual([true, 2, true])
    expect(linkRowCloneOf(ctx, LINKED, STOVE)).toBe(STOVE)
  })

  it('tells a connection the places the person sees', async () => {
    const places = async (): Promise<number> => (JSON.parse((await runTool(ctx, 'Claude', 'read_node', { id: PACKING })).text) as { places: number }).places
    expect(await places()).toBe(1)
    place()
    expect(await places()).toBe(2)
  })

  it('draws a link alone on a row as a link while the node’s one other place is out of the person’s outline', () => {
    db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(PACKING, NOTEBOOK)
    updateBlock(ctx, MINE, linkTo(PACKING, 'Packing list'), null)
    expect(linkRowCloneOf(ctx, MINE, PACKING)).toBeNull()
    place()
    expect(linkRowCloneOf(ctx, MINE, PACKING)).toBe(PACKING)
  })

  it('marks no clone in the phone’s snapshot until the node is placed', () => {
    recordOrgFiles(db, new Map(), [], { all: [] }, 'b')
    const marked = () => {
      const rows = present(buildSnapshot(ctx, loadSerializeData(db))).nodes[NOTEBOOK]?.rows ?? []
      return rows.filter((row) => row.clone === true).map((row) => row.id)
    }
    expect(marked()).toEqual([ROPE, ROPE_LINK])
    place()
    expect(marked()).toEqual([PACKING, STOVE, TENT, ROPE, ROPE_LINK])
  })

  it('counts every place wherever a place keeps the node', () => {
    for (const block of [PACKING, STOVE, TENT]) {
      expect(batchPlaceCounts(ctx, [block]).get(block)?.places).toBe(2)
      expect(present(HANDLERS.get_place_count)(ctx, { id: block, every: true })).toBe(2)
      // Unwrap, which deletes the row, is left out of its menu by this (`useWrapEntries`).
      expect(rowOf(block).placedUnseen).toBe(true)
    }
    expect(rowOf(ROPE).placedUnseen).toBeUndefined()
    expect(otherPlaces(ctx, MINE, PACKING)).toBe(2)
  })

  it('is read again by the window when the node is placed and when it is taken out', () => {
    const changes = new ChangeSets(db)
    changes.install()
    const shown = [PACKING, STOVE, TENT, ROPE, MINE]
    /** Which of the notebook's rows, on screen, the window reads again once it hears the last write (`landingFor`). */
    const readAgain = () => {
      const heard = mergeChanges([{ ...present(changes.drain()), seq: 1, from: [] }])
      const landing = landingFor(heard, {
        lists: new Map([[NOTEBOOK, new Set(shown)]]),
        links: new Map(),
        byRow: new Set([NOTEBOOK]),
        entries: new Map(),
        topics: [],
        under: new Map(),
      })
      const [rows] = landing.rows
      return [rows?.[0], [...(rows?.[1] ?? [])].sort(), shown.filter((block) => landing.topics.includes(`block:${block}`))]
    }
    const again = [NOTEBOOK, [PACKING, STOVE, TENT], [PACKING, STOVE, TENT]]
    place()
    expect(readAgain()).toEqual(again)
    unplace()
    expect(readAgain()).toEqual(again)
  })
})

describe('Bea, in a node Ana shared with her', () => {
  const roots: string[] = []
  const members: Member[] = []
  let relay: TestRelay

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(AT)
    relay = await startTestRelay()
  })
  afterEach(async () => {
    for (const one of members.splice(0)) await one.close()
    await relay.close()
    removeRoots(roots)
    vi.useRealTimers()
  })

  it('sees the clone mark on her packing list, which a row of Ana’s names, only while she places the trip plan', async () => {
    const make = (actor: Member['actor'], text: string): Member => {
      const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots })
      members.push(made)
      return made
    }
    // Both hold a packing list of one id, as two copies of a page do.
    const a = make(testActor(ana, anaDesktop, 'Ana Lima'), TRIP_WORKSPACE + heading(4, 'Packing list', PACKING))
    const b = make(testActor(bea, beaLaptop, 'Bea Sousa'), EMPTY_WORKSPACE + heading(3, 'Notebook', NOTES) + heading(4, 'Packing list', PACKING))
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
    updateBlock(a.ctx, FERRY, linkTo(PACKING, 'Packing list'), null)
    await until('Ana’s row reaches Bea', () => b.text(FERRY)?.includes(PACKING) === true)

    const seen = () => {
      const row = present(getChildren(b.ctx, NOTES)[0])
      return [row.block.id, row.isClone, row.facts?.places]
    }
    expect(seen()).toEqual([PACKING, false, 1])
    expect(batchPlaceCounts(b.ctx, [PACKING]).get(PACKING)?.places).toBe(2)
    const placed = b.place(TRIP)
    expect(seen()).toEqual([PACKING, true, 2])
    removePlacement(b.ctx, placed)
    expect(seen()).toEqual([PACKING, false, 1])
  }, 60_000)
})
