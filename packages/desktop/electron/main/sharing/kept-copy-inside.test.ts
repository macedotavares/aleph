// A shared node that stands inside another shared node, and ends for one member (docs/plans/kept-copy.md): the copy
// that member keeps is theirs alone, so the list and the texts of the other node stay as they are for everyone. The
// relay runs in this process, over a real socket. Every name and text is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { createPlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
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

/** Ana's trip plan holds her Notes and a row that links to them; both nodes are shared with Bea. */
async function pair(): Promise<{ a: Member; b: Member }> {
  const a = person('ana', TRIP_WORKSPACE + heading(4, 'My own words', OWN))
  const b = person('bea', EMPTY_WORKSPACE)
  createPlacement(a.ctx, NOTES, PACK, positionAfterLast(a.db, PACK))
  updateBlock(a.ctx, FERRY, `Book the ferry, see [[id:${NOTES}][Notes]]`, null)
  for (const node of [NOTES, TRIP]) {
    expect(await a.service.share(node)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes()).find((n) => n.node === node)?.opened === true)
    const invited = await a.service.invite(node)
    if (!invited.ok) throw new Error(invited.reason)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea holds it', () => b.text(node === TRIP ? MAPS : OWN) !== undefined)
  }
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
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
    await b.service.stop()
    b.service = member({ actor: b.actor, relay: relay.address, text: '', clock: Date.now, roots, workspace: b }).service
    await b.service.settle()
    await until('the trip plan is open again', () => b.service.peek(TRIP)?.state.stage === 'open')
    await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
    expect(a.text(FERRY)).toBe(link)
    expect(b.text(FERRY)).toBe(link)
    expect(under(a, PACK)).toEqual([MAPS, NOTES, TIDE])
    expect(under(b, PACK)).toEqual([MAPS, TIDE])
    expect(documentOf(a, TRIP)).not.toContain(copy)
  })
})
