// A shared node that stands inside another shared node, and ends for one member (docs/plans/kept-copy.md): the copy
// that member keeps is theirs alone, so the list and the texts of the other node stay as they are for everyone. The
// relay runs in this process, over a real socket. Every name and text is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { addPropertyValue } from '../services/block-properties.js'
import { createPlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { createPropertyDefinition } from '../services/property-definitions.js'
import { fieldRowId } from '../services/tag-fields.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  NOTES,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  documentOf,
  heading,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
} from './test-support.js'

const OWN = '019b5a10-0000-7000-8000-00000000b021'
const TIDE = '019b5a10-0000-7000-8000-00000000b011'
const roots: string[] = []
let relay: TestRelay
let members: Member[] = []

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
})
afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

function person(name: 'ana' | 'bea', text: string): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots })
  members.push(made)
  return made
}

const under = (one: Member, parent: string): string[] =>
  one.db
    .prepare('SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position, p.rowid')
    .pluck()
    .all(parent) as string[]

/** Gives `one`'s "Book the ferry" a field that holds the node `held`, before the trip plan is shared. */
function giveField(one: Member, held: string): void {
  const next = createPropertyDefinition(one.ctx, 'Next', 'text', false).id
  addPropertyValue(one.ctx, { id: fieldRowId(FERRY, next), blockId: FERRY, propertyId: next }, one.text(held) ?? '', held)
}

/** The nodes the fields of "Book the ferry" hold in a member's index. */
const heldBy = (one: Member): string[] =>
  one.db
    .prepare('SELECT v.ref_block_id FROM block_property_values v JOIN block_properties p ON p.id = v.property_id WHERE p.block_id = ?')
    .pluck()
    .all(FERRY) as string[]

/** `one` shares `node`, and `other` joins it by a link and holds `row` of it. */
async function shareWith(one: Member, other: Member, node: string, row: string): Promise<void> {
  expect(await one.service.share(node)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await one.service.nodes()).find((n) => n.node === node)?.opened === true)
  const invited = await one.service.invite(node)
  if (!invited.ok) throw new Error(invited.reason)
  expect(await other.service.join(invited.link)).toEqual({ ok: true })
  await until('the other holds it', () => other.text(row) !== undefined)
  await until('both documents agree', () => documentOf(one, node) === documentOf(other, node))
}

/** Ana's trip plan holds her Notes and a row that links to them, whose field holds a row of theirs; both nodes are shared with Bea. */
async function pair(): Promise<{ a: Member; b: Member }> {
  const a = person('ana', TRIP_WORKSPACE + heading(4, 'My own words', OWN))
  const b = person('bea', EMPTY_WORKSPACE)
  createPlacement(a.ctx, NOTES, PACK, positionAfterLast(a.db, PACK))
  updateBlock(a.ctx, FERRY, `Book the ferry, see [[id:${NOTES}][Notes]]`, null)
  await shareWith(a, b, NOTES, OWN)
  giveField(a, OWN)
  await shareWith(a, b, TRIP, MAPS)
  await until('Bea sees Notes in the trip plan', () => under(b, PACK).includes(NOTES))
  return { a, b }
}

/** Bea adds "Check the tide" in the trip plan, and both documents agree on it. */
async function tide(a: Member, b: Member): Promise<void> {
  createBlock(b.ctx, 'Check the tide', null, PACK, positionAfterLast(b.db, PACK), { id: TIDE })
  await until('Ana sees the tide', () => a.text(TIDE) !== undefined)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
}

