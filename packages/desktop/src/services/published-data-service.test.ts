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

// Reading other people's nodes (docs/plans/n5-remote-nodes.md, step 8): the
// view is off until the main process answers, is read again when the
// workspace's settings change, and passes each `remote:changed` on.
describe('the reading view', () => {
  const REFERENCE = { domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }
  let state: { on: boolean; instances: Record<string, boolean> }
  let stateReads: number
  let remoteChanged: Array<(reference: typeof REFERENCE) => void>
  let settingsChanged: Array<() => void>

  beforeEach(() => {
    state = { on: true, instances: { 'instance.test': true } }
    stateReads = 0
    remoteChanged = []
    settingsChanged = []
    vi.stubGlobal('aleph', {
      remoteState: () => {
        stateReads += 1
        return Promise.resolve(state)
      },
      remoteAllow: (domain: string, yes: boolean) => Promise.resolve({ on: true, instances: { ...state.instances, [domain]: yes } }),
      remoteHead: (reference: typeof REFERENCE) => Promise.resolve({ reference, state: 'shown' }),
      remoteCheck: (reference: typeof REFERENCE) => Promise.resolve({ outcome: 'same', head: { reference, state: 'shown' } }),
      onRemoteChanged: (callback: (reference: typeof REFERENCE) => void) => {
        remoteChanged.push(callback)
        return () => {}
      },
      onWorkspaceSettingsChanged: (callback: () => void) => {
        settingsChanged.push(callback)
        return () => {}
      },
    })
  })

  it('is off until the first answer, then holds it, and reads again when the settings change', async () => {
    const { publishedDataService: service } = await load()
    expect(service.remoteView()).toEqual({ on: false, instances: {} })
    const listener = vi.fn()
    service.subscribeRemote(listener)
    await settle()
    expect(service.remoteView()).toEqual(state)
    expect(listener).toHaveBeenCalledTimes(1)
    state = { on: true, instances: { 'instance.test': false } }
    settingsChanged[0]?.()
    await settle()
    expect(stateReads).toBe(2)
    expect(service.remoteView().instances).toEqual({ 'instance.test': false })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('keeps the view a yes or a no answers', async () => {
    const { publishedDataService: service } = await load()
    const view = await service.allowInstance('second.test', true)
    expect(view.instances).toEqual({ 'instance.test': true, 'second.test': true })
    expect(service.remoteView()).toEqual(view)
  })

  it('passes each remote:changed on, and asks for a head and for a check', async () => {
    const { publishedDataService: service } = await load()
    const heard = vi.fn()
    service.onRemoteChanged(heard)
    remoteChanged[0]?.(REFERENCE)
    expect(heard).toHaveBeenCalledWith(REFERENCE)
    expect((await service.remoteHead(REFERENCE)).state).toBe('shown')
    expect((await service.checkRemote(REFERENCE)).outcome).toBe('same')
  })

  it('stays off in a window with no reading bridge', async () => {
    vi.stubGlobal('aleph', {})
    const { publishedDataService: service } = await load()
    service.subscribeRemote(() => {})
    await settle()
    expect(service.remoteView().on).toBe(false)
  })
})
