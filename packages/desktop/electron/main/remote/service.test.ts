// The reading service's timing, limits and consent (the N5 plan's §4.4, D15,
// D18 and D38), each held by a count: the proxy counts what reaches the
// instance, and the test's `send` counts the requests in flight for each domain.
// The service runs on a clock of the test's own. Every name, handle and text is
// invented.

import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  AT_ONCE_ALL,
  AT_ONCE_INSTANCE,
  CHECK_AGAIN_MS,
  FRESH_MS,
  QUIET_AFTER_FAILURE_MS,
  TREE_READ_MOST,
  UNDER_PAGE,
  type RemoteReference,
} from '@aleph/shared'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startProxiedInstance, type ProxyInstance } from '../../../test-support/proxy-instance.js'
import { BOOKS, LIST, NOTES } from '../../../test-support/reading-list.js'
import { publishAs, publishHostile, readingListRows, type HostileNodes, type RemoteAuthorFixture } from '../../../test-support/remote-author.js'
import { aimedFetch } from '../../../test-support/remote-reading.js'
import type { ScratchInstance } from '../../../test-support/scratch-instance.js'
import { remoteClientOf } from './client.js'
import { makeRemote, type RemoteService, type YesList } from './service.js'

let first: ScratchInstance
let front: ProxyInstance
let ana: RemoteAuthorFixture
let marlow: RemoteAuthorFixture & { nodes: HostileNodes }

beforeAll(async () => {
  ;({ instance: first, proxy: front } = await startProxiedInstance({ registration: 'open' }))
  ana = await publishAs(first, { handle: 'ana', name: 'Ana Lima', rows: [readingListRows()] })
  marlow = await publishHostile(first)
}, 60_000)

afterAll(async () => {
  await front.stop()
  await first.stop()
})

/** The requests in flight for each domain and in all, and the most of each seen. */
interface Flight {
  sent: Map<string, number>
  now: Map<string, number>
  most: Map<string, number>
  all: number
  mostAll: number
}

let dir: string
let clock: number
let flight: Flight
let changed: RemoteReference[]
let services: RemoteService[]

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aleph-remote-service-'))
  clock = Date.parse('2026-12-24T10:00:00Z')
  flight = { sent: new Map(), now: new Map(), most: new Map(), all: 0, mostAll: 0 }
  changed = []
  services = []
  front.counts.clear()
})

afterEach(async () => {
  await Promise.all(services.map((service) => service.close()))
  rmSync(dir, { recursive: true, force: true })
})

const add = (map: Map<string, number>, key: string, by: number): number => {
  const next = (map.get(key) ?? 0) + by
  map.set(key, next)
  return next
}

/** A `send` that counts each request by the domain asked and holds it a moment, so reads overlap, before it goes to `aimed`. */
function countingSend(aimed: Readonly<Record<string, string>>): typeof fetch {
  const send = aimedFetch(aimed)
  return async (input, init) => {
    const domain = new URL(input instanceof Request ? input.url : input.toString()).host
    add(flight.sent, domain, 1)
    flight.most.set(domain, Math.max(flight.most.get(domain) ?? 0, add(flight.now, domain, 1)))
    flight.mostAll = Math.max(flight.mostAll, ++flight.all)
    try {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return await send(input, init)
    } finally {
      add(flight.now, domain, -1)
      flight.all -= 1
    }
  }
}

/** A yes list in memory, saying yes to `domains`. */
function yesTo(...domains: string[]): YesList & { list: Record<string, boolean> } {
  const list: Record<string, boolean> = Object.fromEntries(domains.map((domain) => [domain, true]))
  return {
    list,
    all: () => ({ ...list }),
    allowed: (domain) => list[domain] === true,
    allow: (domain, yes) => {
      list[domain] = yes
    },
  }
}

function service(yes: YesList, aimed: Readonly<Record<string, string>> = {}): RemoteService {
  const made = makeRemote({
    dir,
    clientOf: remoteClientOf(countingSend(aimed)),
    now: () => clock,
    own: () => null,
    yes,
    rowsChanged: () => {},
    changed: (reference) => changed.push(reference),
  })
  services.push(made)
  return made
}

