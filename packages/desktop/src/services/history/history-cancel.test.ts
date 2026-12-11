// EA15d part 4 (docs/plans/ea15d-waiting-screens.md, §4.2): a large write
// cancelled rolls back, and leaves no step: the history cursor moves only on
// a commit. An undo or a redo whose replay meets one stops there, puts back
// what the step applied before it (backlog #1243), and its step stays on the
// stack it was on.

import { LONG_WRITE_CANCELLED, type PasteReceipt } from '@aleph/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { historyStore } from './history-store.js'
import { recordingService, type Recorder } from '../../../test-support/recording-service.js'
import type { LocalDataService } from '../local-data-service.js'

const PASTE_RECEIPT: PasteReceipt = { created: [{ blockId: 'copy', placementId: 'p-copy' }], placed: [], restored: [], replaced: null, tagBlocks: [] }

describe('a large write cancelled during an undo or a redo', () => {
  let recorder: Recorder

  beforeEach(() => {
    historyStore.clear()
    recorder = recordingService((method) => (method === 'redoPasteRows' ? PASTE_RECEIPT : undefined))
    historyStore.setRawService(recorder.service)
  })

  /**
   * Each named call refused once, in the order given: a cancel as the main
   * process refuses a cancelled write, through the IPC's own words, or a stale
   * target. `args` picks which call of the method.
   */
  interface Refusal {
    method: string
    as?: 'cancel' | 'stale'
    args?: (args: unknown[]) => boolean
  }
  const refuse = (...refusals: Refusal[]) => {
    const real = recorder.service
    const left = [...refusals]
    historyStore.setRawService(
      new Proxy({} as LocalDataService, {
        get(_, prop) {
          const fn: unknown = Reflect.get(real, prop)
          const method = String(prop)
          if (!left.some((r) => r.method === method)) return fn
          return (...args: unknown[]) => {
            const at = left.findIndex((r) => r.method === method && (r.args?.(args) ?? true))
            if (at === -1) return (fn as (...a: unknown[]) => unknown)(...args)
            const [r] = left.splice(at, 1)
            recorder.calls.push({ method, args })
            if (r?.as === 'stale') return Promise.reject(new Error(`NotFound: ${method}`))
            return Promise.reject(new Error(`Error invoking remote method 'aleph:invoke': Error: ${LONG_WRITE_CANCELLED} — in ${method}()`))
          }
        },
      }),
    )
  }
  /** `method`'s next call refused as a cancelled write. */
  const cancelNext = (method: string) => {
    refuse({ method })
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

  // Backlog #1243 (docs/plans/undo-cancel-whole-step.md): a step's units
  // already applied when the cancel came are put back, replayed the other
  // way, so the step undoes all of itself or none.
  describe('puts back what the step applied before the cancel', () => {
    /** A step of three units: a field bound to a tag, a second, then the tag taken off two rows. */
    const step = () =>
      historyStore.batch('untag', () => {
        historyStore.run({ kind: 'addTagProperty', tag: 'proj', propertyId: 'f1' })
        historyStore.run({ kind: 'addTagProperty', tag: 'proj', propertyId: 'f2' })
        historyStore.run({ kind: 'removeTag', blockId: 'r3', tag: 'proj' })
        historyStore.run({ kind: 'removeTag', blockId: 'r4', tag: 'proj' })
      })
    const order = () => recorder.calls.map((c) => `${c.method}(${JSON.stringify(c.args)})`)
    const tagBack = 'putTagBackOnBlocks(["proj",[{"blockId":"r4"},{"blockId":"r3"}]])'
    const tagOff = 'removeTagFromBlocks(["proj",["r3","r4"]])'

    it('an undo cancelled at its third unit redoes the two before it, and the step stays to undo', async () => {
      await step()
      refuse({ method: 'removeTagProperty', args: (a) => a[1] === 'f1' })
      await historyStore.undo()
      expect(order()).toEqual([tagBack, 'removeTagProperty(["proj","f2"])', 'removeTagProperty(["proj","f1"])', 'addTagProperty(["proj","f2"])', tagOff])
      recorder.calls.length = 0
      await historyStore.redo()
      expect(recorder.calls).toEqual([])
      await historyStore.undo()
      expect(order()).toEqual([tagBack, 'removeTagProperty(["proj","f2"])', 'removeTagProperty(["proj","f1"])'])
    })

    it('a redo cancelled at its last unit undoes the two before it, and the step stays to redo', async () => {
      await step()
      await historyStore.undo()
      recorder.calls.length = 0
      cancelNext('removeTagFromBlocks')
      await historyStore.redo()
      expect(order()).toEqual([
        'addTagProperty(["proj","f1"])',
        'addTagProperty(["proj","f2"])',
        tagOff,
        'removeTagProperty(["proj","f2"])',
        'removeTagProperty(["proj","f1"])',
      ])
      recorder.calls.length = 0
      await historyStore.undo()
      expect(recorder.calls).toEqual([])
      await historyStore.redo()
      expect(order()).toEqual(['addTagProperty(["proj","f1"])', 'addTagProperty(["proj","f2"])', tagOff])
    })

    it('a cancel while putting back runs that unit again: a second press leaves no half step either', async () => {
      await step()
      refuse({ method: 'removeTagProperty', args: (a) => a[1] === 'f1' }, { method: 'removeTagFromBlocks' })
      await historyStore.undo()
      expect(order().slice(3)).toEqual(['addTagProperty(["proj","f2"])', tagOff, tagOff])
    })

    it('a unit skipped on the way is not put back', async () => {
      await step()
      refuse({ method: 'putTagBackOnBlocks', as: 'stale' }, { method: 'removeTagProperty', args: (a) => a[1] === 'f1' })
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      await historyStore.undo()
      warn.mockRestore()
      expect(order()).toEqual([tagBack, 'removeTagProperty(["proj","f2"])', 'removeTagProperty(["proj","f1"])', 'addTagProperty(["proj","f2"])'])
    })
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
