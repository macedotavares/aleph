import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublishedView } from '@aleph/shared'

// The publishing service in the window (docs/plans/n4-publish.md, step 11): the
// store reads the view once however many listen, and again at each
// `published:changed` and after a call that changes it. The bridge is a fake;
// module state is fresh in each test.

const OFF: PublishedView = {
  on: false,
  defaultInstance: 'instance.test',
  accounts: [],
  name: null,
  changed: [],
  takenDown: [],
  left: 0,
  progress: null,
  operates: [],
}
const ON: PublishedView = { ...OFF, on: true, changed: ['a'] }

let answer: PublishedView
let reads: number
let changed: Array<() => void>

beforeEach(() => {
  vi.resetModules()
  answer = ON
  reads = 0
  changed = []
  vi.stubGlobal('aleph', {
    publishedState: () => {
      reads += 1
      return Promise.resolve(answer)
    },
    publishedSend: () => Promise.resolve({ ok: true, value: { address: 'https://instance.test/@ana/a', sent: 1, removed: 0 } }),
    publishedLook: (domain: string) =>
      Promise.resolve(
        domain === 'second.test'
          ? { ok: true, value: { domain, registration: 'open', held: 'ana-lima', limits: {} } }
          : { ok: true, value: { domain, registration: 'open', held: null, limits: {} } },
      ),
    onPublishedChanged: (callback: () => void) => {
      changed.push(callback)
      return () => {}
    },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const load = () => import('./published-data-service.js')
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('the published store', () => {
  it('reads once for two subscribers', async () => {
    const store = await load()
    const first = vi.fn()
    const second = vi.fn()
    store.subscribePublished(first)
    store.subscribePublished(second)
    await settle()
    expect(reads).toBe(1)
    expect(changed).toHaveLength(1)
    expect(store.publishedView()).toEqual(ON)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('reads again at the event, and tells only when the view moved', async () => {
    const store = await load()
    const listener = vi.fn()
    store.subscribePublished(listener)
    await settle()
    changed[0]?.()
    await settle()
    expect(reads).toBe(2)
    expect(listener).toHaveBeenCalledTimes(1)
    answer = { ...ON, changed: [] }
    changed[0]?.()
    await settle()
    expect(store.publishedView().changed).toEqual([])
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('asks for the view after a publish', async () => {
    const store = await load()
    const result = await store.publishedDataService.send('a')
    expect(result.ok).toBe(true)
    expect(reads).toBe(1)
    expect(store.publishedView()).toEqual(ON)
  })

  it('gives a published node’s address from the handle kept, over http only on this computer', async () => {
    answer = {
      ...ON,
      accounts: [
        { domain: 'instance.test', handle: 'ana', author: 'a'.repeat(64), registration: 'open' },
        { domain: 'localhost:4100', handle: 'ana', author: 'a'.repeat(64), registration: 'open' },
      ],
    }
    const store = await load()
    await store.refreshPublished()
    expect(await store.publishedDataService.publicLink('n1', 'instance.test')).toBe('https://instance.test/@ana/n1')
    expect(await store.publishedDataService.publicLink('n1', 'localhost:4100')).toBe('http://localhost:4100/@ana/n1')
  })

  it('asks the instance for the handle when none is kept, and gives none where it holds none', async () => {
    const store = await load()
    expect(await store.publishedDataService.publicLink('n1', 'second.test')).toBe('https://second.test/@ana-lima/n1')
    expect(await store.publishedDataService.publicLink('n1', 'third.test')).toBeNull()
  })
})
