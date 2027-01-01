// A seeded walk of three members of one shared node (docs/plans/shared-node.md,
// step 6): Ana shares, Bea and Cai join, and for 200 steps one of the three
// types, erases, formats, or goes offline and comes back. At the end every
// copy is the same: the three documents, the three windows, the three
// indexes and the three `shared/` files.
//
// A second walk puts the relay back to an older copy of its database in one move of 20 or so
// (docs/plans/relay-went-back.md): the computers bring it what it lost, and the end is the same.
//
// The walk's moves come from its seed, and so does everything the app draws
// (`withSeededSources`), so a seed makes the same moves at every run. The
// relay is step 4's over real sockets on this computer, so the order in which
// records arrive is the network's: a seed that fails names the moves, and the
// order that failed them may take more than one run to meet again.

import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { actAs, withSeededSources } from '../../../test-support/seeded-sources.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  documentOf,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
  type TestWindow,
} from './test-support.js'

const STEPS = 200
const ROWS = [TRIP, FERRY, PACK, MAPS]
const WORDS = ['ferry', 'dawn', 'map', 'tent', 'harbour', 'ticket', 'boots', 'north', 'two', 'a']
const MARKS = ['bold', 'italic', 'underline', 'strike'] as const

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

/** Mulberry32: the walk's own choices, apart from what the app draws. */
function chooser(seed: number): (below: number) => number {
  let state = seed | 0
  return (below) => {
    state = (state + 0x6d2b79f5) | 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) % below
  }
}

interface Walker {
  name: string
  member: Member
  window: TestWindow
  offline: boolean
}

/** One step of the walk: `who` types, erases, formats, or changes whether its computer is online. A line of what it did, for a failure's report. */
function step(who: Walker, pick: (below: number) => number): string {
  const row = ROWS[pick(ROWS.length)] ?? TRIP
  const length = who.window.text(row).length
  const move = pick(100)
  if (move < 55) {
    const at = pick(length + 1)
    const word = `${WORDS[pick(WORDS.length)] ?? 'a'} `
    who.window.type(row, at, word)
    return `${who.name} types “${word}” at ${at} of ${row.slice(-4)}`
  }
  if (move < 70) {
    const at = pick(length + 1)
    const count = 1 + pick(3)
    who.window.erase(row, at, count)
    return `${who.name} erases ${count} at ${at} of ${row.slice(-4)}`
  }
  if (move < 88) {
    const start = pick(length + 1)
    const end = start + 1 + pick(6)
    const mark = MARKS[pick(MARKS.length)] ?? 'bold'
    who.window.mark(row, start, end, mark)
    return `${who.name} marks ${start} to ${end} of ${row.slice(-4)} ${mark}`
  }
  if (who.offline) who.member.online()
  else who.member.offline()
  who.offline = !who.offline
  return `${who.name} goes ${who.offline ? 'offline' : 'online'}`
}

/** A turn of the event loop, and now and then a few milliseconds, so what was sent arrives between the steps in more than one order. */
async function breathe(pick: (below: number) => number): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve))
  if (pick(8) === 0) await new Promise((resolve) => setTimeout(resolve, 1 + pick(12)))
}

/** A file for a relay, in a folder of its own. */
function relayFile(): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-walk-relay-'))
  roots.push(root)
  return join(root, 'relay.db')
}

/** An operator's moves: the relay's database copied, or the relay started again on the copy made last. What they did, or null for none. */
function operator(pick: (below: number) => number): () => Promise<string | null> {
  let copy: string | null = null
  return async () => {
    const move = pick(40)
    if (move > 3 || relay === null) return null
    if (move > 1 || copy === null) {
      copy = relayFile()
      await relay.store.copyTo(copy)
      return 'the relay is copied'
    }
    const { port } = relay
    await relay.close()
    const file = relayFile()
    copyFileSync(copy, file)
    relay = await startTestRelay({ port, file })
    return 'the relay goes back to the copy'
  }
}

