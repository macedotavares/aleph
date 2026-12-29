import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RemoteHead, RemoteReference, RemoteRow } from '@aleph/shared'

// The window's store of other people's nodes (docs/plans/n5-remote-nodes.md,
// step 8): an entry lives while someone shows it, and goes when the last one
// leaves, so the window's memory follows what is on screen. Module state is
// fresh in each test.

const LIST: RemoteReference = { domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }

const row = (id: string, content: string): RemoteRow => ({ id, content, note: null, task: null, tags: [], icon: null, rows: 0, fields: 0 })
const head = (name: string): RemoteHead => ({ reference: LIST, state: 'shown', row: row(LIST.id, name), name, author: null, readAt: 1 })

let store: typeof import('./remote-nodes.js')

beforeEach(async () => {
  vi.resetModules()
  store = await import('./remote-nodes.js')
})

describe('the heads a row shows', () => {
  it('keeps an answer only for a head someone holds', () => {
    store.putHead(head('Reading list'))
    expect(store.headOf(LIST)).toBeNull()
    const release = store.holdHead(LIST)
    store.putHead(head('Reading list'))
    expect(store.headOf(LIST)?.name).toBe('Reading list')
    release()
  })

  it('drops an entry when its last user leaves, and tells the listeners', () => {
    const listener = vi.fn()
    store.subscribeRemoteNodes(listener)
    const first = store.holdHead(LIST)
    const second = store.holdHead(LIST)
    store.putHead(head('Reading list'))
    expect(store.headsSnapshot()).toHaveLength(1)
    first()
    first()
    expect(store.headOf(LIST)?.name).toBe('Reading list')
    const told = listener.mock.calls.length
    second()
    expect(store.holdsHead(LIST)).toBe(false)
    expect(store.headOf(LIST)).toBeNull()
    expect(store.headsSnapshot()).toEqual([])
    expect(store.heldReferences()).toEqual([])
    expect(listener.mock.calls.length).toBe(told + 1)
  })

  it('gives the same snapshot until something changes', () => {
    store.holdHead(LIST)
    store.putHead(head('Reading list'))
    const before = store.headsSnapshot()
    expect(store.headsSnapshot()).toBe(before)
    store.putHead(head('Books of 2026'))
    expect(store.headsSnapshot()).not.toBe(before)
  })
})
