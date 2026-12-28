import { act, render, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTE_MOST, referenceAddress, remoteRowId, ROW_TEXT_MOST, type RemoteHead, type RemoteReference, type RemoteRow, type RemoteUnder } from '@aleph/shared'
import type { OutlineItemProps } from './row-shared'

// What another person's node brings to a row (docs/plans/n5-remote-nodes.md,
// step 12, 4.4 and 4.6). A row whose text is no reference subscribes to
// nothing and asks nothing, as do a row with rows of its own and any row
// while reading is off. A row that is the node gets its box, its mark and
// its note, and opens on what the head says is under it. A row drawn under
// the node reads its facts from the window's store, and a node listed under
// itself holds nothing. The bridge is a fake; module state is fresh in each
// test.

const KEY = 'b'.repeat(64)
const LIST: RemoteReference = { domain: 'instance.test', author: KEY, id: '019b0000-0000-7000-8000-000000000001' }
const BOOK = '019b0000-0000-7000-8000-000000000002'

const row = (id: string, more: Partial<RemoteRow> = {}): RemoteRow => ({
  id,
  content: 'Reading list',
  note: null,
  task: null,
  tags: [],
  moreTags: 0,
  icon: null,
  rows: 0,
  fields: 0,
  ...more,
})

const CUT = '019b0000-0000-7000-8000-000000000003'

let on: boolean
let states: number
let heads: number
let subscriptions: number
let node: RemoteRow

