// A computer whose key opens after its workspace (docs/plans/shared-node.md, step 6): a passphrase
// store holds the key locked at every start, so the shared nodes the computer keeps can't go live
// until the person types the passphrase. Once the key opens, the next settle makes them live and
// tells the windows, which ask for the nodes again; nothing waits for a window's own call.

import { afterEach, describe, expect, it } from 'vitest'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay | null = null
let members: Member[] = []

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay?.close()
  relay = null
  removeRoots(roots)
})

describe('a key that opens after the workspace', () => {
  it('brings the shared nodes live at the next settle, and tells the windows', async () => {
    relay = await startTestRelay()
    const actor = testActor(ana, anaDesktop, 'Ana Lima')
    const first = member({ actor, relay: relay.address, text: TRIP_WORKSPACE, clock: () => AT, roots })
    expect(await first.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await first.service.nodes())[0]?.opened === true)
    await first.service.stop()

    // The same computer started again, its key locked.
    let locked = true
    const again = member({ actor, relay: relay.address, text: '', clock: () => AT, roots, workspace: first, actorNow: () => (locked ? null : actor) })
    members = [again]
    await again.service.settle()
    expect(await again.service.nodes()).toEqual([])
    expect(again.events).toEqual([])

    // The passphrase opens it: the settle that follows makes the node live, and the windows hear of it.
    locked = false
    await again.service.settle()
    expect((await again.service.nodes()).map((node) => node.node)).toEqual([TRIP])
    expect(again.events).toContainEqual({ kind: 'changed' })

    // Locked again (a removed computer, a forgotten key): the node goes, and the windows hear that too.
    const heard = again.events.length
    locked = true
    await again.service.settle()
    expect(await again.service.nodes()).toEqual([])
    expect(again.events.slice(heard)).toContainEqual({ kind: 'changed' })
  }, 30_000)

  it('takes the identity as it is once the sheet is confirmed, so a node can be shared then', async () => {
    relay = await startTestRelay()
    const actor = testActor(ana, anaDesktop, 'Ana Lima')
    let confirmed = false
    // Each call gives a new actor, as the identity does: the sheet's state is read when it is made.
    const a = member({ actor, relay: relay.address, text: TRIP_WORKSPACE, clock: () => AT, roots, actorNow: () => ({ ...actor, sheetConfirmed: confirmed }) })
    members = [a]
    await a.service.settle()
    expect(await a.service.share(TRIP)).toEqual({ ok: false, reason: 'sheet-unconfirmed' })
    confirmed = true
    await a.service.settle()
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
  }, 30_000)
})
