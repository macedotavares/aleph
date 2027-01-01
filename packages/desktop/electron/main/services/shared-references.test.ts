// References and every count of them leave out the rows of a node someone else shared while the person hasn't placed it
// (macedotavares/aleph-backlog#2314): the person's node lists what their own outline holds. Placing the node brings its
// rows back, and taking its place away leaves them out again. The node's own page reads its rows as any page does.
//
// Every name and every row is invented.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, formulaSourceKey, hostTimeZone, mergeEdit, present, removeEdit } from '@aleph/shared'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import type { SharedRoom } from '../db/shared-rows.js'
import { HANDLERS } from '../ipc/registry.js'
import { loadWorkspace } from '../org-sync/load.js'
import { getReferenceCount } from './block-reads.js'
import { getChildren } from './child-rows.js'
import { referenceParts } from './complete-rows.js'
import type { Ctx } from './context.js'
import { rowHash } from './formula-columns.js'
import { readGraphColumns } from './formula-graph-lists.js'
import { readRowBlock } from './formula-world.js'
import { createPlacement, removePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { getBlockReferences, getInverseRelations, readFieldWindows, readMentionsWindows, readNamedWindows } from './references.js'
import { moveHomeToShared } from './shared-home.js'
import { getUnlinkedMentions, readUnlinkedWindows } from './unlinked-mentions.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-12-30 Wed 09:00]'
const id = (n: number): string => `019b5a10-0000-7000-8000-${(0xc000 + n).toString(16).padStart(12, '0')}`
const TRIP = id(1)
const BEFORE = id(2)
const ASK = id(3)
const TICKETS = id(4)
const NOTES = id(10)
const MINE = id(11)
const PLAIN = id(12)
const MY_TICKET = id(13)
const CHART = id(14)
const CARD = id(15)
const ABOUT = id(30)
const VIA = id(31)

const h = (lvl: number, title: string, block: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${block}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const link = (to: string, label: string) => `[[id:${to}][${label}]]`
const toNotes = link(NOTES, 'Harbour notes')
const fields = `:about: ${toNotes}\n:via: ${toNotes}\n`

/** A trip plan whose rows name the person's harbour notes in every way References reads, beside rows of the person's that do. */
const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, `Read ${toNotes} beside ${link(ASK, 'the question')} and [[file:assets/tides.pdf][the tides]] with ${link(CARD, 'the ferry card')}`, BEFORE) +
  `**** [[ref:${NOTES}][Harbour notes]]\n` +
  h(4, 'Ask about the harbour notes', ASK) +
  h(4, 'Tickets', TICKETS, fields) +
  h(3, 'Harbour notes', NOTES) +
  h(3, `Mine, see ${toNotes}`, MINE) +
  h(3, 'The harbour notes are long', PLAIN) +
  h(3, 'My ticket', MY_TICKET, fields) +
  h(3, 'Ferry card', CARD) +
  h(3, 'A line from the tide tables', CHART, ':KIND: quote\n:NOTER_PAGE: (1 . 0.5)\n:NOTER_DOCUMENT: assets/tides.pdf\n') +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'about', ABOUT, ':TYPE: free\n') +
  h(3, 'via', VIA, ':TYPE: free\n:INVERSE: Bookings\n')

const THEIRS: SharedRoom = {
  room: 'ab'.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2026-12-30T09:00:00.000Z',
  owner: 'cd'.repeat(32),
  theirs: true,
  stay: 1,
}

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-shared-references-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  // The node as it arrives from Network: its home under Shared, and no place.
  moveHomeToShared(ctx, TRIP, THEIRS)
  db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(TRIP, HOME_BLOCK_ID)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const place = (): void => {
  createPlacement(ctx, TRIP, HOME_BLOCK_ID, positionAfterLast(db, HOME_BLOCK_ID))
}
const unplace = (): void => {
  removePlacement(ctx, db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TRIP, HOME_BLOCK_ID) as string)
}

const blocks = (entries: ReadonlyArray<{ block: { id: string } }>): string[] => entries.map((e) => e.block.id).sort()
const refs = (of: string) => getBlockReferences(ctx, of, 50, 0, 50, 0, 50, 0, HOME_BLOCK_ID)

/** Every list and count of the harbour notes' References, and of the field's own page. */
function seen() {
  const r = refs(NOTES)
  const [mentions] = readMentionsWindows(ctx, NOTES, [[0, 10]])
  const [about] = readFieldWindows(ctx, NOTES, 'about', [[0, 10]])
  const [bookings] = readNamedWindows(ctx, NOTES, 'Bookings', [[0, 10]])
  const [unlinkedWindow] = readUnlinkedWindows(ctx, NOTES, [[0, 10]])
  const unlinked = getUnlinkedMentions(ctx, NOTES, 50, 0)
  const formula = readGraphColumns(db, formulaSourceKey({ kind: 'refs', of: NOTES }), '.', rowHash).columns?.rowids ?? []
  return {
    mentioned: [r.mentionedInTotal, blocks(r.mentionedIn)],
    mentionedWindow: [mentions?.length, blocks(mentions?.rows ?? [])],
    cloned: [r.clonedInTotal, r.clonedIn.map((c) => c.parent.block.id)],
    appears: r.appearsAsProperty.map((g) => [g.propertyName, g.total, blocks(g.entries)]),
    appearsWindow: [about?.length, blocks(about?.rows ?? [])],
    named: getInverseRelations(ctx, NOTES).map((s) => [s.name, s.total, blocks(s.entries)]),
    namedWindow: [bookings?.length, blocks(bookings?.rows ?? [])],
    unlinked: [unlinked.total, blocks(unlinked.entries)],
    unlinkedWindow: [unlinkedWindow?.length, blocks(unlinkedWindow?.rows ?? [])],
    formula: Array.from(formula, (rowid) => readRowBlock(db, true, rowid)).sort(),
    count: getReferenceCount(ctx, NOTES),
    row: getChildren(ctx, HOME_BLOCK_ID).find((row) => row.block.id === NOTES)?.referenceCount,
    parts: referenceParts(ctx, NOTES),
    heldBy: blocks(refs(ABOUT).heldBy),
  }
}