describe('a node that stands in another shared node ends for Bea', () => {
  it.each([
    ['Ana takes Bea out of it', (a: Member) => a.service.network({ do: 'remove', node: NOTES, person: bea.key })],
    ['Bea leaves it', (_: Member, b: Member) => b.service.network({ do: 'leave', node: NOTES })],
    ['Ana stops sharing it', (a: Member) => a.service.network({ do: 'stop', node: NOTES })],
  ])('and the other node stays as it is for both: %s', async (_, end) => {
    const { a, b } = await pair()
    expect(under(a, PACK)).toEqual([MAPS, NOTES])
    const link = a.text(FERRY)
    const document = documentOf(a, TRIP)
    expect(link).toContain(NOTES)
    expect(await end(a, b)).toMatchObject({ ok: true })
    await until('Bea lost Notes', () => b.text(NOTES) === undefined && b.service.peek(NOTES) === null)
    const copy = b.db.prepare("SELECT id FROM blocks WHERE content = 'Notes'").pluck().get() as string
    expect(copy).not.toBe(NOTES)
    await b.service.settle()
    expect(documentOf(b, TRIP)).toBe(document)
    // Bea's next edit of that very list carries nothing of the ending either, nor does a restart.
    await tide(a, b)
    // Nor does her edit of the row whose field holds a row of Notes: Ana's field holds it still.
    b.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Ana sees the edit', () => a.text(FERRY) === `Early: ${link ?? ''}`)
    expect(heldBy(a)).toEqual([OWN])
    await b.service.stop()
    b.service = member({ actor: b.actor, relay: relay.address, text: '', clock: Date.now, roots, workspace: b }).service
    await b.service.settle()
    await until('the trip plan is open again', () => b.service.peek(TRIP)?.state.stage === 'open')
    await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
    expect(a.text(FERRY)).toBe(`Early: ${link ?? ''}`)
    // The same link, whose node Bea can't open now.
    expect(b.text(FERRY)).toBe(`Early: Book the ferry, see [[id:${NOTES}][private node]]`)
    expect(heldBy(a)).toEqual([OWN])
    expect(under(a, PACK)).toEqual([MAPS, NOTES, TIDE])
    expect(under(b, PACK)).toEqual([MAPS, TIDE])
    expect(documentOf(a, TRIP)).not.toContain(copy)
  })

  it('and the owner of the other node, who loses it, sends nothing of the field that held it', async () => {
    const a = person('ana', TRIP_WORKSPACE.replace(heading(3, 'Notes', NOTES), ''))
    const b = person('bea', EMPTY_WORKSPACE + heading(3, 'Notes', NOTES) + heading(4, 'My own words', OWN))
    await shareWith(b, a, NOTES, OWN)
    updateBlock(a.ctx, FERRY, `Book the ferry, see [[id:${NOTES}][Notes]]`, null)
    giveField(a, OWN)
    await shareWith(a, b, TRIP, MAPS)
    const link = a.text(FERRY)
    const document = documentOf(a, TRIP)
    expect(await b.service.network({ do: 'remove', node: NOTES, person: ana.key })).toMatchObject({ ok: true })
    await until('Ana lost Notes', () => a.text(NOTES) === undefined && a.service.peek(NOTES) === null)
    await a.service.settle()
    expect(documentOf(a, TRIP)).toBe(document)
    // Her field holds the line that names the row she lost, and her edit of its row carries the text alone.
    const [value] = heldBy(a)
    expect(a.text(value ?? '')).toBe(`[[id:${OWN}]]`)
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Bea sees the edit', () => b.text(FERRY) === `Early: ${link ?? ''}`)
    await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
    expect(documentOf(b, TRIP)).not.toContain(OWN)
    expect(documentOf(b, TRIP)).not.toContain(value)
  })
})

/** What Bea holds once both nodes ended for her, each row by its text. */
function kept(b: Member): { list: string[]; link: boolean; library: number; privates: number } {
  const idOf = (text: string): string => b.db.prepare('SELECT id FROM blocks WHERE content LIKE ?').pluck().get(text) as string
  const [notes, ferry] = [idOf('Notes'), idOf('Book the ferry%')]
  return {
    list: under(b, idOf('Pack the maps')).map((id) => b.text(id) ?? ''),
    link: b.text(ferry) === `Book the ferry, see [[id:${notes}][Notes]]`,
    library: under(b, LIBRARY_BLOCK_ID).filter((id) => id === notes).length,
    privates: b.db.prepare('SELECT count(*) FROM private_places').pluck().get() as number,
  }
}

const JOINED = { list: ['The harbour map', 'Notes', 'Check the tide'], link: true, library: 0, privates: 0 }

describe('both nodes end for Bea, one inside the other (#2398)', () => {
  const takeOut = async (a: Member, b: Member, node: string): Promise<void> => {
    expect(await a.service.network({ do: 'remove', node, person: bea.key })).toMatchObject({ ok: true })
    await until('Bea lost it', () => b.text(node) === undefined && b.service.peek(node) === null)
  }

  it.each([
    ['the outer one first', [TRIP, NOTES]],
    ['the inner one first', [NOTES, TRIP]],
  ])('and her copies are joined as the nodes were: %s', async (_, order) => {
    const { a, b } = await pair()
    // A row of hers in the trip plan, which is why she keeps a copy of it.
    await tide(a, b)
    for (const node of order) await takeOut(a, b, node)
    await b.service.settle()
    expect(kept(b)).toEqual(JOINED)
  })

  it('and days apart: Aleph closes right after the inner one ends, and the outer one ends while it is closed', async () => {
    const { a, b } = await pair()
    await tide(a, b)
    await takeOut(a, b, NOTES)
    // The write that ended Notes left its place in the trip plan, whose next projection may never run.
    expect(b.db.prepare('SELECT parent_id, block_id FROM private_places').all()).toEqual([{ parent_id: PACK, block_id: NOTES }])
    await b.service.stop()
    vi.setSystemTime(Date.now() + 3 * 24 * 60 * 60 * 1000)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    b.service = member({ actor: b.actor, relay: relay.address, text: '', clock: Date.now, roots, workspace: b }).service
    await b.service.settle()
    await until('Bea lost the trip plan', () => b.text(TRIP) === undefined && b.service.peek(TRIP) === null)
    await b.service.settle()
    expect(kept(b)).toEqual(JOINED)
    await b.service.stop()
  })
})
