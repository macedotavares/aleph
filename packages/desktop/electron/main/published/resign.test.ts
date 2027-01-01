// Remove signs again, against a real instance, the scratch one
// (docs/plans/n4-publish.md, 4.9 and step 15): two computers of Ana's, a desk
// that holds her key and a laptop it approved, made with N1's test support.
// The laptop publishes her reading list from its own copy of the notes, with
// her name on a card it signs. The desk, on its copy, then removes the
// laptop. A `fetch` of the test's own keeps the desk's requests in order and
// reads the instance after each one, so a test can say what readers were
// served at every step. Every identity, handle and text is invented.

import { rmSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { fingerprintOf } from '@aleph/identity'
import { present, type BlockSummary, type ChangeSet, type PublicKeyHex, type ResignChoice, type WriteBlocksBody } from '@aleph/shared'
import { BOOKS, LIST, NOTES, READING_LIST, withWorkspace } from '../../../test-support/reading-list.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { approveNew, personOf, setUp, sharedWorld, viewIn, type TestComputer } from '../identity/test-support.js'
import type { Ctx } from '../services/context.js'
import { setPublished } from '../services/published-mark.js'
import { clientFor, type PublishClient } from './client.js'
import { PublishedService } from './service.js'

/** The node and its 39 rows. */
const ALL = [LIST, ...BOOKS, ...NOTES]
const WINDOW = 3
const NAME = 'Ana Lima'
/** A note the laptop rewrote, and its text in the desk's notes. */
const NOTE = present(NOTES[3])
const NOTE_TEXT = 'Note 4'
/** A node only the laptop holds, and the row under it. */
const TRIP = 'ad000009-0000-4000-a000-000000000001'
const TENT = 'ad000009-0000-4000-a000-000000000002'
const STAMP = '[2026-12-20 Sun 10:00]'
const KEEP_MINE: ResignChoice = { changed: 'publish-mine', elsewhere: 'leave' }

/** The reading list as the laptop holds it: as the desk's, or with the note rewritten, or with a trip the desk never had. */
const LAPTOP = {
  same: READING_LIST,
  rewritten: READING_LIST.replace(`***** ${NOTE_TEXT}\n`, `***** ${NOTE_TEXT}, rewritten on the laptop\n`),
  trip: READING_LIST.replace(
    '\n** Library\n',
    `\n*** Trip to the coast\n:PROPERTIES:\n:ID: ${TRIP}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n` +
      `**** Pack the blue tent\n:PROPERTIES:\n:ID: ${TENT}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n** Library\n`,
  ),
}

let instance: ScratchInstance
const roots: string[] = []
let handles = 0

beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'open' })
}, 60_000)

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

afterAll(async () => {
  await instance.stop()
})

interface World {
  /** The desk's publishing service, on its own copy of the notes. */
  desk: PublishedService
  deskComputer: TestComputer
  deskDevice: PublicKeyHex
  laptop: PublicKeyHex
  person: PublicKeyHex
  /** A client of the test's own, which no request of the desk's goes through. */
  reader: PublishClient
  /** The desk's requests, each as its method and path, in the order they were answered. */
  requests: string[]
  /** The bodies of the desk's writes. */
  writes: WriteBlocksBody[]
  /** Run after each of the desk's requests is answered, before the desk reads the answer. */
  after: { probe: (() => Promise<void>) | null }
  /** Cut to take the instance away from the desk. */
  network: { cut: boolean }
}

const urlOf = (input: string | URL | Request): string => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)

/** A service on `ctx` as the app makes one, for `computer`, with `fetch` its way to the instance. */
function serviceOn(computer: TestComputer, ctx: Ctx, fetchWith: typeof fetch): PublishedService {
  const listeners = new Set<(set: ChangeSet | null) => void>()
  return new PublishedService({
    dir: computer.dir,
    getCtx: () => ctx,
    identity: computer.service,
    fetch: fetchWith,
    env: { ALEPH_INSTANCE: instance.domain },
    clock: Date.now,
    onChangeSet: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    asWindow: (_id, write) => write(),
  })
}

