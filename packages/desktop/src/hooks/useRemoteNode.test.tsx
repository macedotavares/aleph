import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RemoteHead, RemoteReference, RemoteUnder } from '@aleph/shared'

// A row reading another person's node (docs/plans/n5-remote-nodes.md, step 8):
// with reading off nothing is asked and the hooks answer null; on, the first
// row to show a reference asks once, the window's focus and `remote:changed`
// ask again, and "Show 200 more" asks the next page. The bridge is a fake;
// module state is fresh in each test.

const LIST: RemoteReference = { domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }

let on: boolean
let heads: number
let pages: number[]
let changed: Array<(reference: RemoteReference) => void>

const headOf = (reference: RemoteReference): RemoteHead => ({
  reference,
  state: 'shown',
  row: null,
  name: `Reading list ${String(heads)}`,
  author: null,
  readAt: 1,
})
const pageFrom = (from: number): RemoteUnder => ({
  fields: [],
  rows: Array.from({ length: Math.max(0, Math.min(200, 250 - from)) }, (_, k) => ({
    id: `019b0000-0000-7000-8000-${String(from + k).padStart(12, '0')}`,
    content: `Book ${String(from + k)}`,
    note: null,
    task: null,
    tags: [],
    moreTags: 0,
    icon: null,
    rows: 0,
    fields: 0,
  })),
  total: 250,
  over: 'none',
})

beforeEach(() => {
  vi.resetModules()
  on = true
  heads = 0
  pages = []
  changed = []
  vi.stubGlobal('aleph', {
    remoteState: () => Promise.resolve({ on, instances: {} }),
    remoteHead: (reference: RemoteReference) => {
      heads += 1
      return Promise.resolve(headOf(reference))
    },
    remoteUnder: (_reference: RemoteReference, _parent: string, from: number) => {
      pages.push(from)
      return Promise.resolve(pageFrom(from))
    },
    onRemoteChanged: (callback: (reference: RemoteReference) => void) => {
      changed.push(callback)
      return () => {}
    },
    onWorkspaceSettingsChanged: () => () => {},
    remoteAllow: (domain: string, yes: boolean) => Promise.resolve({ on, instances: { [domain]: yes } }),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const load = () => import('./useRemoteNode.js')
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

describe('a row that shows a reference', () => {
  it('asks nothing and answers null with reading off', async () => {
    on = false
    const { useRemoteHead, useRemoteUnder } = await load()
    const head = renderHook(() => useRemoteHead(LIST))
    const under = renderHook(() => useRemoteUnder(LIST, LIST.id))
    await settle()
    expect(head.result.current).toBeNull()
    expect(under.result.current).toBeNull()
    expect(heads).toBe(0)
    expect(pages).toEqual([])
  })

  it('asks once for two rows of one reference, again at focus and at a change, and lets go when both leave', async () => {
    const { useRemoteHead, useRemoteHeads } = await load()
    const first = renderHook(() => useRemoteHead({ ...LIST }))
    const second = renderHook(() => useRemoteHead({ ...LIST }))
    const all = renderHook(() => useRemoteHeads())
    await settle()
    expect(heads).toBe(1)
    expect(first.result.current?.name).toBe('Reading list 1')
    expect(second.result.current?.name).toBe('Reading list 1')
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    await settle()
    expect(heads).toBe(2)
    act(() => {
      changed[0]?.(LIST)
    })
    await settle()
    expect(heads).toBe(3)
    expect(first.result.current?.name).toBe('Reading list 3')
    first.unmount()
    expect(all.result.current).toHaveLength(1)
    second.unmount()
    expect(all.result.current).toEqual([])
  })

  it('asks again for each head of an instance given a yes or a no, and for no other instance', async () => {
    const { useRemoteHead, allowInstance } = await load()
    renderHook(() => useRemoteHead(LIST))
    await settle()
    expect(heads).toBe(1)
    allowInstance('other.test', true)
    await settle()
    expect(heads).toBe(1)
    allowInstance(LIST.domain, true)
    await settle()
    expect(heads).toBe(2)
    allowInstance(LIST.domain, false)
    await settle()
    expect(heads).toBe(3)
  })

  it('asks the first page of rows as it opens and the next at more, up to the total', async () => {
    const { useRemoteUnder } = await load()
    const view = renderHook(() => useRemoteUnder(LIST, LIST.id))
    await settle()
    expect(pages).toEqual([0])
    expect(view.result.current?.under?.rows).toHaveLength(200)
    act(() => view.result.current?.more())
    await settle()
    expect(pages).toEqual([0, 200])
    expect(view.result.current?.under?.rows).toHaveLength(250)
    act(() => view.result.current?.more())
    await settle()
    expect(pages).toEqual([0, 200])
  })

  it('reads every open page again when the node changes', async () => {
    const { useRemoteUnder } = await load()
    const view = renderHook(() => useRemoteUnder(LIST, LIST.id))
    await settle()
    act(() => view.result.current?.more())
    await settle()
    act(() => {
      changed[0]?.(LIST)
    })
    await settle()
    expect(pages).toEqual([0, 200, 0, 200])
    expect(view.result.current?.under?.rows).toHaveLength(250)
  })
})

describe("a row's editor holding the references in its text (docs/plans/n5-remote-nodes.md, D29)", () => {
  const NOTES: RemoteReference = { ...LIST, id: '019b0000-0000-7000-8000-000000000002' }
  const link = (reference: RemoteReference, name: string) => `[[https://${reference.domain}/@${reference.author}/${reference.id}][${name}]]`

  it('asks nothing for a text with no reference, or with reading off', async () => {
    const { useRemoteHeadsIn, useRemoteHeads } = await load()
    renderHook(() => {
      useRemoteHeadsIn('a reading list for the summer, [[https://example.com/books][books]]')
    })
    await settle()
    expect(heads).toBe(0)
    on = false
    vi.resetModules()
    const off = await load()
    renderHook(() => {
      off.useRemoteHeadsIn(link(LIST, 'Reading list'))
    })
    await settle()
    expect(heads).toBe(0)
    expect(renderHook(() => useRemoteHeads()).result.current).toEqual([])
  })

  it('holds the head of each reference while the editor shows, and lets go as it leaves', async () => {
    const { useRemoteHeadsIn, useRemoteHeads } = await load()
    const row = renderHook(() => {
      useRemoteHeadsIn(`${link(LIST, 'Reading list')} beside ${link(NOTES, 'Notes')} and ${link(LIST, 'the list again')}`)
    })
    const all = renderHook(() => useRemoteHeads())
    await settle()
    expect(heads).toBe(2)
    expect(all.result.current.map((head) => head.reference.id).sort()).toEqual([LIST.id, NOTES.id])
    row.unmount()
    expect(all.result.current).toEqual([])
  })
})