async function walk(seed: number, goesBack = false): Promise<void> {
  const started = await startTestRelay({ file: relayFile() })
  relay = started
  const make = (name: string, actor: ReturnType<typeof testActor>, text: string): Member => {
    actAs(name)
    const made = member({ actor, relay: started.address, text, clock: () => AT, roots })
    members.push(made)
    return made
  }
  const a = make('ana', testActor(ana, anaDesktop, 'Ana Lima'), TRIP_WORKSPACE)
  const b = make('bea', testActor(bea, beaLaptop, 'Bea Sousa'), EMPTY_WORKSPACE)
  const c = make('cai', testActor(cai, caiLaptop, 'Cai Rocha'), EMPTY_WORKSPACE)

  actAs('ana')
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  for (const [name, joiner] of [
    ['bea', b],
    ['cai', c],
  ] as const) {
    actAs('ana')
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    actAs(name)
    expect(await joiner.service.join(invited.link)).toEqual({ ok: true })
    await until(`${name}’s index holds the node`, () => joiner.text(MAPS) !== undefined)
    // It lands in Network alone (docs/plans/network.md, rule 13): placed, it is in the joiner's files, which the walk compares.
    joiner.place(TRIP)
  }
  await until('the three hold one document', () => documentOf(a, TRIP) === documentOf(b, TRIP) && documentOf(b, TRIP) === documentOf(c, TRIP))

  const walkers: Walker[] = [
    { name: 'ana', member: a, window: a.window(TRIP), offline: false },
    { name: 'bea', member: b, window: b.window(TRIP), offline: false },
    { name: 'cai', member: c, window: c.window(TRIP), offline: false },
  ]
  const pick = chooser(seed)
  const moves: string[] = []
  const operate = goesBack ? operator(pick) : () => Promise.resolve(null)
  for (let n = 0; n < STEPS; n++) {
    const who = walkers[pick(walkers.length)] ?? walkers[0]
    if (who === undefined) break
    actAs(who.name)
    moves.push(step(who, pick))
    const operated = await operate()
    if (operated !== null) moves.push(operated)
    await breathe(pick)
  }

  // Everyone comes back, and everything goes quiet.
  for (const who of walkers) {
    if (who.offline) who.member.online()
    who.offline = false
  }
  const texts = (one: Member): string => JSON.stringify(ROWS.map((id) => one.text(id)))
  const settled = (): boolean => {
    const [first, ...rest] = walkers
    if (first === undefined) return false
    return rest.every(
      (other) =>
        documentOf(other.member, TRIP) === documentOf(first.member, TRIP) &&
        other.window.plain() === first.window.plain() &&
        texts(other.member) === texts(first.member),
    )
  }
  const report = `seed ${seed}\n${moves.join('\n')}`
  await until('every copy is the same', settled, 30_000).catch(() => undefined)

  for (const who of walkers) await who.member.service.idle()
  const [first, ...rest] = walkers
  if (first === undefined) throw new Error('the walk has no members')
  for (const other of rest) {
    expect(documentOf(other.member, TRIP), report).toBe(documentOf(first.member, TRIP))
    expect(other.window.plain(), report).toBe(first.window.plain())
    expect(texts(other.member), report).toBe(texts(first.member))
    expect(other.member.sharedFile(TRIP), report).toBe(first.member.sharedFile(TRIP))
  }
  // The walk did something to compare: the rows changed, and three people are members.
  expect(texts(first.member)).not.toBe(JSON.stringify(['Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map']))
  expect((JSON.parse(documentOf(first.member, TRIP)) as { members: unknown[] }).members).toHaveLength(3)
  for (const who of walkers) expect(who.member.notes, report).toEqual([])
}

describe('three members of one shared node, walked from a seed', () => {
  it.each([1, 2, 3])(
    'seed %i: 200 steps of typing, erasing, formatting and going offline end with every copy the same',
    async (seed) => {
      await expect(withSeededSources(seed, () => walk(seed))).resolves.toBeUndefined()
    },
    120_000,
  )

  it.each([4, 5, 6, 7, 8, 9])(
    'seed %i: the same with the relay put back to an older copy now and then',
    async (seed) => {
      await expect(withSeededSources(seed, () => walk(seed, true))).resolves.toBeUndefined()
    },
    120_000,
  )
})
