// The window's one hand-over (backlog #2248): every editor that saves after a
// pause sends what waits, and the hand-over ends once the writes are answered.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSaveOnUnmount } from '../hooks/useSaveOnUnmount.js'
import { handOver, joinHandOver } from './hand-over.js'
import { invoke } from './ipc.js'

const leave: Array<() => void> = []
const join = (send: () => Promise<unknown> | null) => leave.push(joinHandOver(send))
/** The writes asked of the main process, each answered by hand. */
let writes: Array<{ channel: string; answer: () => void }> = []
const written = () => writes.map((w) => w.channel)
const turn = () => new Promise((resolve) => setTimeout(resolve, 5))

beforeEach(() => {
  writes = []
  vi.stubGlobal('aleph', {
    invoke: (channel: string) =>
      new Promise<void>((resolve) => {
        writes.push({ channel, answer: resolve })
      }),
  })
})
afterEach(() => {
  for (const off of leave.splice(0)) off()
  vi.unstubAllGlobals()
})

describe('handOver', () => {
  it('ends with nothing waiting', async () => {
    join(() => null)
    await handOver()
    expect(written()).toEqual([])
  })

  it('ends once a write is answered, and the write that answer sets off', async () => {
    let waiting = true
    join(() => {
      if (!waiting) return null
      waiting = false
      // The second write is no part of the promise: only the open call says it is there.
      void invoke('make_row').then(() => invoke('update_block'))
      return Promise.resolve()
    })
    let done = false
    const over = handOver().then(() => {
      done = true
    })
    await turn()
    writes[0]?.answer()
    await turn()
    expect(written()).toEqual(['make_row', 'update_block'])
    expect(done).toBe(false)
    writes[1]?.answer()
    await over
  })

  it('asks again after the writes, for an editor whose text waits in another', async () => {
    const sent: string[] = []
    const waiting = new Set(['row'])
    join(() => {
      if (!waiting.delete('draft')) return null
      sent.push('draft')
      return Promise.resolve()
    })
    join(() => {
      if (!waiting.delete('row')) return null
      sent.push('row')
      waiting.add('draft')
      return Promise.resolve()
    })
    await handOver()
    expect(sent).toEqual(['row', 'draft'])
  })

  it('keeps no text back for an editor that fails', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    let waiting = true
    const sent = vi.fn(() => {
      if (!waiting) return null
      waiting = false
      return Promise.reject(new Error('refused'))
    })
    join(() => {
      throw new Error('gone')
    })
    join(sent)
    await handOver()
    expect(sent).toHaveBeenCalledTimes(2)
    said.mockRestore()
  })
})

describe('the row and title editors', () => {
  it('send the text that waits for its timer once, and settle the labels', async () => {
    const saveTimer = { current: setTimeout(() => {}, 60_000) as ReturnType<typeof setTimeout> | null }
    const pendingSave = { current: 'Water the beans' as string | null }
    const save = vi.fn(() => Promise.resolve())
    const settleLabels = vi.fn()
    const { unmount } = renderHook(() => {
      useSaveOnUnmount('garden', { saveTimer, pendingSave, save, settleLabels })
    })
    await handOver()
    expect(save.mock.calls).toEqual([['Water the beans']])
    expect(saveTimer.current).toBeNull()
    expect(settleLabels).toHaveBeenCalled()
    unmount()
    await handOver()
    expect(save).toHaveBeenCalledOnce()
  })
})
