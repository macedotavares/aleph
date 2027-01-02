// The account on an instance (docs/plans/n4-publish.md, 4.7 and step 8):
// `look` and `claim` against the scratch instance, the two answers a server
// that is no current instance gives against servers made here, and the
// domains this computer has used. Every identity is a test computer's, made
// for the test, and every name is invented.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { createServer, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { personOf, setUp, sharedWorld, type TestComputer } from '../identity/test-support.js'
import { addDomain, claim, look, readDomains, readOperated, setOperated } from './account.js'
import { clientFor } from './client.js'

let open: ScratchInstance
let server: Server | undefined
const ANA = 'a1'.repeat(32)
const roots: string[] = []

beforeAll(async () => {
  open = await startScratchInstance({ registration: 'open' })
}, 30_000)

afterEach(() => {
  server?.closeAllConnections()
  server?.close()
  server = undefined
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

afterAll(async () => {
  await open.stop()
})

/** A computer with an identity, its sheet confirmed. */
async function someone(name: string): Promise<TestComputer> {
  const computer = sharedWorld(roots, Date.now).computer(name)
  await setUp(computer)
  return computer
}

/** A server of this test’s own, and its domain. */
async function serve(listener: RequestListener): Promise<string> {
  server = createServer(listener)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return `127.0.0.1:${(server.address() as AddressInfo).port}`
}

describe('look', () => {
  it('answers held: null for a key the instance has never registered, and the handle once the key claimed it', async () => {
    const ana = await someone('ana-desk')
    const client = clientFor(open.domain, fetch)

    expect(await look(client, personOf(ana))).toMatchObject({ ok: true, value: { domain: open.domain, registration: 'open', held: null } })
    expect(await claim(client, ana.service, 'ana-lima', Date.now())).toMatchObject({ ok: true, value: { result: 'claimed', name: 'ana-lima' } })
    expect(await look(client, personOf(ana))).toMatchObject({ ok: true, value: { held: 'ana-lima', limits: { items_per_write: 1000 } } })
  })

  it('answers not-an-instance for a server whose /v1/instance answers 404', async () => {
    const ana = await someone('ana-desk')
    const domain = await serve((_, response) => {
      response.writeHead(404, { 'content-type': 'text/html' }).end('<h1>Not here</h1>')
    })

    expect(await look(clientFor(domain, fetch), personOf(ana))).toEqual({ ok: false, reason: 'not-an-instance', domain })
  })

  it('answers newer-protocol for a server that speaks protocol 2', async () => {
    const ana = await someone('ana-desk')
    const domain = await serve((_, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ protocol: 2, domain: 'example.org', registration: 'open' }))
    })

    expect(await look(clientFor(domain, fetch), personOf(ana))).toEqual({ ok: false, reason: 'newer-protocol', domain })
  })

  it('answers not-an-instance for a server that answers protocol 1 in another shape', async () => {
    const ana = await someone('ana-desk')
    const domain = await serve((_, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ protocol: 1, hello: 'world' }))
    })

    expect(await look(clientFor(domain, fetch), personOf(ana))).toEqual({ ok: false, reason: 'not-an-instance', domain })
  })

  it('answers unreachable for an instance that is stopped', async () => {
    const ana = await someone('ana-desk')
    const gone = await startScratchInstance()
    await gone.stop()

    expect(await look(clientFor(gone.domain, fetch), personOf(ana))).toEqual({ ok: false, reason: 'unreachable', domain: gone.domain })
  }, 30_000)
})

describe('claim', () => {
  it('answers name-taken for a handle another key holds', async () => {
    const ana = await someone('ana-desk')
    const bruno = await someone('bruno-desk')
    const client = clientFor(open.domain, fetch)

    expect(await claim(client, ana.service, 'reading-room', Date.now())).toMatchObject({ ok: true })
    expect(await claim(client, bruno.service, 'reading-room', Date.now())).toEqual({ ok: false, reason: 'name-taken', domain: open.domain })
    expect(await look(client, personOf(bruno))).toMatchObject({ ok: true, value: { held: null } })
  })

  it('answers registration-closed on a listed instance that lacks the key', async () => {
    const ana = await someone('ana-desk')
    const listed = await startScratchInstance({ registration: 'listed', keys: ['b2'.repeat(32)] })
    try {
      const client = clientFor(listed.domain, fetch)

      expect(await claim(client, ana.service, 'ana-lima', Date.now())).toEqual({ ok: false, reason: 'registration-closed', domain: listed.domain })
      expect(await look(client, personOf(ana))).toMatchObject({ ok: true, value: { registration: 'listed', held: null } })
    } finally {
      await listed.stop()
    }
  }, 30_000)

  it('signs no handle that N3’s pattern refuses', async () => {
    const ana = await someone('ana-desk')

    expect(await claim(clientFor(open.domain, fetch), ana.service, 'Ana--Lima', Date.now())).toEqual({ ok: false, reason: 'malformed', domain: open.domain })
  })

  it('answers no-identity on a computer that has none', async () => {
    const empty = sharedWorld(roots, Date.now).computer('new-desk')

    expect(await claim(clientFor(open.domain, fetch), empty.service, 'ana-lima', Date.now())).toEqual({ ok: false, reason: 'no-identity', domain: open.domain })
  })
})

describe('instances.json', () => {
  it('lists each domain once, and reads a missing or foreign file as none', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-instances-'))
    roots.push(dir)

    expect(readDomains(dir)).toEqual([])
    addDomain(dir, 'pub.alephweb.org')
    addDomain(dir, 'localhost:3001')
    addDomain(dir, 'pub.alephweb.org')
    expect(readDomains(dir)).toEqual(['pub.alephweb.org', 'localhost:3001'])

    setOperated(dir, 'localhost:3001', ANA)
    addDomain(dir, 'example.org')
    expect(readOperated(dir, ANA)).toEqual(['localhost:3001'])
    expect(readOperated(dir, 'b2'.repeat(32))).toEqual([])
    expect(readDomains(dir)).toEqual(['pub.alephweb.org', 'localhost:3001', 'example.org'])
    setOperated(dir, 'localhost:3001', null)
    expect(readOperated(dir, ANA)).toEqual([])

    writeFileSync(join(dir, 'instances.json'), JSON.stringify({ v: 1, domains: ['example.org'], operated: [null, 7, { domain: 'ftp://x', person: ANA }] }))
    expect(readOperated(dir, ANA)).toEqual([])
    writeFileSync(join(dir, 'instances.json'), JSON.stringify({ v: 2, domains: ['pub.alephweb.org'] }))
    expect(readDomains(dir)).toEqual([])
    writeFileSync(join(dir, 'instances.json'), JSON.stringify({ v: 1, domains: ['pub.alephweb.org', 'ftp://x', 7] }))
    expect(readDomains(dir)).toEqual(['pub.alephweb.org'])
    writeFileSync(join(dir, 'instances.json'), '{ not json')
    expect(readDomains(dir)).toEqual([])
  })
})
