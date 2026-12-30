// A delete the main process refuses in a shared node (backlog #2229): the
// hook answers `refused` and rings its surface, the toast says why, and
// nothing is thrown past it. The refusal is worded as the main process sends
// it, with the call it was made by after the words (`ipc/failure.ts`).

import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHARED_NODE_STAYS, SHARED_NOT_YET, SHARED_VIEW_ONLY } from '@aleph/shared'
import { ringIfRefused, toastSharedLock } from '../lib/shared-lock.js'
import { currentToast, dismissToast } from '../lib/toast.js'
import { useDeleteRendering, type RenderingToDelete } from './useDeleteRendering.js'

afterEach(() => {
  vi.unstubAllGlobals()
  const shown = currentToast()
  if (shown) dismissToast(shown.id)
})

/** A refusal as it reaches the window from the main process. */
const refusal = (words: string, channel = 'delete_rendering'): Error =>
  new Error(`Error invoking remote method 'aleph:invoke': Error: InvalidInput: ${words} — in ${channel}(placementId="p-trip")`)

const TRIP: RenderingToDelete = {
  blockId: 'trip',
  content: 'Trip plan',
  placement: { id: 'p-trip', blockId: 'trip', parentId: 'notebook', position: 'a0', isReference: false, createdAt: 0 },
  parentBlockId: 'notebook',
  parentPlacementId: null,
  grandparentBlockId: null,
}

describe('a refusal of a shared node, as the main process words it', () => {
  it.each([SHARED_NODE_STAYS, SHARED_NOT_YET, SHARED_VIEW_ONLY])('shows its words as the toast: %s', (words) => {
    expect(toastSharedLock(refusal(words))).toBe(true)
    expect(currentToast()?.text).toBe(words)
  })

  it('leaves another failure of the same call alone', () => {
    expect(
      toastSharedLock(new Error('Error invoking remote method \'aleph:invoke\': Error: NotFound: p-trip — in delete_rendering(placementId="p-trip")')),
    ).toBe(false)
    expect(currentToast()).toBeNull()
  })
})

describe('a selection’s delete that holds a shared node', () => {
  it('rings the row it is given and says why, and throws nothing', async () => {
    const row = document.createElement('div')
    row.className = 'outline-item-row'
    await expect(ringIfRefused(Promise.reject(refusal(SHARED_NODE_STAYS, 'delete_renderings')), () => row)).resolves.toBeUndefined()
    expect(row.hasAttribute('data-bell')).toBe(true)
    expect(currentToast()?.text).toBe(SHARED_NODE_STAYS)
  })

  it('throws any other failure on, and rings nothing', async () => {
    const row = document.createElement('div')
    row.className = 'outline-item-row'
    await expect(ringIfRefused(Promise.reject(new Error('NotFound: p-trip')), () => row)).rejects.toThrow('NotFound')
    expect(row.hasAttribute('data-bell')).toBe(false)
  })
})

describe('a delete of a shared node', () => {
  it('answers refused, with the toast saying why, and throws nothing', async () => {
    vi.stubGlobal('aleph', { invoke: () => Promise.reject(refusal(SHARED_NODE_STAYS)), onSharingChanged: () => () => {} })
    const onDeleted = vi.fn()
    const ring = vi.fn()
    const { result } = renderHook(() => useDeleteRendering(onDeleted, ring))
    await expect(result.current.deleteRendering(TRIP)).resolves.toBe('refused')
    expect(ring).toHaveBeenCalledTimes(1)
    expect(currentToast()?.text).toBe(
      'A shared node can’t be deleted here. Its owner deletes it on its own, which stops sharing it. Someone it’s shared with leaves it: Share… in its menu, then Leave….',
    )
    expect(onDeleted).not.toHaveBeenCalled()
  })

  it('still throws a failure that is no refusal of a shared node', async () => {
    vi.stubGlobal('aleph', { invoke: () => Promise.reject(new Error('NotFound: p-trip — in delete_rendering(placementId="p-trip")')) })
    const { result } = renderHook(() => useDeleteRendering())
    await expect(result.current.deleteRendering(TRIP)).rejects.toThrow('NotFound')
    expect(currentToast()).toBeNull()
  })
})
