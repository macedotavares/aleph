// The API's port (docs/plans/mcp-and-api.md): a port another app holds is
// recorded, Settings reads it from the state, and switching the API on again
// once the port is free serves.

import { createServer, type Server } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PreferenceStore } from './preferences.js'
import { Connections } from './connections.js'

let holder: Server | null = null
let connections: Connections | null = null

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer()
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

function fakePreferences(): PreferenceStore {
  let prefs = { connections: { mcp: false, api: false, token: null as string | null } }
  return {
    get: () => prefs,
    set: (patch: Partial<typeof prefs>) => {
      prefs = { ...prefs, ...patch }
    },
  } as unknown as PreferenceStore
}

function make(): Connections {
  connections = new Connections({
    appDataDir: '/nonexistent',
    preferences: fakePreferences(),
    getCtx: () => null,
    windows: () => [],
    exePath: '/aleph',
    scriptPath: '/aleph-mcp.cjs',
  })
  return connections
}

beforeEach(() => {
  holder = null
  connections = null
})

afterEach(async () => {
  connections?.stop()
  delete process.env['ALEPH_API_PORT']
  if (holder !== null) await new Promise<void>((resolve) => holder!.close(() => resolve()))
})

describe('the local API on a port', () => {
  it('serves on ALEPH_API_PORT and says so in its address', async () => {
    const port = await freePort()
    process.env['ALEPH_API_PORT'] = String(port)
    const state = await make().set({ api: true })
    expect(state.apiBlocked).toBe(false)
    expect(state.apiUrl).toBe(`http://127.0.0.1:${port}`)
    expect((await fetch(`${state.apiUrl}/tools`)).status).toBe(401)
  })

  it('records a port another app holds, and serves once it is free', async () => {
    const port = await freePort()
    process.env['ALEPH_API_PORT'] = String(port)
    holder = createServer()
    await new Promise<void>((resolve) => holder!.listen(port, '127.0.0.1', resolve))
    const c = make()
    const blocked = await c.set({ api: true })
    expect(blocked.api).toBe(true)
    expect(blocked.apiBlocked).toBe(true)

    await new Promise<void>((resolve) => holder!.close(() => resolve()))
    holder = null
    expect((await c.set({ api: true })).apiBlocked).toBe(false)
  })

  it('clears the record when the API is turned off', async () => {
    const port = await freePort()
    process.env['ALEPH_API_PORT'] = String(port)
    holder = createServer()
    await new Promise<void>((resolve) => holder!.listen(port, '127.0.0.1', resolve))
    const c = make()
    await c.set({ api: true })
    expect((await c.set({ api: false })).apiBlocked).toBe(false)
  })
})
