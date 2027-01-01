// The undo and redo of a step whose move took a row out of a shared node (docs/plans/moved-out-row.md, section 6.8).
// The undo sends the move under the row's new ids with the take-out to take back first, and its redo sends the move
// as it was made, under the old ids, keeping what the main process answers for the next undo. Both ways hold: the
// replay at the key and the main process's. The Trash's Restore that took a row out goes back the same way. The main
// process is a stand-in that keeps what it was sent.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { present, type OutlineEditAnswer, type OutlineOp, type TakenOut } from '@aleph/shared'
import { recordingService, type Recorder } from '../../../test-support/recording-service.js'
import type { ReplayExtras } from './types.js'
import { historyStore } from './history-store.js'
import { resolveRow, takenBackLanded } from '../taken-out-rows.js'

// Bea moves "Book the ferry" out of Ana's Trip plan into her Notebook.
const TRIP = '0190c000-0000-7000-8000-000000000001'
const FERRY = '0190c000-0000-7000-8000-000000000002'
const NOTES = '0190c000-0000-7000-8000-000000000008'
const FERRY_OWN = '0190c000-0000-7000-8000-0000000000a2'

const TAKEN: TakenOut = {
  node: TRIP,
  root: [FERRY, FERRY_OWN],
  place: ['p-ferry', 'p-ferry-own'],
  blocks: [[FERRY, FERRY_OWN]],
  places: [['p-ferry', 'p-ferry-own']],
  others: [],
  unwrapped: null,
}
/** The redo's take-out, as the main process answers it again: the same ids, read afresh. */
const AGAIN: TakenOut = { ...TAKEN, blocks: [[FERRY, FERRY_OWN]] }

const MOVE = { kind: 'movePlacement' as const, placementId: 'p-ferry', oldParentId: TRIP, oldPos: 'a2', newParentId: NOTES, newPos: 'b0', blockId: FERRY }

let recorder: Recorder
/** What the stand-in answers a restore: by default, a row taken out under ids of its own. */
let restored: { joinedInto: null; takenOut?: TakenOut } = { joinedInto: null, takenOut: AGAIN }
const calls = (method: string) => recorder.calls.filter((c) => c.method === method)

beforeEach(() => {
  historyStore.clear()
  restored = { joinedInto: null, takenOut: AGAIN }
  recorder = recordingService((method) => {
    if (method === 'movePlacement') return { id: 'p-ferry-own', blockId: FERRY_OWN, parentId: NOTES, position: 'b0', takenOut: AGAIN }
    if (method === 'restoreBlock') return restored
    if (method === 'restoreFromTrash') return { joinedInto: null, relinked: null, from: { holderId: 'row', fieldId: 'field', key: null }, takenOut: AGAIN }
    return undefined
  })
  historyStore.setRawService(recorder.service)
})

afterEach(() => {
  historyStore.setReplayAtKey(() => false)
  takenBackLanded(TAKEN)
})

describe('a move made at the key that took its row out', () => {
  let sent: Array<{ ops: OutlineOp[]; extras: ReplayExtras | undefined }>

  beforeEach(() => {
    sent = []
    historyStore.setReplayAtKey((ops, _rows, _primary, _refused, extras) => {
      sent.push({ ops, extras })
      return true
    })
  })

  it('undoes under the new ids, the take-out taken back first, and redoes under the old ones, keeping the answer', async () => {
    const step = present(historyStore.recordStep('shift-tab', [{ ...MOVE, fill: 'tok', takenOut: TAKEN }], FERRY))
    step.rows = new Map()
    await historyStore.undo()
    expect(sent.at(-1)?.ops).toEqual([
      {
        kind: 'move',
        placementId: 'p-ferry-own',
        blockId: FERRY_OWN,
        from: { parentId: NOTES, position: 'b0' },
        to: { parentId: TRIP, position: 'a2' },
        unfill: 'tok',
        takeBack: TAKEN,
      },
    ])
    present(sent.at(-1)?.extras?.answered)({ receipts: [null] })
    // The rows have their old ids again: a save of the old id goes to it.
    expect(resolveRow(FERRY)).toBe(FERRY)

    await historyStore.redo()
    expect(sent.at(-1)?.ops).toEqual([
      { kind: 'move', placementId: 'p-ferry', blockId: FERRY, from: { parentId: TRIP, position: 'a2' }, to: { parentId: NOTES, position: 'b0' }, fill: 'tok' },
    ])
    const answer: OutlineEditAnswer = { receipts: [AGAIN] }
    present(sent.at(-1)?.extras?.answered)(answer)
    expect(step.commands[0]).toMatchObject({ takenOut: AGAIN })
    expect(resolveRow(FERRY)).toBe(FERRY_OWN)
  })

  it('forgets the take-out when the redo answers none', async () => {
    const step = present(historyStore.recordStep('shift-tab', [{ ...MOVE, takenOut: TAKEN }], FERRY))
    step.rows = new Map()
    await historyStore.undo()
    await historyStore.redo()
    present(sent.at(-1)?.extras?.answered)({ receipts: [null] })
    expect(step.commands[0]).not.toHaveProperty('takenOut')
  })
})