const reference = (id: string, domain = front.domain, author = ana.author): RemoteReference => ({ domain, author, id })
const blockReads = (id: string, author = ana.author): number => front.counts.get(`/v1/blocks/${author}/${id}`) ?? 0

describe('a row’s look', () => {
  it('reads a node once in five minutes, answering the copy at once, and tells the windows when the copy changed', async () => {
    const remote = service(yesTo(front.domain))
    const list = reference(LIST)

    expect(remote.head(list)).toMatchObject({ state: 'reading', row: null })
    await remote.idle()
    expect(blockReads(LIST)).toBe(1)
    expect(changed).toEqual([list])

    clock += FRESH_MS - 1
    expect(remote.head(list)).toMatchObject({ state: 'shown', name: 'Reading list' })
    await remote.idle()
    expect(blockReads(LIST)).toBe(1)

    clock += 1
    remote.head(list)
    await remote.idle()
    expect(blockReads(LIST)).toBe(2)
    // The same copy read again changes nothing the row shows.
    expect(changed).toEqual([list])
  })

  it('never has more than four reads in flight for one instance, and reads every row in turn', async () => {
    const remote = service(yesTo(front.domain))
    const books = BOOKS.slice(0, 10)

    for (const id of books) remote.head(reference(id))
    await remote.idle()

    expect(flight.most.get(front.domain)).toBe(AT_ONCE_INSTANCE)
    for (const id of books) expect(blockReads(id), id).toBe(1)
  })

  it('never has more than eight reads in flight in all, over three instances', async () => {
    const domains = ['one.example', 'two.example', 'three.example']
    const remote = service(yesTo(...domains), Object.fromEntries(domains.map((domain) => [domain, front.origin])))
    const ids = [...BOOKS, ...NOTES]

    domains.forEach((domain, n) => {
      for (const id of ids.slice(n * 10, n * 10 + 10)) remote.head(reference(id, domain))
    })
    await remote.idle()

    expect(flight.mostAll).toBe(AT_ONCE_ALL)
    for (const domain of domains) expect(flight.most.get(domain), domain).toBeLessThanOrEqual(AT_ONCE_INSTANCE)
    for (const id of ids.slice(0, 30)) expect(blockReads(id), id).toBe(1)
  })

  it('asks an instance that didn’t answer nothing for sixty seconds, whatever the rows that point at it, and once after', async () => {
    const dead = 'dead.example'
    const remote = service(yesTo(dead), { [dead]: 'http://localhost:1' })

    remote.head(reference(LIST, dead))
    await remote.idle()
    expect(flight.sent.get(dead)).toBe(1)

    clock += QUIET_AFTER_FAILURE_MS - 1
    for (const id of [...BOOKS, ...NOTES].slice(0, 20)) expect(remote.head(reference(id, dead)), id).toMatchObject({ state: 'unreachable', row: null })
    await remote.check(reference(LIST, dead))
    await remote.idle()
    expect(flight.sent.get(dead)).toBe(1)

    clock += 1
    remote.head(reference(LIST, dead))
    await remote.idle()
    expect(flight.sent.get(dead)).toBe(2)
  })
})