/** What the person's own rows give, with no row of the trip plan. */
const OWN = {
  mentioned: [1, [MINE]],
  mentionedWindow: [1, [MINE]],
  cloned: [0, []],
  appears: [['about', 1, [MY_TICKET]]],
  appearsWindow: [1, [MY_TICKET]],
  named: [['Bookings', 1, [MY_TICKET]]],
  namedWindow: [1, [MY_TICKET]],
  unlinked: [1, [PLAIN]],
  unlinkedWindow: [1, [PLAIN]],
  formula: [MINE, MY_TICKET],
  // Its place under Home, one link and two fields.
  count: 4,
  row: 4,
  parts: { places: 1, links: 1, fields: 2, tagged: 0 },
  heldBy: [MY_TICKET],
}

/** The same with the trip plan's rows too. */
const WITH_THEIRS = {
  mentioned: [2, [BEFORE, MINE]],
  mentionedWindow: [2, [BEFORE, MINE]],
  cloned: [1, [TRIP]],
  appears: [['about', 2, [TICKETS, MY_TICKET]]],
  appearsWindow: [2, [TICKETS, MY_TICKET]],
  named: [['Bookings', 2, [TICKETS, MY_TICKET]]],
  namedWindow: [2, [TICKETS, MY_TICKET]],
  unlinked: [2, [ASK, PLAIN]],
  unlinkedWindow: [2, [ASK, PLAIN]],
  formula: [BEFORE, TICKETS, MINE, MY_TICKET],
  count: 8,
  row: 8,
  parts: { places: 2, links: 2, fields: 4, tagged: 0 },
  heldBy: [TICKETS, MY_TICKET],
}

describe('the References of a node a row of someone else’s shared node names', () => {
  it('list and count the rows of that node only while the person places it', () => {
    expect(seen()).toEqual(OWN)
    place()
    expect(seen()).toEqual(WITH_THEIRS)
    unplace()
    expect(seen()).toEqual(OWN)
  })

  it('leave its rows out of a clipping’s Clipped from too', () => {
    expect(blocks(refs(CHART).clippedFrom)).toEqual([])
    place()
    expect(blocks(refs(CHART).clippedFrom)).toEqual([BEFORE])
    unplace()
    expect(blocks(refs(CHART).clippedFrom)).toEqual([])
  })

  it('read as any page does on the node’s own rows, which name one another', () => {
    expect([refs(ASK).mentionedInTotal, blocks(refs(ASK).mentionedIn)]).toEqual([1, [BEFORE]])
    expect(getReferenceCount(ctx, ASK)).toBe(2)
  })

  it('are named by the change set of the write that places the node or takes its place away', () => {
    const changes = new ChangeSets(db)
    changes.install()
    place()
    expect(changes.drain()?.refs).toContain(NOTES)
    unplace()
    expect(changes.drain()?.refs).toContain(NOTES)
  })
})

describe('a row of the person’s that only a row of the unplaced node links to', () => {
  const rowOf = (block: string) => present(getChildren(ctx, HOME_BLOCK_ID).find((row) => row.block.id === block))
  /** Whether each way a merge or a delete asks lets the row go: the main process's merge, and the merge and the delete at the key. */
  function goes(block: string) {
    const [away, into] = [rowOf(block), rowOf(MINE)]
    const content = `${into.block.content}${away.block.content}`
    const merge = { into, away, content, before: into.block.content, note: null, awayRows: [], intoRows: [], at: 7 }
    // `canMergeAway` asks this channel so (`src/services/merge-guard.test.ts`), and lets a block of one reference go.
    const every = present(HANDLERS.get_reference_count)(ctx, { id: block, every: true }) as number
    return { merge: every <= 1, mergeAtKey: mergeEdit(merge) !== null, removeAtKey: removeEdit(away) !== null }
  }
  const KEPT = { merge: false, mergeAtKey: false, removeAtKey: false }

  it('counts the link for no one to see, and is kept for it as a linked row is', () => {
    expect([refs(CARD).mentionedInTotal, rowOf(CARD).referenceCount, getReferenceCount(ctx, CARD)]).toEqual([0, 1, 1])
    expect(goes(CARD)).toEqual(KEPT)
    // A row nothing links to goes each way, so the answers above are the link's.
    expect(goes(PLAIN)).toEqual({ merge: true, mergeAtKey: true, removeAtKey: true })
  })

  it('is kept while the person places the node too, its link counted', () => {
    place()
    expect([rowOf(CARD).referenceCount, getReferenceCount(ctx, CARD)]).toEqual([2, 2])
    expect(goes(CARD)).toEqual(KEPT)
  })
})
