// Leaving the hoisted title cuts a version of the history, as leaving a row
// does. A cut that fails says so in the console, as the row's and the note's
// do (CH3 step 1, aleph/catch-explains): before, the title's went unseen.
// A title that links to another person's node holds its head while it shows
// (docs/plans/n5-remote-nodes.md, D29).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { useRef } from 'react'
import type { Block, RemoteHead, RemoteReference } from '@aleph/shared'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { headsSnapshot, holdsHead } from '../lib/remote-nodes.js'
import { useTitleEditor } from './useTitleEditor.js'

const { historyCut, remoteHead } = vi.hoisted(() => ({
  historyCut: vi.fn<() => Promise<void>>(),
  remoteHead: vi.fn<(reference: RemoteReference) => Promise<RemoteHead>>(),
}))

vi.mock('../services/published-data-service.js', () => ({
  publishedDataService: {
    remoteView: () => ({ on: true, instances: {} }),
    subscribeRemote: () => () => {},
    onRemoteChanged: () => () => {},
    remoteHead,
  },
}))

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { getBlock: vi.fn(() => Promise.resolve(null)), isBlockTrashed: vi.fn(() => Promise.resolve(false)) },
  rawLocalDataService: {
    historyCut,
    updateBlock: vi.fn((blockId: string, content: string) => Promise.resolve({ id: blockId, content })),
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
  historyCut.mockReset()
})

/** The title's editor mounted on a div; its blur and its unmount handed back. */
function mount(block: Block | null = null): { blur: () => void; unmount: () => void } {
  const api = { blur: () => {}, unmount: () => {} }
  function Title() {
    const ref = useRef<HTMLDivElement>(null)
    const editor = useTitleEditor({
      ref,
      blockId: 'title-block',
      block,
      isTagTitle: false,
      tagMenu: {
        tagQuery: null,
        setTagQuery: () => {},
        setTagWordStart: () => {},
        tagAnchorRef: { current: -1 },
        tagResults: [],
        selectedTagIndex: 0,
        closeTag: () => {},
        menuKey: () => false,
      },
      taskPrefixRef: { current: null },
      addTag: () => Promise.resolve(null),
      promptRequired: () => {},
    })
    api.blur = editor.handleBlur
    return <div ref={ref} contentEditable suppressContentEditableWarning />
  }
  const view = render(
    <DataVersionProvider>
      <Title />
    </DataVersionProvider>,
  )
  api.unmount = view.unmount
  return api
}

describe('leaving the title', () => {
  it('a history cut that fails is logged', async () => {
    const failure = new Error('the history is closed')
    historyCut.mockRejectedValue(failure)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const title = mount()
    await act(async () => {
      title.blur()
      await Promise.resolve()
    })
    expect(historyCut).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledWith('[history] cutting a version failed', failure)
  })
})

describe('a title that links to another person’s node', () => {
  it('holds the node’s head while it shows, and lets go as it leaves', async () => {
    const reference: RemoteReference = { domain: 'pub.example.org', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }
    remoteHead.mockResolvedValue({ reference, state: 'shown', row: null, name: 'Books of 2026', author: null, readAt: 1 })
    const content = `[[https://${reference.domain}/@${reference.author}/${reference.id}][Reading list]] for the summer`
    const title = mount({ id: 'title-block', content, kind: null } as Block)
    await act(() => new Promise<void>((done) => setTimeout(done, 0)))

    expect(remoteHead).toHaveBeenCalledExactlyOnceWith(reference)
    expect(headsSnapshot().map((head) => head.name)).toEqual(['Books of 2026'])
    title.unmount()
    expect(holdsHead(reference)).toBe(false)
    expect(headsSnapshot()).toEqual([])
  })
})
