// A shared node's home under Shared is its home, as the Library's is a filed
// node's (docs/plans/shared-node.md, D8; docs/plans/library-home-clones.md,
// D3): "Cloned in" lists the node's places in the outline and never the
// Shared anchor, on the joiner's side, where the node lands in no place until
// they place it, and on the owner's, where its first place became a link line.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_BLOCK_ID, present } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { getChildren } from '../services/child-rows.js'
import { referenceParts } from '../services/complete-rows.js'
import { createPlacement } from '../services/placement-edits.js'
import { getBlockReferences } from '../services/references.js'
import type { Ctx } from '../services/context.js'
import { EMPTY_WORKSPACE, MAPS, NOTES, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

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

function computer(who: 'ana' | 'bea', text: string): Member {
  const actor = who === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => AT, roots })
  members.push(made)
  return made
}

/** The parents "Cloned in" lists for the trip plan, seen through `through` (null for the node opened as a page), and its count. */
function clonedIn(ctx: Ctx, through: string | null): { parents: string[]; total: number } {
  const refs = getBlockReferences(ctx, TRIP, 50, 0, 50, 0, 50, 0, through)
  return { parents: refs.clonedIn.map((entry) => entry.parent.block.id), total: refs.clonedInTotal }
}

/** The number beside the trip plan where it stands under `parent`, and the parts its tooltip names. */
function countUnder(ctx: Ctx, parent: string): { others: number; places: number } {
  const row = getChildren(ctx, parent).find((r) => r.block.id === TRIP)
  return { others: present(row).referenceCount - 1, places: referenceParts(ctx, TRIP).places }
}

describe('a shared node’s home under Shared', () => {
  it('is no place "Cloned in" lists, for the member who joined and for the owner', async () => {
    const a = computer('ana', TRIP_WORKSPACE)
    const b = computer('bea', EMPTY_WORKSPACE)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)

    // Bea's node lands in no place, and lists none (docs/plans/network.md, rule 13). Placed on her Home, it lists that
    // one place; seen from there, none.
    expect(clonedIn(b.ctx, null)).toEqual({ parents: [], total: 0 })
    b.place(TRIP)
    expect(clonedIn(b.ctx, null)).toEqual({ parents: [HOME_BLOCK_ID], total: 1 })
    expect(clonedIn(b.ctx, HOME_BLOCK_ID)).toEqual({ parents: [], total: 0 })
    // Ana's lists Home, where she shared it from.
    expect(clonedIn(a.ctx, null)).toEqual({ parents: [HOME_BLOCK_ID], total: 1 })
    expect(clonedIn(a.ctx, HOME_BLOCK_ID)).toEqual({ parents: [], total: 0 })
    // So the count beside each row is of what the panel lists: nothing yet, then the one clone (backlog #2194).
    expect(countUnder(b.ctx, HOME_BLOCK_ID)).toEqual({ others: 0, places: 1 })
    expect(countUnder(a.ctx, HOME_BLOCK_ID)).toEqual({ others: 0, places: 1 })
    createPlacement(a.ctx, TRIP, NOTES, 'a5')
    expect(clonedIn(a.ctx, HOME_BLOCK_ID)).toEqual({ parents: [NOTES], total: 1 })
    expect(countUnder(a.ctx, HOME_BLOCK_ID)).toEqual({ others: 1, places: 2 })
  })
})