describe('"Check for changes"', () => {
  /** Every request the instance has had since the count was last cleared. */
  const requests = (): number => [...front.counts.values()].reduce((sum, count) => sum + count, 0)

  /** A service that has read `target` once, long enough ago to be checked, with the counts cleared. */
  async function readOnce(target: RemoteReference): Promise<RemoteService> {
    const remote = service(yesTo(target.domain))
    remote.head(target)
    await remote.idle()
    clock += CHECK_AGAIN_MS
    front.counts.clear()
    changed.length = 0
    return remote
  }

  it('asks once, long before the copy is five minutes old, and nothing again for ten seconds', async () => {
    const list = reference(LIST)
    const remote = await readOnce(list)

    expect(await remote.check(list)).toMatchObject({ outcome: 'same', head: { state: 'shown', name: 'Reading list', readAt: clock } })
    expect(requests()).toBe(1)
    expect(changed).toEqual([])

    clock += CHECK_AGAIN_MS - 1
    expect(await remote.check(list)).toMatchObject({ outcome: 'again', head: { state: 'shown', name: 'Reading list' } })
    expect(requests()).toBe(1)

    clock += 1
    expect(await remote.check(list)).toMatchObject({ outcome: 'same' })
    expect(requests()).toBe(2)
  })

  it('waits for the read, and says the node changed when its author changed it, telling the windows', async () => {
    const book = reference(BOOKS[11] ?? '')
    const remote = await readOnce(book)
    await ana.rename(book.id, 'The Waves, read twice')
    front.counts.clear()

    expect(await remote.check(book)).toMatchObject({ outcome: 'changed', head: { state: 'shown', name: 'The Waves, read twice' } })
    expect(blockReads(book.id)).toBe(1)
    expect(changed).toEqual([book])
  })

  it('reads the rows under a node opened before, so a book renamed under it says the node changed, telling the windows', async () => {
    const list = reference(LIST)
    const remote = service(yesTo(front.domain))
    remote.head(list)
    await remote.idle()
    await remote.under(list, LIST, 0)
    clock += CHECK_AGAIN_MS
    await ana.rename(BOOKS[4] ?? '', 'Paper Harbours, read twice')
    changed.length = 0

    expect(await remote.check(list)).toMatchObject({ outcome: 'changed', head: { state: 'shown', name: 'Reading list' } })
    expect(changed).toEqual([list])
    expect((await remote.under(list, LIST, 0)).rows.map((row) => row.content)).toContain('Paper Harbours, read twice')
  })

  it('says nothing changed when an instance that stopped answering is back with the same node, and that it changed when a book was renamed', async () => {
    const same = reference(BOOKS[8] ?? '')
    const renamed = reference(BOOKS[9] ?? '')
    const remote = service(yesTo(front.domain))

    /** Reads `target`, stops the instance so the next read leaves it unreachable, starts it again and checks. */
    async function checkAfterSilence(target: RemoteReference, meanwhile: () => Promise<void>) {
      remote.head(target)
      await remote.idle()
      await first.halt()
      try {
        clock += FRESH_MS
        remote.head(target)
        await remote.idle()
      } finally {
        await first.restart({ registration: 'open' })
      }
      expect(remote.head(target)).toMatchObject({ state: 'unreachable', row: { id: target.id } })
      await meanwhile()
      clock += Math.max(CHECK_AGAIN_MS, QUIET_AFTER_FAILURE_MS)
      return remote.check(target)
    }

    expect(await checkAfterSilence(same, () => Promise.resolve())).toMatchObject({ outcome: 'same', head: { state: 'shown' } })
    expect(await checkAfterSilence(renamed, () => ana.rename(renamed.id, 'Mrs Dalloway, read twice'))).toMatchObject({
      outcome: 'changed',
      head: { state: 'shown', name: 'Mrs Dalloway, read twice' },
    })
  }, 30_000)

  it('says nothing changed when a node never read is first read by the check', async () => {
    const remote = service(yesTo(front.domain))

    expect(await remote.check(reference(BOOKS[7] ?? ''))).toMatchObject({ outcome: 'same', head: { state: 'shown' } })
  })

  it('fails with the unreachable line when the instance doesn’t answer, and asks nothing through its quiet minute', async () => {
    const dead = 'dead.example'
    const remote = service(yesTo(dead), { [dead]: 'http://localhost:1' })
    const list = reference(LIST, dead)

    expect(await remote.check(list)).toMatchObject({ outcome: 'failed', head: { state: 'unreachable', row: null } })
    expect(flight.sent.get(dead)).toBe(1)

    // A read that brought nothing is no read, so a second press says again why.
    expect(await remote.check(list)).toMatchObject({ outcome: 'failed', head: { state: 'unreachable' } })
    // Nor is a node never read asked of an instance another node found quiet.
    expect(await remote.check(reference(BOOKS[0] ?? '', dead))).toMatchObject({ outcome: 'failed', head: { state: 'unreachable' } })
    expect(flight.sent.get(dead)).toBe(1)

    clock += QUIET_AFTER_FAILURE_MS
    await remote.check(list)
    expect(flight.sent.get(dead)).toBe(2)
  })

  it('fails with the node’s own state when the read finds its author unpublished it', async () => {
    const book = reference(BOOKS[10] ?? '')
    const remote = await readOnce(book)
    await ana.unpublish(book.id)

    expect(await remote.check(book)).toMatchObject({ outcome: 'failed', head: { state: 'unpublished', row: null } })
  })

  it('asks nothing of an instance with no yes', async () => {
    const remote = service(yesTo())

    expect(await remote.check(reference(LIST))).toMatchObject({ outcome: 'failed', head: { state: 'not-allowed' } })
    expect(requests()).toBe(0)
  })
})

