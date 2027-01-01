// A relay put back to an older copy of its database, seen from people's computers (docs/plans/relay-went-back.md,
// backlog #2417). Each case shares the trip plan between whole computers over a real relay, copies the relay's file,
// goes on, and starts the relay again on the copy at the same address. It ends with everyone holding the same rows,
// and with Dan, who joins then and so reads from the relay alone, holding them too. Every name and text is invented.

import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, cai, dan, danLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay } from '../../../../relay/src/test-support/relay.js'
import { controlsOf, keptCopyOf, live, membersOf, person, purposesOf, startedAgain, trio, type Scene } from './test-endings.js'
import { EMPTY_WORKSPACE, FERRY, MAPS, PACK, TRIP, copiedWorkspace, documentOf, member, removeRoots, testActor, until, type Member } from './test-support.js'

let scene: Scene

function fileOf(roots: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-went-back-'))
  roots.push(root)
  return join(root, 'relay.db')
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  const roots: string[] = []
  scene = { relay: await startTestRelay({ file: fileOf(roots) }), roots, members: [] }
})

afterEach(async () => {
  for (const one of scene.members) await one.close()
  await scene.relay.close()
  removeRoots(scene.roots)
  vi.useRealTimers()
})

/** A copy of the relay's file as it is now. The answer starts the relay again on it, at the same address, with everyone's line cut: who comes back, and when, is the test's to say. */
async function copied(): Promise<() => Promise<void>> {
  const file = fileOf(scene.roots)
  await scene.relay.store.copyTo(file)
  return async () => {
    for (const one of scene.members) one.offline()
    const { port } = scene.relay
    await scene.relay.close()
    scene.relay = await startTestRelay({ file, port })
  }
}

const notes = (one: Member): string[] => one.notes.filter((note) => !note.includes('closed'))
/** Whether `one` has heard the room to its end from the relay as it runs now, and has nothing left to mend or to send there. */
function mended(one: Member): boolean {
  const { state, room, caughtUp } = live(one)
  const { store } = scene.relay
  const held = store.room(room)
  return (
    held !== undefined &&
    caughtUp &&
    state.mending === undefined &&
    state.pending.length === 0 &&
    state.heard.control === held.controls &&
    state.heard.record === held.records &&
    state.marks?.control === store.controlMark(room, held.controls)
  )
}

/** `who` types `words` in front of `row`, and the text is in their document. */
async function types(who: Member, row: string, words: string): Promise<void> {
  const window = who.window(TRIP)
  window.type(row, 0, words)
  await until(`${words} is in the document`, () => documentOf(who, TRIP).includes(words.trim()))
}
/** Everything `who` wrote reached the relay. */
const sent = (who: Member): Promise<void> =>
  until('everything is sent', () => {
    const { document, state } = live(who)
    const counters = document.counters()
    return state.pending.length === 0 && Object.entries(state.own).every(([peer, acked]) => acked >= (counters.get(peer) ?? 0))
  })

/** Everyone of `all` holds one document, with each of `words` in it, nobody mends any more, and Dan joins and reads the same, which it answers. */
async function allHold(all: Member[], ...words: string[]): Promise<string> {
  const [first] = all
  if (first === undefined) throw new Error('nobody to compare')
  await until('everyone has mended and holds the same', () => all.every((one) => mended(one) && documentOf(one, TRIP) === documentOf(first, TRIP)))
  for (const word of words) expect(documentOf(first, TRIP)).toContain(word)
  const owner = scene.members.find((one) => one.service.peek(TRIP)?.keys.node != null) ?? first
  const invited = await owner.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  const d = member({
    actor: testActor(dan, danLaptop, 'Dan Melo'),
    relay: scene.relay.address,
    text: EMPTY_WORKSPACE,
    clock: () => Date.now(),
    roots: scene.roots,
  })
  scene.members.push(d)
  expect(await d.service.join(invited.link)).toEqual({ ok: true })
  await until('Dan’s index holds the node', () => d.text(MAPS) !== undefined)
  await until('Dan reads the same from the relay alone', () => documentOf(d, TRIP) === documentOf(first, TRIP))
  return documentOf(d, TRIP)
}

