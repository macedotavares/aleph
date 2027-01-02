// The publishing service against a real instance, the scratch one
// (docs/plans/n4-publish.md, step 10): the calls of the channels on Ana's
// reading list, from the set-up's look to Unpublish. Every identity, handle
// and text is invented.

import { rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ROOT_BLOCK_ID, generateKeyBetween, monthBlockId, present, yearBlockId, type ChangeSet } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { BEA, BOOKS, DAY, HOME, LIST, NOTES, READING_LIST, withWorkspace } from '../../../test-support/reading-list.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { setUp, sharedWorld, type TestComputer } from '../identity/test-support.js'
import type { Ctx } from '../services/context.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { setPublished } from '../services/published-mark.js'
import { trashBlock } from '../services/trash.js'
import { claim } from './account.js'
import { clientFor } from './client.js'
import { PublishedService, type PublishedOptions } from './service.js'

const WINDOW = 7
const EMPTY_SET: ChangeSet = {
  seq: 1,
  from: [],
  blocks: [],
  lists: [],
  places: [],
  tags: [],
  tagNames: [],
  fields: [],
  refs: [],
  queries: [],
  results: [],
  related: [],
  globals: [],
}

let instance: ScratchInstance
/** An instance that takes 15 items a write, so the node's 40 blocks are three writes. */
let small: ScratchInstance
const roots: string[] = []
let handles = 0

beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'open' })
  small = await startScratchInstance({ registration: 'open', maxItemsPerWrite: 15 })
}, 60_000)

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

afterAll(async () => {
  await instance.stop()
  await small.stop()
})

interface World {
  service: PublishedService
  computer: TestComputer
  ctx: Ctx
  db: Database
  /** The windows each write of the notes ran as. */
  wroteAs: number[]
  /** What `getCtx` answers, which a test changes to open another workspace. */
  open: { ctx: Ctx | null }
  hear: (set: ChangeSet | null) => void
  /** Cut to take the network away. */
  network: { cut: boolean; hold: ((url: string, method: string) => Promise<void>) | null }
  /** The body of every write of blocks the instance was sent. */
  writes: string[]
  handle: string
}

/** `test` with a service on a computer of Ana's, her reading list open, and the instance `at` as its own. */
async function inWorld(test: (w: World) => Promise<void>, at: ScratchInstance = instance, confirm = true): Promise<void> {
  const computer = sharedWorld(roots, Date.now).computer('ana-desk')
  await setUp(computer, confirm)
  const listeners = new Set<(set: ChangeSet | null) => void>()
  const network: World['network'] = { cut: false, hold: null }
  const wroteAs: number[] = []
  const writes: string[] = []
  handles += 1
  await withWorkspace(READING_LIST, async (ctx, db) => {
    const open: World['open'] = { ctx }
    const options: PublishedOptions = {
      dir: computer.dir,
      getCtx: () => open.ctx,
      identity: computer.service,
      fetch: async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        await network.hold?.(url, init?.method ?? 'GET')
        if (network.cut) throw new TypeError('fetch failed')
        if (init?.method === 'POST' && url.endsWith('/v1/blocks') && typeof init.body === 'string') writes.push(init.body)
        return fetch(input, init)
      },
      env: { ALEPH_INSTANCE: at.domain },
      clock: Date.now,
      onChangeSet: (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
      asWindow: (id, write) => {
        wroteAs.push(id)
        return write()
      },
    }
    const service = new PublishedService(options)
    const hear = (set: ChangeSet | null): void => {
      for (const listener of listeners) listener(set)
    }
    try {
      await test({ service, computer, ctx, db, wroteAs, open, hear, network, writes, handle: `ana-serves-${handles}` })
    } finally {
      await service.stop()
    }
  })
}

const markOf = (db: Database): string | null => db.prepare('SELECT published FROM blocks WHERE id = ?').pluck().get(LIST) as string | null

/** The service's account on `at`, claimed. */
async function claimed(w: World, at: ScratchInstance = instance): Promise<void> {
  expect(await w.service.claim(at.domain, w.handle)).toMatchObject({ ok: true, value: { handle: w.handle, registration: 'open' } })
}

