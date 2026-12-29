// A key typed beside someone's node (docs/plans/network-2-links.md, section 8)
// writes the row as text of the reader’s own that mentions the node, once, and
// asks for the caret where the typing goes on.

import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { referenceAddress, type Block } from '@aleph/shared'
import { usePlacedNode } from './usePlacedNode.js'

const { updateBlock, bump, requestFocus } = vi.hoisted(() => ({
  updateBlock: vi.fn((blockId: string, content: string) => Promise.resolve({ id: blockId, content })),
  bump: vi.fn(),
  requestFocus: vi.fn(),
}))

vi.mock('../services/local-data-service.js', () => ({ localDataService: { updateBlock } }))
vi.mock('../contexts/DataVersion.js', () => ({ useDataVersion: () => ({ bump }) }))
vi.mock('../contexts/OutlinerContext.js', () => ({ useOutlinerContext: () => ({ requestFocus }) }))
vi.mock('../lib/held-keys.js', () => ({ typeHeldKeysInto: (_accepts: unknown, work: () => Promise<unknown>) => work() }))

const LINK = `[[${referenceAddress({ domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' })}][Walks]]`
const block: Block = { id: 'row', content: LINK, type: null, kind: null, createdAt: 0, updatedAt: 0 }

function show(first: string | null) {
  let placed: ReturnType<typeof usePlacedNode> | undefined
  function Row({ text }: { text: string | null }) {
    placed = usePlacedNode(block, text)
    return null
  }
  const view = render(<Row text={first} />)
  return {
    now: () => {
      if (placed === undefined) throw new Error('not drawn')
      return placed
    },
    draw: (text: string | null) => {
      view.rerender(<Row text={text} />)
    },
  }
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('a key typed beside someone’s node', () => {
  it.each([
    ['left', `S ${LINK}`, 1],
    ['right', `${LINK} S`, undefined],
  ] as const)('on its %s makes the row your own text that mentions the node, with the caret after the letter', async (side, content, at) => {
    const row = show('Walks')
    expect(row.now().placedText).toBe('Walks')
    // The second key comes before the editor stands: it writes nothing of its own.
    await act(async () => {
      await Promise.all([row.now().typeBesideNode('S', side), row.now().typeBesideNode('e', side)])
    })
    expect(updateBlock.mock.calls.map(([id, text]) => [id, text])).toEqual([['row', content]])
    expect(requestFocus).not.toHaveBeenCalled()
    row.draw(null)
    expect(requestFocus).toHaveBeenCalledExactlyOnceWith('row', at)
  })
})