describe('a relay put back to an older copy', () => {
  it('is told of Ana’s lost rows, and Ana hears the ones Bea wrote under their numbers', async () => {
    const { a, b, c } = await trio(scene)
    await types(a, TRIP, 'Kept ')
    await sent(a)
    const goBack = await copied()
    b.offline()
    await types(a, FERRY, 'Lost one ')
    await sent(a)
    await types(a, PACK, 'Lost two ')
    await sent(a)
    await goBack()
    // Bea hadn't heard Ana's two records: hers take their numbers before Ana comes back.
    b.online()
    await until('Bea is on the line', () => live(b).caughtUp)
    await types(b, MAPS, 'New one ')
    await types(b, TRIP, 'New two ')
    await sent(b)
    a.online()
    c.online()
    expect(await allHold([a, b, c], 'Lost one', 'Lost two', 'New one', 'New two', 'Kept')).toContain('Lost one')
    expect([a, b, c].map(notes)).toEqual([[], [], []])
  }, 60_000)

  it('is told of them where a checkpoint written since covers the number Ana heard', async () => {
    const { a, b, c } = await trio(scene)
    const goBack = await copied()
    b.offline()
    c.offline()
    await types(a, FERRY, 'Lost ')
    await sent(a)
    await goBack()
    b.online()
    await until('Bea is on the line', () => live(b).caughtUp)
    for (const words of ['New one ', 'New two ', 'New three ']) {
      await types(b, MAPS, words)
      await sent(b)
    }
    live(b).state.since.records = 5000
    await types(b, MAPS, 'New four ')
    await until('the relay holds Bea’s checkpoint', () => (scene.relay.store.checkpoint(live(b).room)?.covers ?? 0) > live(a).state.heard.record)
    a.online()
    c.online()
    expect(await allHold([a, b, c], 'Lost', 'New one', 'New four')).toContain('Lost')
  }, 60_000)

  it('gets Cai’s lost row from Ana’s computer, with Cai’s off', async () => {
    const { a, b, c } = await trio(scene)
    const goBack = await copied()
    b.offline()
    await types(c, PACK, 'From Cai ')
    await until('Ana has Cai’s words', () => documentOf(a, TRIP).includes('From Cai'))
    await goBack()
    a.online()
    b.online()
    expect(await allHold([a, b], 'From Cai')).toContain('From Cai')
    c.online()
    await until('Cai holds the same', () => mended(c) && documentOf(c, TRIP) === documentOf(a, TRIP))
  }, 60_000)

  it('gets it to Bea, who is at the number that computer’s checkpoint covers', async () => {
    const { a, b, c } = await trio(scene)
    const goBack = await copied()
    b.offline()
    await types(c, PACK, 'From Cai ')
    await until('Ana has Cai’s words', () => documentOf(a, TRIP).includes('From Cai'))
    await goBack()
    a.online()
    await until('Ana has mended', () => mended(a))
    b.online()
    await until('Bea reads Cai’s words', () => documentOf(b, TRIP).includes('From Cai'))
    expect(await allHold([a, b], 'From Cai')).toContain('From Cai')
  }, 60_000)

  it('takes Cai out again on Bea’s word, with Ana’s computer off, and Cai is a member on Bea’s at no moment', async () => {
    const { a, b, c } = await trio(scene)
    const { room } = live(a)
    const goBack = await copied()
    c.offline()
    expect(await a.service.network({ do: 'remove', node: TRIP, person: cai.key })).toMatchObject({ ok: true })
    await until('Bea heard it, and writes under the new key', () => membersOf(b) === 2 && live(b).writing()?.epoch === 1)
    await sent(a)
    await goBack()
    const counts = new Set<number>()
    const watch = setInterval(() => counts.add(membersOf(b)), 1)
    b.online()
    await until('the relay holds the removal again', () => purposesOf(scene, room).includes('member-removal'))
    await until('Bea has mended', () => mended(b))
    clearInterval(watch)
    expect([...counts]).toEqual([2])
    c.online()
    await until('Cai keeps a copy of their own', () => keptCopyOf(c) !== null)
    a.online()
    await allHold([a, b])
  }, 60_000)

  it('lets Bea in by the grant her own computer holds, when hers is the first to come back', async () => {
    const a = person(scene, 'ana')
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    await sent(a)
    const goBack = await copied()
    const b = person(scene, 'bea')
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(invited.reason)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea holds the node', () => b.text(MAPS) !== undefined && membersOf(b) === 2)
    b.place(TRIP)
    await types(b, FERRY, 'By Bea ')
    await sent(b)
    await goBack()
    b.online()
    await until('the relay holds her grant again', () => controlsOf(scene, live(b).room).some((doc) => doc['subject'] === bea.key))
    await until('Bea has mended', () => mended(b))
    a.online()
    expect(await allHold([a, b], 'By Bea')).toContain('By Bea')
  }, 60_000)

  it('mends from two computers at once, each with rows the other lacks', async () => {
    const { a, b, c } = await trio(scene)
    const goBack = await copied()
    await types(a, FERRY, 'Only Ana ')
    await types(b, PACK, 'Only Bea ')
    await Promise.all([sent(a), sent(b)])
    a.offline()
    b.offline()
    await types(a, MAPS, 'Ana away ')
    await types(b, TRIP, 'Bea away ')
    await goBack()
    for (const one of [a, b, c]) one.online()
    expect(await allHold([a, b, c], 'Only Ana', 'Only Bea', 'Ana away', 'Bea away')).toContain('Only Ana')
  }, 60_000)

  it('opens a room again that was shared after the copy was made, on its owner’s word', async () => {
    const goBack = await copied()
    const { a, b, c } = await trio(scene)
    await types(b, FERRY, 'By Bea ')
    await until('Ana has Bea’s words', () => documentOf(a, TRIP).includes('By Bea'))
    await goBack()
    b.online()
    c.online()
    a.online()
    expect(await allHold([a, b, c], 'By Bea')).toContain('By Bea')
  }, 60_000)

  it('ends the sharing again of a node Ana stopped sharing since, at her next start', async () => {
    const { a, b, c } = await trio(scene)
    const { room } = live(a)
    const goBack = await copied()
    b.offline()
    expect(await a.service.network({ do: 'stop', node: TRIP })).toMatchObject({ ok: true })
    await until('the relay was told', async () => (await a.service.owed()) === 0)
    await until('Cai keeps a copy', () => keptCopyOf(c) !== null)
    await goBack()
    const again = await startedAgain(scene, a)
    await until('the relay holds the removals again', () => purposesOf(scene, room).filter((purpose) => purpose === 'member-removal').length === 2)
    b.online()
    await until('Bea keeps a copy of her own', () => keptCopyOf(b) !== null)
    expect(again.service.peek(TRIP)).toBeNull()
  }, 60_000)

  it('hears Bea’s leave again, and her computer takes the relay’s word for no new share', async () => {
    const { a, b, c } = await trio(scene)
    const { room } = live(a)
    const goBack = await copied()
    a.offline()
    c.offline()
    expect(await b.service.network({ do: 'leave', node: TRIP })).toMatchObject({ ok: true })
    await until('the relay was told', async () => (await b.service.owed()) === 0)
    await goBack()
    const b2 = await startedAgain(scene, b)
    await until('the relay holds the leave again', () => purposesOf(scene, room).includes('member-leave'))
    a.online()
    c.online()
    await until('two are left', () => membersOf(a) === 2 && membersOf(c) === 2)
    expect(b2.service.peek(TRIP)).toBeNull()
    expect(keptCopyOf(b2)).not.toBeNull()
  }, 60_000)

  it('waits with a row of someone who can only view until a computer that can edit comes', async () => {
    const { a, b, c } = await trio(scene)
    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'view' })).toMatchObject({ ok: true })
    await until(
      'Bea can only view',
      () =>
        live(b)
          .roster()
          ?.members.find((held) => held.person === bea.key)?.role === 'view',
    )
    await sent(a)
    const goBack = await copied()
    await types(a, FERRY, 'Lost ')
    await until('everyone has Ana’s words', () => [b, c].every((one) => documentOf(one, TRIP).includes('Lost')))
    await goBack()
    b.online()
    await until('Bea has mended as far as she may', () => mended(b))
    expect(documentOf(b, TRIP)).toContain('Lost')
    c.online()
    await until('Cai has mended', () => mended(c))
    a.online()
    expect(await allHold([a, b, c], 'Lost')).toContain('Lost')
  }, 60_000)

  it('goes on mending after a stop of Aleph in the middle', async () => {
    const { a, b, c } = await trio(scene)
    const goBack = await copied()
    b.offline()
    await types(a, FERRY, 'Lost ')
    await sent(a)
    await goBack()
    a.online()
    await until('Ana’s computer mends', () => live(a).state.mending !== undefined)
    const a2 = await startedAgain(scene, a)
    b.online()
    c.online()
    expect(await allHold([a2, b, c], 'Lost')).toContain('Lost')
  }, 60_000)

  it('hands the relay a request to join again that it lost', async () => {
    const { a, b, c } = await trio(scene)
    const goBack = await copied()
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(invited.reason)
    a.offline()
    const d = member({
      actor: testActor(dan, danLaptop, 'Dan Melo'),
      relay: scene.relay.address,
      text: EMPTY_WORKSPACE,
      clock: () => Date.now(),
      roots: scene.roots,
    })
    scene.members.push(d)
    expect(await d.service.join(invited.link)).toEqual({ ok: true })
    await until('the relay holds the request', () => scene.relay.store.knocks(live(a).room).length === 1)
    await goBack()
    expect(scene.relay.store.knocks(live(a).room)).toHaveLength(0)
    for (const one of [d, a, b, c]) one.online()
    await until('Dan holds the node', () => d.text(MAPS) !== undefined && documentOf(d, TRIP) === documentOf(a, TRIP))
  }, 60_000)

  it('leaves every computer as it is where the relay only started again', async () => {
    const { a, b, c } = await trio(scene)
    await types(a, FERRY, 'Kept ')
    await sent(a)
    await until('everyone is at rest', () => [a, b, c].every(mended))
    const goBack = await copied()
    const replays: string[] = []
    for (const one of [a, b, c]) {
      const node = live(one)
      const hear = node.hear.bind(node)
      node.hear = (event) => {
        if (event.type === 'went-back' || event.type === 'record') replays.push(event.type)
        hear(event)
      }
    }
    await goBack()
    for (const one of [a, b, c]) one.online()
    await until('everyone is back', () => [a, b, c].every((one) => one.service.peek(TRIP)?.caughtUp === true))
    await new Promise((done) => setTimeout(done, 300))
    expect(replays).toEqual([])
  }, 60_000)

  it('keeps one key where each of Ana’s computers started an epoch', async () => {
    const { a, b } = await trio(scene, { actor: testActor(ana, anaDesktop, 'Ana Lima', { devices: () => [anaLaptop.key] }) })
    const laptop = person(scene, 'ana', { actor: testActor(ana, anaLaptop, 'Ana Lima'), workspace: copiedWorkspace(a, scene.roots), writes: () => false })
    await laptop.service.settle()
    await until('the laptop holds the node and its key', () => laptop.service.peek(TRIP)?.keys.node != null && live(laptop).caughtUp)
    const goBack = await copied()
    laptop.offline()
    b.offline()
    expect(await a.service.network({ do: 'remove', node: TRIP, person: cai.key })).toMatchObject({ ok: true })
    await until('Ana writes under a new key', () => live(a).writing()?.epoch === 1)
    await types(a, FERRY, 'Under the lost key ')
    await sent(a)
    await goBack()
    vi.setSystemTime(AT + 60_000)
    laptop.online()
    await until('the laptop is on the line', () => live(laptop).caughtUp)
    expect(await laptop.service.network({ do: 'remove', node: TRIP, person: cai.key })).toMatchObject({ ok: true })
    await until('the laptop writes under a new key', () => live(laptop).writing()?.epoch === 1)
    await sent(laptop)
    a.online()
    b.online()
    expect(await allHold([a, b, laptop], 'Under the lost key')).toContain('Under the lost key')
    // The laptop's epoch 1 stands. The desktop's removal landed after it, which starts the epoch after, as any such removal does.
    expect(controlsOf(scene, live(a).room).filter((doc) => doc['epoch'] === 1 && doc['purpose'] === 'epoch')).toHaveLength(1)
    const keyOne = (one: Member): string => Buffer.from(live(one).keys.epochs.get(1) ?? []).toString('hex')
    expect([keyOne(a), keyOne(b)]).toEqual([keyOne(laptop), keyOne(laptop)])
  }, 90_000)
})