describe('a move that took its row out, replayed the main process’s way', () => {
  it('undoes under the new ids with the take-out to take back, and redoes under the old ones, keeping the answer', async () => {
    // As `recordMovePlacement` records it, with no block.
    historyStore.run({ kind: 'movePlacement', placementId: 'p-ferry', oldParentId: TRIP, oldPos: 'a2', newParentId: NOTES, newPos: 'b0', takenOut: TAKEN })
    await historyStore.undo()
    expect(calls('movePlacement').at(-1)?.args).toEqual(['p-ferry-own', TRIP, 'a2', false, false, {}, true, TAKEN])
    await historyStore.redo()
    expect(calls('movePlacement').at(-1)?.args).toEqual(['p-ferry', NOTES, 'b0', false, false, {}, true])
    recorder.calls.length = 0
    await historyStore.undo()
    // The answer's take-out is what the next undo takes back.
    expect(calls('movePlacement').at(-1)?.args[7]).toBe(AGAIN)
  })
})

describe('a Restore that brought a row back under ids of its own', () => {
  it('goes back to the Trash under its old id, the take-out taken back first, and its redo keeps the new answer', async () => {
    historyStore.run({ kind: 'restoreFromTrash', blockId: FERRY, takenOut: TAKEN })
    await historyStore.undo()
    expect(calls('trashBlock').at(-1)?.args).toEqual([FERRY, TAKEN])
    await historyStore.redo()
    expect(calls('restoreBlock').at(-1)?.args).toEqual([FERRY])
    await historyStore.undo()
    expect(calls('trashBlock').at(-1)?.args).toEqual([FERRY, AGAIN])
  })

  it('with the row and field a value’s entry left, takes them out again with the take-out', async () => {
    const from = { holderId: 'row', fieldId: 'field', key: null }
    historyStore.run({ kind: 'restoreFromTrash', blockId: FERRY, from, takenOut: TAKEN })
    await historyStore.undo()
    expect(calls('unrestoreFromTrash').at(-1)?.args).toEqual([{ blockId: FERRY, relinked: null, from }, TAKEN])
    await historyStore.redo()
    await historyStore.undo()
    expect(calls('unrestoreFromTrash').at(-1)?.args).toEqual([{ blockId: FERRY, relinked: null, from }, AGAIN])
  })
})

// Bea deleted "Book the ferry" from Trip plan, and Ana deleted the row above it since: the delete's undo restores the
// row with its place in the node gone, so it comes back in Bea's Library under ids of its own.
describe('a delete whose undo brought the row back under ids of its own', () => {
  it('keeps the take-out, and its redo trashes the row under its new id with the take-out, so undo and redo repeat', async () => {
    const del = { kind: 'trashBlock' as const, blockId: FERRY }
    historyStore.run(del, FERRY)
    await historyStore.undo()
    expect(calls('restoreBlock').at(-1)?.args).toEqual([FERRY])
    expect(del).toMatchObject({ takenOut: AGAIN })
    expect(resolveRow(FERRY)).toBe(FERRY_OWN)

    await historyStore.redo()
    expect(calls('trashBlock').at(-1)?.args).toEqual([FERRY_OWN, AGAIN])
    expect(del).not.toHaveProperty('takenOut')
    expect(resolveRow(FERRY)).toBe(FERRY)

    await historyStore.undo()
    await historyStore.redo()
    expect(calls('restoreBlock')).toHaveLength(2)
    expect(calls('trashBlock').at(-1)?.args).toEqual([FERRY_OWN, AGAIN])
  })

  it('redoes under the old id when its undo took nothing out', async () => {
    restored = { joinedInto: null }
    historyStore.run({ kind: 'trashBlock', blockId: FERRY }, FERRY)
    await historyStore.undo()
    await historyStore.redo()
    expect(calls('trashBlock').at(-1)?.args).toEqual([FERRY])
  })
})