describe('the publishing service', () => {
  it('looks, claims, plans, publishes, lists, keeps the mark and unpublishes', async () => {
    await inWorld(async (w) => {
      const told = vi.fn()
      w.service.onChanged(told)
      expect(w.service.state()).toMatchObject({ on: true, defaultInstance: instance.domain, accounts: [], name: null, changed: [], left: 0 })
      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: false, reason: 'no-account' })
      expect(await w.service.look('ftp://x')).toEqual({ ok: false, reason: 'bad-address' })
      expect(await w.service.look(`${instance.origin}/@ana`)).toMatchObject({ ok: true, value: { domain: instance.domain, held: null } })
      await claimed(w)
      expect(w.service.state().accounts).toMatchObject([{ domain: instance.domain, handle: w.handle }])
      expect(await w.computer.service.setName('Ana Lima')).toEqual({ ok: true })
      expect(w.service.state().name).toBe('Ana Lima')

      const address = `${instance.origin}/@${w.handle}/${LIST}`
      const plan = await w.service.plan(LIST)
      expect(plan).toMatchObject({ ok: true, value: { state: 'new', nodes: 40, fresh: 40, changed: 0, gone: 0, address, reachable: true, within: null } })
      expect(plan.ok && plan.value.mentions.count).toBeGreaterThan(0)
      expect(await w.service.unpublishPlan(LIST)).toMatchObject({ ok: false, reason: 'not-published' })

      expect(await w.service.send(LIST, WINDOW)).toEqual({ ok: true, value: { address, sent: 40, removed: 0 } })
      expect(markOf(w.db)).toBe(instance.domain)
      expect(w.wroteAs).toEqual([WINDOW])
      expect(told).toHaveBeenCalled()
      expect(w.service.state().progress).toBeNull()
      expect(await w.service.plan(LIST)).toMatchObject({ ok: true, value: { state: 'in-step', fresh: 0, changed: 0 } })
      expect(w.service.list(0, 20)).toMatchObject({ total: 1, entries: [{ root: LIST, address, state: 'in-step', domain: instance.domain }] })
      expect(w.service.list(1, 20)).toEqual({ total: 1, entries: [] })
      expect(await w.service.unpublishPlan(LIST)).toMatchObject({ ok: true, value: { nodes: 40, kept: 0, keptBy: null } })

      expect(await w.service.keep(LIST, WINDOW)).toEqual({ ok: false, reason: 'not-published' })
      setPublished(w.ctx, LIST, null)
      expect(await w.service.keep(LIST, WINDOW)).toEqual({ ok: true, value: null })
      expect(markOf(w.db)).toBe(instance.domain)

      expect(await w.service.unpublish(LIST, WINDOW)).toEqual({ ok: true, value: { removed: 40 } })
      expect(markOf(w.db)).toBeNull()
      expect(w.service.list(0, 20)).toEqual({ total: 0, entries: [] })
    })
  })

  it('shows the handle the person holds on an instance another of their computers named, as it is told', async () => {
    await inWorld(async (w) => {
      // Claimed beside the service, as on the person's other computer.
      expect(await claim(clientFor(instance.domain, fetch), w.computer.service, w.handle, Date.now())).toMatchObject({ ok: true })
      const told = vi.fn()
      w.service.onChanged(told)
      expect(w.service.state().accounts).toEqual([])
      await w.service.learnt(instance.domain)
      expect(w.service.state().accounts).toMatchObject([{ domain: instance.domain, handle: w.handle }])
      expect(told).toHaveBeenCalledTimes(1)
    })
  })

  it('says when a mention is all that changed: its node went public, or stopped being, and an edit beside it counts as an edit (#2223)', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      const planned = async () => {
        const plan = await w.service.plan(LIST)
        if (!plan.ok) throw new Error(plan.reason)
        return plan.value
      }
      const none = { count: 0, labels: [] }
      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: true })
      expect((await planned()).byMention).toEqual({ rows: 0, opened: none, closed: none })

      // The first note mentions Bea, who was private at the release.
      expect(await w.service.send(BEA, WINDOW)).toMatchObject({ ok: true })
      expect(await planned()).toMatchObject({ state: 'changed', changed: 1, byMention: { rows: 1, opened: { count: 1, labels: ['Bea'] }, closed: none } })
      updateBlock(w.ctx, present(BOOKS[3]), 'The Lantern Clerk, again', null)
      expect(await planned()).toMatchObject({ changed: 2, byMention: { rows: 1 } })

      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: true })
      expect(await w.service.unpublish(BEA, WINDOW)).toMatchObject({ ok: true })
      expect(await planned()).toMatchObject({ state: 'changed', changed: 1, byMention: { rows: 1, opened: none, closed: { count: 1, labels: ['Bea'] } } })

      // Edited as well, the row is the person's own change.
      updateBlock(w.ctx, present(NOTES[0]), `Borrowed from [[id:${BEA}][Bea]]`, null)
      expect(await planned()).toMatchObject({ changed: 1, byMention: { rows: 0, opened: none, closed: none } })
    })
  })

  it('names a day, a month and a year of the Calendar as the window does, and a node titled like a day by its text', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      const last = w.db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck().get(HOME) as string
      const lookalike = createBlock(w.ctx, '2026-12-24 Thursday', null, HOME, generateKeyBetween(last, null)).block.id
      const names: Array<[string, string]> = [
        [DAY, 'Thursday, 24 December 2026'],
        [monthBlockId(2026, 12), 'December 2026'],
        [yearBlockId(2026), '2026'],
        [lookalike, '2026-12-24 Thursday'],
      ]
      for (const [root, title] of names) {
        expect(await w.service.plan(root)).toMatchObject({ ok: true, value: { title } })
        expect(await w.service.send(root, WINDOW)).toMatchObject({ ok: true })
        expect(w.service.list(0, 20).entries.find((entry) => entry.root === root)?.title).toBe(title)
        expect(await w.service.unpublishPlan(root)).toMatchObject({ ok: true, value: { title } })
        expect(await w.service.unpublish(root, WINDOW)).toMatchObject({ ok: true })
      }
    })
  })

  it('gives what a release of a node holds, for its link, and sends and keeps nothing', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      const sent = w.writes.length
      const read = await w.service.release(LIST)
      if (!read.ok) throw new Error(`no release: ${read.reason}`)
      const ids = read.value.map(({ id }) => id)
      expect(ids[0]).toBe(LIST)
      expect(new Set(read.value.flatMap(({ children }) => children ?? []))).toEqual(new Set(ids.slice(1)))
      expect(w.writes).toHaveLength(sent)
      expect(w.service.publicOn(LIST)).toBeNull()
      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: true, value: { sent: ids.length } })
      expect(await w.service.release(ROOT_BLOCK_ID)).toEqual({ ok: false, reason: 'not-publishable' })
    })
  })

  it('puts nothing public before the recovery sheet is checked', async () => {
    await inWorld(
      async (w) => {
        expect(await w.service.claim(instance.domain, w.handle)).toMatchObject({ ok: false, reason: 'sheet-unconfirmed' })
        expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: false, reason: 'sheet-unconfirmed' })
        expect(markOf(w.db)).toBeNull()
      },
      instance,
      false,
    )
  })

  it('sends a changed name’s card at once, alone in its write, and with the instance offline leaves it to the next reconcile', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      // A call that waits its turn ends after the card's own.
      const settled = () => w.service.unpublishPlan(LIST)
      const nameThere = async () => {
        const author = (await (await fetch(`${instance.origin}/v1/handles/${w.handle}`)).json()) as { profile?: { profile: { name?: string } } }
        return author.profile?.profile.name
      }
      const sent = () => w.writes.splice(0).map((body) => Object.keys(JSON.parse(body) as object))

      expect(await w.computer.service.setName('Ana Lima')).toEqual({ ok: true })
      await settled()
      expect(sent()).toEqual([['profile']])
      expect(await nameThere()).toBe('Ana Lima')

      w.network.cut = true
      expect(await w.computer.service.setName('Ana L.')).toEqual({ ok: true })
      await settled()
      expect(sent()).toEqual([])
      w.network.cut = false
      await w.service.plan(LIST)
      expect(sent()).toEqual([['profile']])
      expect(await nameThere()).toBe('Ana L.')
    })
  })

  it('with no network, plans from the cache and changes nothing', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      await w.service.send(LIST, WINDOW)
      w.network.cut = true
      expect(await w.service.plan(LIST)).toMatchObject({ ok: true, value: { state: 'unknown', reachable: false } })
      expect(await w.service.unpublish(LIST, WINDOW)).toMatchObject({ ok: false, reason: 'unreachable', domain: instance.domain })
      expect(markOf(w.db)).toBe(instance.domain)
    })
  })

  it('a reconcile that comes while a publish of three writes runs waits for it, so no row it sent is taken back', async () => {
    await inWorld(async (w) => {
      await claimed(w, small)
      let writes = 0
      let release: () => void = () => undefined
      const held = new Promise<void>((resolve) => (release = resolve))
      w.network.hold = async (url, method) => {
        if (method === 'POST' && url.endsWith('/v1/blocks') && ++writes === 2) await held
      }
      const sending = w.service.send(LIST, WINDOW)
      await vi.waitFor(() => {
        expect(writes).toBe(2)
      })
      // The dialog of another window opens: its reconcile settles the journal, which the publish holds.
      const planning = w.service.plan(LIST)
      await new Promise((resolve) => setTimeout(resolve, 300))
      release()
      expect(await sending).toMatchObject({ ok: true, value: { sent: 40 } })
      expect(await planning).toMatchObject({ ok: true })
      // A second look reads the instance's list again: every block of the node is there.
      expect(await w.service.plan(LIST)).toMatchObject({ ok: true, value: { state: 'in-step', fresh: 0 } })
    }, small)
  })

  it('stops a publish between two writes at a cancel', async () => {
    await inWorld(async (w) => {
      await claimed(w, small)
      w.network.hold = async (url, method) => {
        if (method === 'POST' && url.endsWith('/v1/blocks')) w.service.cancel()
      }
      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: false, reason: 'cancelled' })
      expect(markOf(w.db)).toBeNull()
    }, small)
  })

  it('keeps each workspace’s published nodes to itself', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      await w.service.send(LIST, WINDOW)
      await withWorkspace(READING_LIST, async (other) => {
        expect(dirname(other.db.name)).not.toBe(dirname(w.ctx.db.name))
        w.open.ctx = other
        w.hear(null)
        expect(w.service.list(0, 20)).toEqual({ total: 0, entries: [] })
        w.open.ctx = null
        w.hear(null)
        expect(await w.service.plan(LIST)).toEqual({ ok: false, reason: 'no-workspace' })
      })
      w.open.ctx = w.ctx
      w.hear(null)
      expect(w.service.list(0, 20)).toMatchObject({ total: 1 })
    })
  })
})

