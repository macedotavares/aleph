// What an Alt+click peek can point at.
//
// A portal resolves its target by walking to the linked block's parent and
// finding the block among that parent's children. Anything it could not find
// that way was reported as `missing`, and `PortalView` closes itself on
// `missing` — so peeking at such a block opened a panel and shut it again in
// the same breath, with no way to read what the link pointed at.
//
// The blocks it could not find are not broken links. A block used as somebody's
// property value has no placement anywhere, and in a workspace those
// outnumber the blocks with no place at all by far. Both now render.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { usePortalTarget } from './usePortalTarget.js'
import type { ReactNode } from 'react'
import { present } from '@aleph/shared'

const blocks = new Map<string, { id: string; content: string; createdAt: number }>()
const ancestorsOf = new Map<string, string[]>()
const childrenOf = new Map<string | null, string[]>()
let getBlockThrows = false

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: vi.fn(async (id: string) => {
      if (getBlockThrows) throw new Error('not found')
      const b = blocks.get(id)
      if (!b) throw new Error('not found')
      return { ...b, type: null, kind: null, updatedAt: 0 }
    }),
    getBlockAncestors: vi.fn(async (id: string) => ancestorsOf.get(id) ?? []),
    getChildren: vi.fn(async (parentId: string | null) =>
      (childrenOf.get(parentId) ?? []).map(id => ({
        block: { ...present(blocks.get(id)), type: null, kind: null, updatedAt: 0 },
        placement: {
          id: `pl-${id}`,
          blockId: id,
          parentId,
          position: 'a0',
          createdAt: 0,
        },
        placementCount: 1,
        referenceCount: 1,
      })),
    ),
  },
}))

const wrap = ({ children }: { children: ReactNode }) => (
  <DataVersionProvider>{children}</DataVersionProvider>
)

function block(id: string, content: string): void {
  blocks.set(id, { id, content, createdAt: 1234 })
}

describe('usePortalTarget', () => {
  beforeEach(() => {
    blocks.clear()
    ancestorsOf.clear()
    childrenOf.clear()
    getBlockThrows = false
  })

  it('resolves a normally placed block to its real placement', async () => {
    block('parent', 'Parent')
    block('target', 'Monsaraz')
    ancestorsOf.set('target', ['root', 'parent'])
    childrenOf.set('parent', ['target'])

    const { result } = renderHook(() => usePortalTarget('target'), { wrapper: wrap })
    await waitFor(() => { expect(result.current.status).toBe('ready') })
    if (result.current.status !== 'ready') throw new Error('unreachable')
    expect(result.current.target.item.placement.id).toBe('pl-target')
    expect(result.current.target.item.placement.id).not.toMatch(/^unplaced:/)
    expect(result.current.target.parentBlockId).toBe('parent')
  })

  it('still opens on a block that has no placement at all', async () => {
    // The reported bug: this used to resolve `missing`, and the panel closed
    // itself the moment it appeared.
    block('target', 'dana okafor d')
    ancestorsOf.set('target', [])
    childrenOf.set(null, [])

    const { result } = renderHook(() => usePortalTarget('target'), { wrapper: wrap })
    await waitFor(() => { expect(result.current.status).toBe('ready') })
    if (result.current.status !== 'ready') throw new Error('unreachable')
    expect(result.current.target.item.block.content).toBe('dana okafor d')
    expect(result.current.target.item.placement.id).toMatch(/^unplaced:/)
  })

  it('gives the stand-in placement an id that cannot collide with a real one', async () => {
    block('target', 'a property value')
    ancestorsOf.set('target', [])
    childrenOf.set(null, [])

    const { result } = renderHook(() => usePortalTarget('target'), { wrapper: wrap })
    await waitFor(() => { expect(result.current.status).toBe('ready') })
    if (result.current.status !== 'ready') throw new Error('unreachable')
    const { placement } = result.current.target.item
    expect(placement.id).toBe('unplaced:target')
    expect(placement.blockId).toBe('target')
    // Zero renderings, so the reference badge stays hidden rather than
    // claiming this peek is one of them.
    expect(result.current.target.item.placementCount).toBe(0)
  })

  it('keeps the stand-in id stable, so state keyed on it survives a refetch', async () => {
    block('target', 'stable')
    ancestorsOf.set('target', [])
    childrenOf.set(null, [])

    const { result, rerender } = renderHook(() => usePortalTarget('target'), { wrapper: wrap })
    const current = () => result.current
    await waitFor(() => { expect(result.current.status).toBe('ready') })
    if (result.current.status !== 'ready') throw new Error('unreachable')
    const first = result.current.target.item.placement.id
    rerender()
    await waitFor(() => { expect(result.current.status).toBe('ready') })
    const again = current()
    if (again.status !== 'ready') throw new Error('unreachable')
    expect(again.target.item.placement.id).toBe(first)
  })

  it('still reports a genuinely unreachable block as missing', async () => {
    // A trashed or deleted target must keep closing the portal — that path is
    // the self-heal for a dangling link and is not what this change touches.
    getBlockThrows = true
    const { result } = renderHook(() => usePortalTarget('gone'), { wrapper: wrap })
    await waitFor(() => { expect(result.current.status).toBe('missing') })
  })
})
