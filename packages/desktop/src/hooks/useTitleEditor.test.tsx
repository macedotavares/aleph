// Leaving the hoisted title cuts a version of the history, as leaving a row
// does. A cut that fails says so in the console, as the row's and the note's
// do (CH3 step 1, aleph/catch-explains): before, the title's went unseen.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { useRef } from 'react'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { useTitleEditor } from './useTitleEditor.js'

const { historyCut } = vi.hoisted(() => ({ historyCut: vi.fn<() => Promise<void>>() }))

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

/** The title's editor mounted on a div; its blur handed back. */
function mount(): { blur: () => void } {
  const api = { blur: () => {} }
  function Title() {
    const ref = useRef<HTMLDivElement>(null)
    const editor = useTitleEditor({
      ref,
      blockId: 'title-block',
      block: null,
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
  render(
    <DataVersionProvider>
      <Title />
    </DataVersionProvider>,
  )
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