describe('a node the operator took down', () => {
  const WHY = ['--reason', 'It lists where people live.']
  const pageOf = (w: World, id: string) => `${instance.origin}/@${w.handle}/${id}`

  it('is told to its author with the reason, goes nowhere by a release, and is public again once let back', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: true })
      expect(w.service.publicOn(LIST)).toBe(instance.domain)
      const sent = w.writes.length

      instance.order('takedown', pageOf(w, LIST), ...WHY, '--note', 'Told of it by mail.')
      const takenDown = { domain: instance.domain, at: expect.any(Number) as number, reason: 'It lists where people live.' }
      expect(await w.service.plan(LIST)).toMatchObject({ ok: true, value: { state: 'taken-down', takenDown } })
      await vi.waitFor(() => {
        expect(w.service.state()).toMatchObject({ takenDown: [LIST], changed: [] })
      })
      expect(w.service.list(0, 20).entries).toMatchObject([{ root: LIST, state: 'taken-down', takenDown: true }])
      // The people in the node are told that not everyone can view it, by what this answers.
      expect(w.service.publicOn(LIST)).toBeNull()
      updateBlock(w.ctx, LIST, 'Books to read', null, { at: Date.now() + 60_000 })
      expect(await w.service.send(LIST, WINDOW)).toEqual({ ok: false, reason: 'taken-down', domain: instance.domain })
      expect(w.writes).toHaveLength(sent)

      instance.order('let-back', pageOf(w, LIST))
      expect(await w.service.plan(LIST)).toMatchObject({ ok: true, value: { state: 'changed', takenDown: null } })
      await vi.waitFor(() => {
        expect(w.service.state()).toMatchObject({ takenDown: [], changed: [LIST] })
      })
      expect(w.service.publicOn(LIST)).toBe(instance.domain)
      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: true })
    })
  })

  it('can be taken back by its author, and can’t be made public again until it is let back', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      await w.service.send(LIST, WINDOW)
      instance.order('takedown', pageOf(w, LIST), ...WHY)
      await w.service.plan(LIST)
      expect(await w.service.unpublishPlan(LIST)).toMatchObject({ ok: true, value: { takenDownBy: instance.domain } })
      expect(await w.service.unpublish(LIST, WINDOW)).toMatchObject({ ok: true, value: { removed: 40 } })
      expect(markOf(w.db)).toBeNull()
      expect(await w.service.plan(LIST)).toMatchObject({ ok: true, value: { state: 'taken-down' } })
      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: false, reason: 'taken-down' })

      instance.order('let-back', pageOf(w, LIST))
      expect((await fetch(pageOf(w, LIST))).status).toBe(410)
      expect(await w.service.send(LIST, WINDOW)).toMatchObject({ ok: true })
    })
  })

  it('under another public node, stays out of that node’s page, and a release that changes it names it', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      await w.service.send(LIST, WINDOW)
      const [book = ''] = BOOKS
      instance.order('takedown', pageOf(w, book), ...WHY)
      expect(await w.service.plan(LIST)).toMatchObject({ ok: true, value: { state: 'in-step', takenDown: null } })
      updateBlock(w.ctx, book, 'Winter Orchard', null, { at: Date.now() + 60_000 })
      expect(await w.service.send(LIST, WINDOW)).toEqual({ ok: false, reason: 'taken-down', domain: instance.domain, title: 'Winter Orchard' })
    })
  })

  it('moved to the Trash, isn’t told to the window as still public', async () => {
    await inWorld(async (w) => {
      await claimed(w)
      await w.service.send(LIST, WINDOW)
      instance.order('takedown', pageOf(w, LIST), ...WHY)
      await w.service.plan(LIST)
      await vi.waitFor(() => {
        expect(w.service.state().takenDown).toEqual([LIST])
      })
      const left = vi.fn()
      w.service.onLeft(left)
      trashBlock(w.ctx, LIST)
      w.hear({ ...EMPTY_SET, blocks: [LIST], from: [WINDOW] })
      expect(left).not.toHaveBeenCalled()
      expect(w.service.list(0, 20).entries).toMatchObject([{ state: 'in-trash', takenDown: true }])
    })
  })
})
