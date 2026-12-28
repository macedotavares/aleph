import { beforeEach, describe, expect, it, vi } from 'vitest'
import { remoteRowId, type RemoteHead, type RemoteReference, type RemoteRow, type RemoteUnder } from '@aleph/shared'

// The window's store of other people's nodes (docs/plans/n5-remote-nodes.md,
// step 8): an entry lives while someone shows it, and goes when the last one
// leaves, so the window's memory follows what is on screen. Module state is
// fresh in each test.

const LIST: RemoteReference = { domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }

const row = (id: string, content: string): RemoteRow => ({ id, content, note: null, task: null, tags: [], moreTags: 0, icon: null, rows: 0, fields: 0 })
const head = (name: string): RemoteHead => ({ reference: LIST, state: 'shown', row: row(LIST.id, name), name, author: null, readAt: 1 })
const page = (ids: string[], total: number): RemoteUnder => ({ fields: [], rows: ids.map((id) => row(id, `Book ${id}`)), total, over: 'none' })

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
    expect(store.rowOf(remoteRowId(LIST))).toBeNull()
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

describe('the rows under a node', () => {
  it('adds a page that starts where the held rows end, and drops one that does not', () => {
    const release = store.holdUnder(LIST, LIST.id)
    store.putUnder(LIST, LIST.id, 0, page(['b1', 'b2'], 4))
    store.putUnder(LIST, LIST.id, 3, page(['b9'], 4))
    expect(store.underOf(LIST, LIST.id)?.rows.map((r) => r.id)).toEqual(['b1', 'b2'])
    store.putUnder(LIST, LIST.id, 2, page(['b3', 'b4'], 4))
    expect(store.underOf(LIST, LIST.id)?.rows.map((r) => r.id)).toEqual(['b1', 'b2', 'b3', 'b4'])
    expect(store.heldParents(LIST)).toEqual([LIST.id])
    release()
  })

  it('finds a row by its row id while its list is held, and forgets it when the list goes', () => {
    const release = store.holdUnder(LIST, LIST.id)
    store.putUnder(LIST, LIST.id, 0, page(['019b0000-0000-7000-8000-0000000000b1'], 1))
    const id = remoteRowId({ ...LIST, id: '019b0000-0000-7000-8000-0000000000b1' })
    expect(store.rowOf(id)?.content).toBe('Book 019b0000-0000-7000-8000-0000000000b1')
    release()
    expect(store.holdsUnder(LIST, LIST.id)).toBe(false)
    expect(store.underOf(LIST, LIST.id)).toBeNull()
    expect(store.rowOf(id)).toBeNull()
  })
})
