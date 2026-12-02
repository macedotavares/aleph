// EA15d part 4 (docs/plans/ea15d-waiting-screens.md, §4.2): a large write
// cancelled rolls back, and leaves no step: the history cursor moves only on
// a commit. An undo or a redo whose replay meets one stops there, and its
// step stays on the stack it was on.

import { LONG_WRITE_CANCELLED, type PasteReceipt } from '@aleph/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { historyStore } from './history-store.js'
import type { LocalDataService } from '../local-data-service.js'

interface Recorder {
  service: LocalDataService
  calls: Array<{ method: string; args: unknown[] }>
}

/** A service that answers every call with nothing, and records it. */
function recordingService(): Recorder {
  const calls: Recorder['calls'] = []
  const service = new Proxy({} as LocalDataService, {
    get(_, prop) {
      const method = String(prop)
      // The step's span for the activity log is no write it replays.
      if (method === 'recordActivityEvent') return () => Promise.resolve()
      return (...args: unknown[]) => {
        calls.push({ method, args })
        return Promise.resolve(method === 'redoPasteRows' ? PASTE_RECEIPT : undefined)
      }
    },
  })
  return { service, calls }
}

const PASTE_RECEIPT: PasteReceipt = { created: [{ blockId: 'copy', placementId: 'p-copy' }], placed: [], restored: [], replaced: null, tagBlocks: [] }

describe('a large write cancelled during an undo or a redo', () => {
  let recorder: Recorder

  beforeEach(() => {
    historyStore.clear()
    recorder = recordingService()
    historyStore.setRawService(recorder.service)
  })

  /** `method`'s next call refused as the main process refuses a cancelled write, through the IPC's own words. */
  const cancelNext = (method: string) => {
    const real = recorder.service
    let armed = true
    historyStore.setRawService(
      new Proxy({} as LocalDataService, {
        get(_, prop) {
          const fn: unknown = Reflect.get(real, prop)
          if (String(prop) !== method || !armed) return fn
          return (...args: unknown[]) => {
            armed = false
            recorder.calls.push({ method, args })
            return Promise.reject(new Error(`Error invoking remote method 'aleph:invoke': Error: ${LONG_WRITE_CANCELLED} — in ${method}()`))
          }
        },
      }),
    )
  }
  const calls = (method: string) => recorder.calls.filter((c) => c.method === method).length

  it('keeps an undo cancelled on the undo stack: the next undo replays it, and there is nothing to redo', async () => {
    historyStore.run({ kind: 'pasteRows', receipt: PASTE_RECEIPT })
    cancelNext('undoPasteRows')
    await historyStore.undo()
    expect(calls('undoPasteRows')).toBe(1)
    await historyStore.redo()
    expect(calls('redoPasteRows')).toBe(0)
    await historyStore.undo()
    expect(calls('undoPasteRows')).toBe(2)
    await historyStore.redo()
    expect(calls('redoPasteRows')).toBe(1)
  })

  it('keeps a redo cancelled on the redo stack: the next redo replays it, and the undo stack holds nothing new', async () => {
    historyStore.run({ kind: 'pasteRows', receipt: PASTE_RECEIPT })
    await historyStore.undo()
    cancelNext('redoPasteRows')
    await historyStore.redo()
    expect(calls('redoPasteRows')).toBe(1)
    await historyStore.undo()
    expect(calls('undoPasteRows')).toBe(1)
    await historyStore.redo()
    expect(calls('redoPasteRows')).toBe(2)
  })

  it("stops a step's replay at a tag put back on a run of rows, cancelled: the step stays to undo", async () => {
    historyStore.run({ kind: 'removeTag', blockId: 'r1', tag: 'proj' })
    historyStore.run({ kind: 'removeTag', blockId: 'r2', tag: 'proj' })
    await historyStore.batch('untag', () => {
      historyStore.run({ kind: 'removeTag', blockId: 'r3', tag: 'proj' })
      historyStore.run({ kind: 'removeTag', blockId: 'r4', tag: 'proj' })
    })
    cancelNext('putTagBackOnBlocks')
    await historyStore.undo()
    await historyStore.undo()
    // The second undo replayed the same step again: nothing moved.
    expect(recorder.calls.filter((c) => c.method === 'putTagBackOnBlocks').map((c) => (c.args[1] as Array<{ blockId: string }>).map((i) => i.blockId))).toEqual(
      [
        ['r4', 'r3'],
        ['r4', 'r3'],
      ],
    )
  })

  it('a refusal for another reason still skips the command, and the step travels on as before', async () => {
    historyStore.run({ kind: 'pasteRows', receipt: PASTE_RECEIPT })
    const real = recorder.service
    historyStore.setRawService(
      new Proxy({} as LocalDataService, {
        get(_, prop) {
          if (String(prop) === 'undoPasteRows') return () => Promise.reject(new Error('NotFound: copy'))
          return Reflect.get(real, prop) as unknown
        },
      }),
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await historyStore.undo()
    expect(warn).toHaveBeenCalled()
    historyStore.setRawService(real)
    await historyStore.redo()
    expect(calls('redoPasteRows')).toBe(1)
    warn.mockRestore()
  })
})