describe('the reader’s yes', () => {
  it('asks nothing of an instance with no yes, and a workspace that never reads has no cache', async () => {
    const remote = service(yesTo())

    expect(remote.state()).toEqual({ on: true, instances: {} })
    expect(remote.head(reference(LIST))).toEqual({ reference: reference(LIST), state: 'not-allowed', row: null, name: null, author: null, readAt: null })
    expect(await remote.under(reference(LIST), LIST, 0)).toEqual({ fields: [], rows: [], total: 0, over: 'none' })
    await remote.close()

    expect(front.counts.size).toBe(0)
    expect(flight.sent.size).toBe(0)
    expect(existsSync(path.join(dir, 'remote.db'))).toBe(false)
  })

  it('takes a text that became a reference as the yes to its instance, and an instance switched off as a no', async () => {
    const yes = yesTo()
    const remote = service(yes)

    expect(await remote.resolve(ana.address(LIST))).toMatchObject({ ok: true, reference: reference(LIST) })
    expect(yes.list).toEqual({ [front.domain]: true })
    // The resolution read the node once to name it, and the row's first look reads it again.
    expect(blockReads(LIST)).toBe(1)
    remote.head(reference(LIST))
    await remote.idle()
    expect(blockReads(LIST)).toBe(2)
    expect(existsSync(path.join(dir, 'remote.db'))).toBe(true)

    expect(remote.allow(front.domain, false)).toEqual({ on: true, instances: { [front.domain]: false } })
    clock += FRESH_MS
    expect(remote.head(reference(LIST))).toMatchObject({ state: 'not-allowed', row: null })
    await remote.idle()
    expect(blockReads(LIST)).toBe(2)
  })
})

describe('the rows under a node', () => {
  it('answers at most two hundred rows an ask, from the place asked', async () => {
    const remote = service(yesTo(front.domain))
    const wide = reference(marlow.nodes.wide, front.domain, marlow.author)

    const page = await remote.under(wide, wide.id, 0)
    const next = await remote.under(wide, wide.id, UNDER_PAGE)

    expect(page.rows).toHaveLength(UNDER_PAGE)
    expect(next.rows).toHaveLength(UNDER_PAGE)
    expect(next.rows[0]?.id).not.toBe(page.rows[0]?.id)
    // The second ask found the rows kept by the first, and asked the instance nothing.
    expect(front.counts.get(`/v1/blocks/${marlow.author}/${wide.id}/tree`)).toBe(1)
  }, 30_000)

  it('counts the rows a cut read holds as the whole list, so the last page ends it with its line', async () => {
    const remote = service(yesTo(front.domain))
    const wide = reference(marlow.nodes.wide, front.domain, marlow.author)

    const page = await remote.under(wide, wide.id, 0)
    expect(page.over).toBe('answer')
    // The node and the rows under it fill one read, short of the 1,200 the node lists.
    expect(page.total).toBeLessThan(TREE_READ_MOST)
    expect(page.total).toBeGreaterThan(TREE_READ_MOST - UNDER_PAGE)
    const last = await remote.under(wide, wide.id, TREE_READ_MOST - UNDER_PAGE)
    expect(last).toMatchObject({ total: page.total, over: 'answer' })
    expect(last.rows).toHaveLength(page.total - (TREE_READ_MOST - UNDER_PAGE))
  }, 30_000)
})