/** The laptop, on `text`, sets Ana's name, claims a handle and publishes the reading list, and the trip when its notes hold one. */
async function laptopPublishes(laptop: TestComputer, text: string): Promise<void> {
  await withWorkspace(text, async (ctx) => {
    const service = serviceOn(laptop, ctx, fetch)
    try {
      expect(await laptop.service.setName(NAME)).toEqual({ ok: true })
      handles += 1
      expect(await service.claim(instance.domain, `ana-resigns-${handles}`)).toMatchObject({ ok: true })
      expect(await service.send(LIST, WINDOW)).toMatchObject({ ok: true })
      if (text.includes(TRIP)) expect(await service.send(TRIP, WINDOW)).toMatchObject({ ok: true })
    } finally {
      await service.stop()
    }
  })
}

/**
 * `test` in a world of its own: the desk sets up Ana's identity and approves
 * the laptop, the laptop publishes from `laptopText`, and the desk opens the
 * reading list as it holds it, with the node's mark in it as the files bring
 * it from the laptop.
 */
async function inWorld(laptopText: string, test: (w: World) => Promise<void>): Promise<void> {
  const world = sharedWorld(roots, Date.now)
  const deskComputer = world.computer('ana-desk')
  const laptopComputer = world.computer('ana-laptop')
  await setUp(deskComputer)
  const laptop = await approveNew(deskComputer, laptopComputer)
  await laptopPublishes(laptopComputer, laptopText)
  // The desk takes the laptop's card from the folder, as its tick does.
  await deskComputer.service.tick()
  const requests: string[] = []
  const writes: WriteBlocksBody[] = []
  const after: World['after'] = { probe: null }
  const network: World['network'] = { cut: false }
  const deskFetch: typeof fetch = async (input, init) => {
    const url = urlOf(input)
    const method = init?.method ?? 'GET'
    if (network.cut) throw new TypeError('fetch failed')
    // The client sends its body as JSON text.
    if (method === 'POST' && url.endsWith('/v1/blocks')) writes.push(JSON.parse(init?.body as string) as WriteBlocksBody)
    const answer = await fetch(input, init)
    requests.push(`${method} ${new URL(url).pathname}`)
    await after.probe?.()
    return answer
  }
  await withWorkspace(READING_LIST, async (ctx) => {
    setPublished(ctx, LIST, instance.domain)
    const desk = serviceOn(deskComputer, ctx, deskFetch)
    try {
      const ready = viewIn(await deskComputer.service.view(), 'ready')
      await test({
        desk,
        deskComputer,
        deskDevice: present(ready.devices.find((one) => one.thisDevice)).device,
        laptop,
        person: personOf(deskComputer),
        reader: clientFor(instance.domain, fetch),
        requests,
        writes,
        after,
        network,
      })
    } finally {
      await desk.stop()
    }
  })
}

/** Every block the instance lists for Ana, by id. */
async function listed(w: World): Promise<Map<string, BlockSummary>> {
  const page = await w.reader.listBlocks({ params: { author: w.person }, query: { limit: '1000' } })
  if (!page.ok) throw new Error(`the list answered ${page.code}`)
  return new Map(page.value.blocks.map((block) => [block.id, block]))
}

/** What the instance serves at `id`: the device that signed it, or its refusal's code. */
async function servedAt(w: World, id: string): Promise<string> {
  const read = await w.reader.readBlock({ params: { author: w.person, id } })
  return read.ok ? read.value.signer.device : read.code
}

/** Every block at `id` the desk's writes carried. */
const sentAt = (w: World, id: string) => w.writes.flatMap((body) => body.publish ?? []).filter((signed) => signed.block.id === id)

