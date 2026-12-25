// The guarded client against a real instance, the scratch one (the N4 plan's
// §4.13), and against servers made here that do what it refuses.

import { once } from 'node:events'
import { createServer, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { clientFor } from './client.js'

let instance: ScratchInstance
let server: Server | undefined

beforeAll(async () => {
  instance = await startScratchInstance()
}, 30_000)

afterEach(() => {
  server?.closeAllConnections()
  server?.close()
  server = undefined
})

afterAll(async () => {
  await instance.stop()
})

/** A server of this test's own, answered as its domain. */
async function serve(listener: RequestListener): Promise<string> {
  server = createServer(listener)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return `127.0.0.1:${(server.address() as AddressInfo).port}`
}

describe('clientFor', () => {
  it('reads health and instance from the instance of a domain', async () => {
    const client = clientFor(instance.domain, fetch)

    expect(await client.health({})).toEqual({ ok: true, value: { ok: true } })
    expect(await client.instance({})).toMatchObject({ ok: true, value: { domain: instance.domain } })
  })

  it('follows no redirect', async () => {
    const domain = await serve((request, response) => {
      response.writeHead(302, { location: `${instance.origin}${request.url ?? ''}` }).end()
    })

    expect(await clientFor(domain, fetch).health({})).toMatchObject({ ok: false, code: 'unreachable' })
  })

  it('reads no answer of more than 16 MiB', async () => {
    const domain = await serve((_, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end(`{"ok":true,"pad":"${'a'.repeat(16 * 1024 * 1024)}"}`)
    })

    expect(await clientFor(domain, fetch).health({})).toMatchObject({ ok: false, code: 'unreachable' })
  })

  it('sends no cookie and gives every request a time limit', async () => {
    let sent: RequestInit | undefined
    const client = clientFor('aleph.example', (_, init) => {
      sent = init
      return Promise.resolve(new Response('{"ok":true}'))
    })

    await client.health({})

    expect(sent).toMatchObject({ credentials: 'omit', redirect: 'error' })
    expect(sent?.signal?.aborted).toBe(false)
  })

  it('answers unreachable when the instance is stopped', async () => {
    const other = await startScratchInstance()
    await other.stop()

    expect(await clientFor(other.domain, fetch).health({})).toMatchObject({ ok: false, code: 'unreachable' })
  }, 30_000)

  it('restarts on the same port with other options', async () => {
    await instance.restart({ registration: 'open' })
    expect(await clientFor(instance.domain, fetch).instance({})).toMatchObject({ ok: true, value: { registration: 'open' } })

    await instance.restart({ wipe: true, maxItemsPerWrite: 15 })
    expect(await clientFor(instance.domain, fetch).instance({})).toMatchObject({
      ok: true,
      value: { registration: 'listed', limits: { items_per_write: 15 } },
    })
  }, 30_000)
})
