// A field saved when it is left (`useSaveOnLeave`, backlog #2266): the window's
// hand-over and the leave after it save one edit once, an untouched field saves
// nothing, and a refusal typed back writes nothing.

import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { handOver } from '../lib/hand-over.js'
import { useSaveOnLeave } from './useSaveOnLeave.js'

function field(stored: string, answer?: unknown) {
  const save = vi.fn((_text: string) => Promise.resolve(answer))
  const hook = renderHook((props: { draft: string; stored: string }) => useSaveOnLeave({ ...props, save }), {
    initialProps: { draft: stored, stored },
  })
  const type = (draft: string, saved = stored) => {
    hook.rerender({ draft, stored: saved })
  }
  return { save, type, leave: (again?: boolean) => hook.result.current(again), unmount: hook.unmount }
}

const handedOver = () => act(() => handOver())

describe('useSaveOnLeave', () => {
  it('saves nothing for an untouched field, handed over or left', async () => {
    const { save, leave } = field('Harbour')
    await handedOver()
    expect(leave()).toBeNull()
    expect(save).not.toHaveBeenCalled()
  })

  it('hands over what is typed once, trimmed, and a leave after it saves nothing', async () => {
    const { save, type, leave } = field('Harbour')
    type(' Harbour studio ')
    await handedOver()
    expect(leave()).toBeNull()
    expect(save.mock.calls).toEqual([['Harbour studio']])
  })

  it('saves again when asked, and when the text is typed back to what was saved before', async () => {
    const { save, type, leave } = field('Harbour')
    type('Studio')
    await leave()
    await leave(true)
    type('Harbour')
    await leave()
    expect(save.mock.calls).toEqual([['Studio'], ['Studio'], ['Harbour']])
  })

  it('writes nothing for a refused text typed back to the saved one', async () => {
    const { save, type, leave } = field('Harbour', false)
    type('a@b')
    await leave()
    type('Harbour')
    await handedOver()
    expect(save.mock.calls).toEqual([['a@b']])
  })

  it('leaves the hand-over once it is gone', async () => {
    const { save, type, unmount } = field('Harbour')
    type('Studio')
    unmount()
    await handedOver()
    expect(save).not.toHaveBeenCalled()
  })
})