describe('Remove signs again', () => {
  it('**signs a block the removed device signed that equals the notes again, with this device, before the removal: it keeps its fingerprint and its time, and is never answered as withheld**', async () => {
    await inWorld(LAPTOP.same, async (w) => {
      const before = await listed(w)
      const release = await w.reader.readRelease({ params: { author: w.person, id: LIST } })
      expect(ALL.map((id) => before.get(id)?.device)).toEqual(ALL.map(() => w.laptop))
      // After every request of the desk's, what readers are served: the node's page, and whether any block is withheld.
      const served: string[] = []
      w.after.probe = async () => {
        served.push(await servedAt(w, LIST))
        for (const block of (await listed(w)).values()) if (block.withheld === true) served.push(`withheld ${block.id}`)
      }

      expect(await w.desk.resignPlan(w.laptop)).toMatchObject({
        ok: true,
        value: { device: w.laptop, signed: 40, matching: 40, changed: { count: 0, titles: [] }, elsewhere: 0, unreachable: [] },
      })
      expect(await w.desk.resign(w.laptop, KEEP_MINE, false)).toEqual({ ok: true, value: { resigned: 40, published: 0, unpublished: 0, left: 0 } })
      w.after.probe = null

      expect(served.length).toBeGreaterThan(0)
      expect(served.filter((answer) => answer !== w.laptop && answer !== w.deskDevice)).toEqual([])
      const signedAgain = w.requests.indexOf('POST /v1/blocks')
      const removal = w.requests.findIndex((request) => request.startsWith('PUT /v1/people/'))
      expect(signedAgain).toBeGreaterThanOrEqual(0)
      expect(removal).toBeGreaterThan(signedAgain)

      const now = await listed(w)
      for (const id of ALL) {
        expect(now.get(id), id).toMatchObject({ device: w.deskDevice, fingerprint: before.get(id)?.fingerprint, published_at: before.get(id)?.published_at })
        expect(now.get(id)?.withheld, id).toBeUndefined()
      }
      expect(await servedAt(w, LIST)).toBe(w.deskDevice)
      // The node's release record is signed again too, saying what it said.
      const again = await w.reader.readRelease({ params: { author: w.person, id: LIST } })
      if (!release.ok || !again.ok) throw new Error('no release record')
      expect(again.value.record).toEqual(release.value.record)
      expect([release.value.signer.device, again.value.signer.device]).toEqual([w.laptop, w.deskDevice])
    })
  }, 60_000)

  it('**lists a block the removed device changed as changed and never signs it again**: with “Publish my version”, the notes’ text is public afterwards', async () => {
    await inWorld(LAPTOP.rewritten, async (w) => {
      const theirs = (await listed(w)).get(NOTE)
      expect(await w.desk.resignPlan(w.laptop)).toMatchObject({
        ok: true,
        value: { signed: 40, matching: 39, changed: { count: 1, titles: [NOTE_TEXT] }, elsewhere: 0 },
      })
      expect(await w.desk.resign(w.laptop, KEEP_MINE, false)).toEqual({ ok: true, value: { resigned: 39, published: 1, unpublished: 0, left: 0 } })

      expect(sentAt(w, NOTE).map((signed) => fingerprintOf(signed.block))).not.toContain(theirs?.fingerprint)
      const read = await w.reader.readBlock({ params: { author: w.person, id: NOTE } })
      expect(read.ok && { content: read.value.block.content, device: read.value.signer.device }).toEqual({ content: NOTE_TEXT, device: w.deskDevice })
    })
  }, 60_000)

  it('**lists a block the removed device changed as changed and never signs it again**: with “Unpublish”, its address answers unpublished', async () => {
    await inWorld(LAPTOP.rewritten, async (w) => {
      expect(await w.desk.resignPlan(w.laptop)).toMatchObject({ ok: true, value: { matching: 39, changed: { count: 1, titles: [NOTE_TEXT] } } })
      expect(await w.desk.resign(w.laptop, { changed: 'unpublish', elsewhere: 'leave' }, false)).toEqual({
        ok: true,
        value: { resigned: 39, published: 0, unpublished: 1, left: 0 },
      })

      expect(sentAt(w, NOTE)).toEqual([])
      expect(await servedAt(w, NOTE)).toBe('unpublished')
      expect(await servedAt(w, LIST)).toBe(w.deskDevice)
    })
  }, 60_000)

  it('counts a block of a node this workspace doesn’t hold as elsewhere, and once left, it answers withheld after the removal', async () => {
    await inWorld(LAPTOP.trip, async (w) => {
      expect(await w.desk.resignPlan(w.laptop)).toMatchObject({ ok: true, value: { signed: 42, matching: 40, changed: { count: 0 }, elsewhere: 2 } })
      expect(await w.desk.resign(w.laptop, KEEP_MINE, false)).toEqual({ ok: true, value: { resigned: 40, published: 0, unpublished: 0, left: 2 } })

      expect(sentAt(w, TRIP)).toEqual([])
      expect([await servedAt(w, TRIP), await servedAt(w, TENT)]).toEqual(['withheld', 'withheld'])
      expect(await servedAt(w, LIST)).toBe(w.deskDevice)
    })
  }, 60_000)

  it('leaves what the operator took down, so the computer can still be removed, and the node is withheld once it is let back', async () => {
    await inWorld(READING_LIST, async (w) => {
      const account = await w.reader.readAuthor({ params: { author: w.person } })
      const page = `${instance.origin}/@${account.ok ? (account.value.name ?? '') : ''}/${LIST}`
      instance.order('takedown', page, '--reason', 'It lists where people live.')
      expect(await w.desk.resignPlan(w.laptop)).toMatchObject({ ok: true, value: { signed: 0, matching: 0 } })
      expect(await w.desk.resign(w.laptop, { changed: 'unpublish', elsewhere: 'leave' }, false)).toMatchObject({ ok: true, value: { resigned: 0 } })
      instance.order('let-back', page)
      expect((await fetch(page)).status).toBe(409)
    })
  })

  it('makes the card the removed device signed again, and the instance answers the new one', async () => {
    await inWorld(LAPTOP.same, async (w) => {
      const author = await w.reader.readAuthor({ params: { author: w.person } })
      const held = author.ok ? author.value.profile : undefined
      expect(held).toMatchObject({ profile: { name: NAME }, signer: { device: w.laptop } })
      expect(await w.desk.resignPlan(w.laptop)).toMatchObject({ ok: true, value: { card: true } })
      expect(await w.desk.resign(w.laptop, KEEP_MINE, false)).toMatchObject({ ok: true })

      const now = await w.reader.readAuthor({ params: { author: w.person } })
      const card = now.ok ? now.value.profile : undefined
      expect(card).toMatchObject({ profile: { name: NAME }, signer: { device: w.deskDevice } })
      expect((card?.profile.issued_at ?? '') > (held?.profile.issued_at ?? '')).toBe(true)
      expect(w.desk.state().name).toBe(NAME)
    })
  }, 60_000)

  it('leaves the instance holding the removal', async () => {
    await inWorld(LAPTOP.same, async (w) => {
      await w.desk.resign(w.laptop, KEEP_MINE, false)
      const devices = await w.reader.readDevices({ params: { person: w.person } })
      expect(devices.ok && devices.value.removals.map((removal) => removal.subject)).toEqual([w.laptop])
      expect((await w.deskComputer.service.knownRemovals()).map((removal) => removal.subject)).toEqual([w.laptop])
    })
  }, 60_000)

  it('names a stopped instance in unreachable, signs the removal at “Remove anyway”, and a reconcile carries it once the instance is back and marks the node changed', async () => {
    await inWorld(LAPTOP.same, async (w) => {
      await vi.waitFor(() => {
        expect(w.desk.list(0, 20).entries).toMatchObject([{ root: LIST, state: 'in-step' }])
      })
      w.network.cut = true
      expect(await w.desk.resignPlan(w.laptop)).toMatchObject({ ok: true, value: { signed: 0, unreachable: [instance.domain] } })
      expect(await w.desk.resign(w.laptop, KEEP_MINE, false)).toEqual({ ok: false, reason: 'unreachable', domain: instance.domain })
      expect(await w.deskComputer.service.knownRemovals()).toEqual([])

      expect(await w.desk.resign(w.laptop, KEEP_MINE, true)).toEqual({ ok: true, value: { resigned: 0, published: 0, unpublished: 0, left: 0 } })
      expect((await w.deskComputer.service.knownRemovals()).map((removal) => removal.subject)).toEqual([w.laptop])
      const meanwhile = await w.reader.readDevices({ params: { person: w.person } })
      expect(meanwhile.ok && meanwhile.value.removals).toEqual([])

      w.network.cut = false
      // Opening the dialog on the node reconciles first.
      expect(await w.desk.plan(LIST)).toMatchObject({ ok: true, value: { reachable: true } })
      const carried = await w.reader.readDevices({ params: { person: w.person } })
      expect(carried.ok && carried.value.removals.map((removal) => removal.subject)).toEqual([w.laptop])
      await vi.waitFor(() => {
        expect(w.desk.state().changed).toEqual([LIST])
      })
      expect(await servedAt(w, LIST)).toBe('withheld')

      // Publish changes signs them again.
      expect(await w.desk.send(LIST, WINDOW)).toMatchObject({ ok: true, value: { sent: 40, removed: 0 } })
      expect(await servedAt(w, LIST)).toBe(w.deskDevice)
    })
  }, 60_000)
})
