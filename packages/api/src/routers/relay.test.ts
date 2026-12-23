import { mkdtempSync, rmSync } from 'node:fs'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openRelayLog } from '../services/relay-log.js'
import { relayRoutes } from './relay.js'

const OCTETS = { 'content-type': 'application/octet-stream' }

describe('relayRoutes', () => {
  let dir: string
  let server: Server
  let base: string

  const start = async (holdMs: number): Promise<void> => {
    const app = express()
    app.use('/relay', relayRoutes(openRelayLog(dir), holdMs))
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => {
        resolve(s)
      })
    })
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/relay`
  }

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'aleph-relay-routes-'))
  })
  afterEach(async () => {
    await new Promise<void>((resolve) => {
      server.closeAllConnections()
      server.close(() => {
        resolve()
      })
    })
    rmSync(dir, { recursive: true, force: true })
  })

  it('returns the posted bytes to a get, numbered in x-relay-seq', async () => {
    await start(200)
    const posted = await fetch(`${base}/room-a`, { method: 'POST', headers: OCTETS, body: Uint8Array.from([1, 2, 3]) })
    expect(posted.status).toBe(200)
    await expect(posted.json()).resolves.toEqual({ seq: 1 })
    const got = await fetch(`${base}/room-a?after=0`)
    expect(got.status).toBe(200)
    expect(got.headers.get('x-relay-seq')).toBe('1')
    expect(got.headers.get('content-type')).toBe('application/octet-stream')
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(Uint8Array.from([1, 2, 3]))
  })

  it('answers a held get when a post arrives', async () => {
    await start(5000)
    const held = fetch(`${base}/room-a?after=0`)
    await new Promise((r) => setTimeout(r, 50))
    await fetch(`${base}/room-a`, { method: 'POST', headers: OCTETS, body: Uint8Array.from([9]) })
    const got = await held
    expect(got.status).toBe(200)
    expect(got.headers.get('x-relay-seq')).toBe('1')
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(Uint8Array.from([9]))
  })

  it('answers 204 when nothing arrives in time', async () => {
    await start(30)
    const got = await fetch(`${base}/room-a?after=0`)
    expect(got.status).toBe(204)
    expect(got.headers.get('x-relay-seq')).toBeNull()
  })

  it('answers 400 to a bad room name, an empty or wrong-typed body and a bad after', async () => {
    await start(30)
    expect((await fetch(`${base}/bad.name`, { method: 'POST', headers: OCTETS, body: Uint8Array.from([1]) })).status).toBe(400)
    expect((await fetch(`${base}/bad.name?after=0`)).status).toBe(400)
    expect((await fetch(`${base}/room-a`, { method: 'POST', headers: OCTETS, body: new Uint8Array() })).status).toBe(400)
    expect((await fetch(`${base}/room-a`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' })).status).toBe(400)
    expect((await fetch(`${base}/room-a?after=-1`)).status).toBe(400)
    expect((await fetch(`${base}/room-a?after=x`)).status).toBe(400)
  })
})