beforeEach(() => {
  vi.resetModules()
  on = true
  states = 0
  heads = 0
  subscriptions = 0
  node = row(LIST.id, { rows: 3, task: 'todo', note: 'Books for the winter' })
  vi.stubGlobal('aleph', {
    remoteState: () => {
      states += 1
      return Promise.resolve({ on, instances: {} })
    },
    remoteHead: (reference: RemoteReference): Promise<RemoteHead> => {
      heads += 1
      return Promise.resolve({
        reference,
        state: 'shown',
        row: node,
        name: 'Reading list',
        author: { handle: 'ana', name: 'Ana', domain: 'instance.test' },
        readAt: 1,
      })
    },
    remoteUnder: (): Promise<RemoteUnder> =>
      Promise.resolve({
        fields: [],
        rows: [
          row(BOOK, { content: 'A book', rows: 1, note: 'Lent to Bea' }),
          row(LIST.id, { rows: 3 }),
          row(CUT, { cut: true, note: 'A long note…', noteCut: true }),
        ],
        total: 3,
        over: 'none',
      }),
    onRemoteChanged: () => {
      subscriptions += 1
      return () => {}
    },
    onWorkspaceSettingsChanged: () => () => {},
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

const itemOf = (content: string, id = '019b0000-0000-7000-8000-0000000000aa'): OutlineItemProps['item'] => ({
  block: { id, content, type: null, kind: null, createdAt: 0, updatedAt: 0 },
  placement: { id: `place-${id}`, blockId: id, parentId: null, position: 'a0', createdAt: 0 },
  placementCount: 1,
  referenceCount: 0,
})

const LINKED = `[[${referenceAddress(LIST)}][Reading list]]`

describe('a row of the reader’s', () => {
  it('subscribes to nothing and asks nothing when its text is no reference', async () => {
    const { useRowRemote } = await import('./useRowRemote.js')
    const view = renderHook(() => useRowRemote(itemOf('Books to read'), { rows: false, task: false }))
    await settle()
    expect(view.result.current).toBeNull()
    expect(states).toBe(0)
    expect(heads).toBe(0)
    expect(subscriptions).toBe(0)
  })

  it('mentions the node and is not it when it has rows of its own (D8)', async () => {
    const { useRowRemote } = await import('./useRowRemote.js')
    const view = renderHook(() => useRowRemote(itemOf(LINKED), { rows: true, task: false }))
    await settle()
    expect(view.result.current).toBeNull()
    expect(states).toBe(0)
    expect(heads).toBe(0)
  })

  it('is no node while reading is off, and asks the instance nothing', async () => {
    on = false
    const { useRowRemote } = await import('./useRowRemote.js')
    const view = renderHook(() => useRowRemote(itemOf(LINKED), { rows: false, task: false }))
    await settle()
    expect(view.result.current).toBeNull()
    expect(heads).toBe(0)
  })

  it('is the node its whole text names, with its box, mark and note, and opens on what is under it', async () => {
    const { useRowRemote } = await import('./useRowRemote.js')
    const view = renderHook(() => useRowRemote(itemOf(LINKED), { rows: false, task: false }))
    await settle()
    const remote = view.result.current
    expect(heads).toBe(1)
    expect(remote).not.toBeNull()
    expect(remote?.holds).toBe(true)
    expect(remote?.reference).toEqual(LIST)
    expect(remote?.parentId).toBe(LIST.id)
    expect(remote?.depth).toBe(1)
    expect(remote?.lead).not.toBeNull()
    expect(remote?.under).not.toBeNull()
  })

  it('opens a row nobody edited at its node’s first read, once, and leaves it as the reader folds it', async () => {
    const { useRowRemote, useOpensFirstNode } = await import('./useRowRemote.js')
    const { CollapseProvider, useCollapseContext } = await import('../../contexts/CollapseContext.js')
    const wrapper = ({ children }: { children: ReactNode }) => (
      <CollapseProvider storageKey={null} defaultCollapsed>
        {children}
      </CollapseProvider>
    )
    const initialProps: { editingFrom: string | null; content: string } = { editingFrom: '', content: LINKED }
    const view = renderHook(
      ({ editingFrom, content }: typeof initialProps) => {
        const item = itemOf(content)
        const remote = useRowRemote(item, { rows: false, task: false })
        useOpensFirstNode(remote, item.block, editingFrom, 'place')
        return useCollapseContext()
      },
      // An editor that has changed the row, as a paste into an empty row does.
      { initialProps, wrapper },
    )
    await settle()
    // Not while that editor is open.
    expect(view.result.current.isCollapsed('place')).toBe(true)
    view.rerender({ editingFrom: null, content: LINKED })
    expect(view.result.current.isCollapsed('place')).toBe(false)
    // Folded by hand, it stays folded, through an edit and as the node is read again.
    act(() => {
      view.result.current.toggleCollapsed('place')
    })
    view.rerender({ editingFrom: null, content: 'Reading list' })
    view.rerender({ editingFrom: null, content: LINKED })
    await settle()
    expect(view.result.current.isCollapsed('place')).toBe(true)
  })

  it('opens a row with the caret in it that nothing has changed', async () => {
    const { useRowRemote, useOpensFirstNode } = await import('./useRowRemote.js')
    const { CollapseProvider, useCollapseContext } = await import('../../contexts/CollapseContext.js')
    const wrapper = ({ children }: { children: ReactNode }) => (
      <CollapseProvider storageKey={null} defaultCollapsed>
        {children}
      </CollapseProvider>
    )
    const view = renderHook(
      () => {
        const item = itemOf(LINKED)
        const remote = useRowRemote(item, { rows: false, task: false })
        useOpensFirstNode(remote, item.block, LINKED, 'place')
        return useCollapseContext()
      },
      { wrapper },
    )
    await settle()
    expect(view.result.current.isCollapsed('place')).toBe(false)
  })

  it('keeps its own box when it is a task of the reader’s', async () => {
    const { useRowRemote } = await import('./useRowRemote.js')
    const view = renderHook(() => useRowRemote(itemOf(LINKED), { rows: false, task: true }))
    await settle()
    // No box, and no icon on this node: nothing goes before the text but the reader's own.
    expect(view.result.current?.lead).toBeNull()
  })
})

describe('the text of a row drawn under another person’s node', () => {
  it('takes each new copy’s text in place, and a row of the reader’s is left to its editor', async () => {
    const { useRemoteRowText } = await import('./useRowRemote.js')
    const el = document.createElement('div')
    el.textContent = 'A book'
    const ref = { current: el }
    const id = remoteRowId({ ...LIST, id: BOOK })
    const view = renderHook(
      ({ content }) => {
        useRemoteRowText(ref, id, content)
      },
      { initialProps: { content: 'A book' } },
    )
    expect(el.textContent).toBe('A book')
    view.rerender({ content: 'A book, read twice' })
    expect(el.textContent).toBe('A book, read twice')

    const own = document.createElement('div')
    own.textContent = 'Typed by the reader'
    const mine = renderHook(
      ({ content }) => {
        useRemoteRowText({ current: own }, BOOK, content)
      },
      { initialProps: { content: 'Typed by the reader' } },
    )
    mine.rerender({ content: 'Saved elsewhere' })
    expect(own.textContent).toBe('Typed by the reader')
  })
})

describe('a row drawn under another person’s node', () => {
  async function drawn(ancestors: string[], id: string) {
    const { useRowRemote, RemoteNodeContext } = await import('./useRowRemote.js')
    const { useRemoteUnder } = await import('../../hooks/useRemoteNode.js')
    // The list's reading fills the window's store, as `RemoteRows` does.
    renderHook(() => useRemoteUnder(LIST, LIST.id))
    await settle()
    const scope = { reference: LIST, depth: 1, ancestors }
    const wrapper = ({ children }: { children: ReactNode }) => <RemoteNodeContext.Provider value={scope}>{children}</RemoteNodeContext.Provider>
    const view = renderHook(() => useRowRemote(itemOf('A book', remoteRowId({ ...LIST, id })), { rows: false, task: false }), { wrapper })
    await settle()
    return view.result.current
  }

  it('reads its facts from the window, shows its note and stands a level down', async () => {
    const remote = await drawn([LIST.id], BOOK)
    expect(remote?.holds).toBe(true)
    expect(remote?.under).not.toBeNull()
    expect(remote?.parentId).toBe(BOOK)
    expect(remote?.depth).toBe(2)
    expect(heads).toBe(0)
  })

  it('says on hover that a cut text and a cut note hold only their first characters', async () => {
    const { cutHint } = await import('../../lib/remote-words.js')
    const remote = await drawn([LIST.id], CUT)
    expect(remote?.textTitle).toBe(cutHint(ROW_TEXT_MOST))
    const { container } = render(<>{remote?.under}</>)
    expect(container.querySelector('.remote-note')?.getAttribute('title')).toBe(cutHint(NOTE_MOST))
  })

  it('has no hover on a text or a note that fit', async () => {
    const remote = await drawn([LIST.id], BOOK)
    expect(remote?.textTitle).toBeUndefined()
    const { container } = render(<>{remote?.under}</>)
    expect(container.querySelector('.remote-note')?.getAttribute('title')).toBeNull()
  })

  it('holds nothing when the node is its own ancestor', async () => {
    const remote = await drawn([LIST.id], LIST.id)
    expect(remote).not.toBeNull()
    expect(remote?.holds).toBe(false)
    expect(remote?.under).toBeNull()
  })

  it('is nothing outside a list of another person’s rows', async () => {
    const { useRowRemote } = await import('./useRowRemote.js')
    const view = renderHook(() => useRowRemote(itemOf('A book', remoteRowId({ ...LIST, id: BOOK })), { rows: false, task: false }))
    await settle()
    expect(view.result.current).toBeNull()
  })
})
