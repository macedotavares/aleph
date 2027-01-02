// A row gesture at the key with the real undo history behind it (test audit
// RB10, what step 12's cases left to a spy): a refused edit leaves no undo
// step, so the next undo takes the step before it; an edit's undo and redo
// replay at the key, landed and sent; and an undo or a redo the main process
// refuses goes back on its stack, to be tried again. The main process is a
// stand-in that answers or refuses, and the landing a spy bridge.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BlockWithPlacement, OutlineEdit, OutlineOp, TakenOut } from '@aleph/shared'
import { recordingService, type Recorder } from '../../test-support/recording-service.js'
import { blockRow } from '../../test-support/block-rows.js'
import { setBumpBridge, type LandingBridge } from './data-version-bridge.js'
import { historyStore } from './history/history-store.js'
import { editAtKey } from './outline-edit.js'
import { resolveRow, takenBackLanded } from './taken-out-rows.js'

const mocks = vi.hoisted(() => ({ apply: vi.fn(), bell: vi.fn() }))
vi.mock('./local-data-service.js', () => ({ rawLocalDataService: { applyOutlineEdit: mocks.apply } }))
vi.mock('../lib/row-bell.js', () => ({ ringRowBell: mocks.bell }))

const tab: OutlineOp = { kind: 'move', placementId: 'p-a', blockId: 'a', from: { parentId: 'home', position: 'a1' }, to: { parentId: 'b', position: 'a0' } }
const swap: OutlineOp = {
  kind: 'move',
  placementId: 'p-c',
  blockId: 'c',
  from: { parentId: 'home', position: 'a2' },
  to: { parentId: 'home', position: 'a05' },
}

let bridge: LandingBridge & { landEdit: ReturnType<typeof vi.fn>; settleEdit: ReturnType<typeof vi.fn>; editRows: ReturnType<typeof vi.fn> }

/** Each edit the stand-in main process was sent, as its ops. */
const sent = (): OutlineOp[][] => mocks.apply.mock.calls.map((call) => (call[0] as OutlineEdit).ops)
/** Each edit the window landed, as its ops. */
const landed = (): OutlineOp[][] => bridge.landEdit.mock.calls.map((call) => call[0] as OutlineOp[])
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  bridge = {
    bump: vi.fn<LandingBridge['bump']>(),
    hear: vi.fn<LandingBridge['hear']>(),
    notify: vi.fn<LandingBridge['notify']>(),
    landEdit: vi.fn(() => 7),
    settleEdit: vi.fn<LandingBridge['settleEdit']>(),
    editRows: vi.fn((): ReadonlyMap<string, BlockWithPlacement> | undefined => undefined),
    shownList: () => undefined,
  }
  setBumpBridge(bridge)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
    run()
    return 1
  })
  mocks.apply.mockReset()
  mocks.bell.mockReset()
  mocks.apply.mockResolvedValue({ receipts: [] })
  historyStore.clear()
})

afterEach(() => {
  setBumpBridge(null)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a gesture at the key the main process refuses', () => {
  it('leaves no undo step: the next undo takes the step before it', async () => {
    editAtKey({ label: 'move-up', edit: { ops: [swap] }, primaryBlockId: 'c' })
    await flush()
    mocks.apply.mockRejectedValueOnce(new Error('a row is not where the window found it'))
    editAtKey({ label: 'tab-indent', edit: { ops: [tab] }, primaryBlockId: 'a' })
    await flush()
    expect(bridge.settleEdit).toHaveBeenLastCalledWith(7, false)
    expect(mocks.bell).toHaveBeenCalledOnce()
    await historyStore.undo()
    expect(landed()).toHaveLength(3)
    expect(sent().at(-1)).toMatchObject([
      { kind: 'move', placementId: 'p-c', from: { parentId: 'home', position: 'a05' }, to: { parentId: 'home', position: 'a2' } },
    ])
  })

  it('alone, leaves nothing to undo: the undo lands and sends nothing, and rings', async () => {
    mocks.apply.mockRejectedValueOnce(new Error('refused'))
    editAtKey({ label: 'tab-indent', edit: { ops: [tab] }, primaryBlockId: 'a' })
    await flush()
    await historyStore.undo()
    expect(landed()).toHaveLength(1)
    expect(sent()).toHaveLength(1)
    expect(mocks.bell).toHaveBeenCalledTimes(2)
    expect(historyStore.hasRedo()).toBe(false)
  })
})

describe('an edit made at the key, undone and redone', () => {
  it('replays its undo and its redo at the key, landed and sent, with the fill its move named', async () => {
    editAtKey({ label: 'tab-indent', edit: { ops: [tab] }, primaryBlockId: 'a' })
    await flush()
    const first = sent()[0]?.[0]
    const fill = first?.kind === 'move' ? first.fill : undefined
    expect(fill).toBeTypeOf('string')
    await historyStore.undo()
    const back = { kind: 'move', placementId: 'p-a', from: { parentId: 'b', position: 'a0' }, to: { parentId: 'home', position: 'a1' }, unfill: fill }
    expect(landed().at(-1)).toMatchObject([back])
    expect(sent().at(-1)).toMatchObject([back])
    expect(historyStore.hasRedo()).toBe(true)
    await flush()
    await historyStore.redo()
    expect(sent().at(-1)).toMatchObject([{ ...tab, fill }])
    expect(historyStore.hasRedo()).toBe(false)
  })

  it('puts an undo the main process refuses back on the undo stack, to be tried again', async () => {
    editAtKey({ label: 'tab-indent', edit: { ops: [tab] }, primaryBlockId: 'a' })
    await flush()
    mocks.apply.mockRejectedValueOnce(new Error('refused'))
    await historyStore.undo()
    await flush()
    expect(historyStore.hasRedo()).toBe(false)
    await historyStore.undo()
    expect(sent()).toHaveLength(3)
    expect(sent()[2]).toEqual(sent()[1])
  })

  it('puts a redo the main process refuses back on the redo stack, to be tried again', async () => {
    editAtKey({ label: 'tab-indent', edit: { ops: [tab] }, primaryBlockId: 'a' })
    await flush()
    await historyStore.undo()
    await flush()
    mocks.apply.mockRejectedValueOnce(new Error('refused'))
    await historyStore.redo()
    await flush()
    expect(historyStore.hasRedo()).toBe(true)
    await historyStore.redo()
    expect(sent()).toHaveLength(4)
    expect(sent()[3]).toEqual(sent()[2])
  })
})

// Bea's Shift+Tab took "Book the ferry" out of Ana's Trip plan under ids of its own (docs/plans/moved-out-row.md). A
// minute later Ana restored the row into the node, so the main process refuses Bea's undo.
describe('an undo of a move that took its row out of a shared node, refused', () => {
  const FERRY = '0190c000-0000-7000-8000-000000000002'
  const FERRY_OWN = '0190c000-0000-7000-8000-0000000000a2'
  const out: OutlineOp = {
    kind: 'move',
    placementId: 'p-ferry',
    blockId: FERRY,
    from: { parentId: 'trip', position: 'a2' },
    to: { parentId: 'notes', position: 'b0' },
  }
  const taken: TakenOut = {
    node: 'trip',
    root: [FERRY, FERRY_OWN],
    place: ['p-ferry', 'p-ferry-own'],
    blocks: [[FERRY, FERRY_OWN]],
    places: [['p-ferry', 'p-ferry-own']],
    others: [],
    unwrapped: null,
  }

  afterEach(() => {
    takenBackLanded(taken)
    document.body.replaceChildren()
  })

  it('rings the bell on the row under its new id, where it stands', async () => {
    mocks.apply.mockResolvedValueOnce({ receipts: [taken] })
    editAtKey({ label: 'shift-tab', edit: { ops: [out] }, primaryBlockId: FERRY })
    await flush()
    const row = document.createElement('div')
    row.dataset['blockId'] = FERRY_OWN
    document.body.append(row)
    const at = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(at + 60_000)
    mocks.apply.mockRejectedValueOnce(new Error('The row is back in its shared node another way.'))
    await historyStore.undo()
    await flush()
    expect(mocks.bell).toHaveBeenCalledWith(row)
  })
})

// Bea deleted "Call the harbour office" from Ana's Trip plan at the key, and Ana sent the row it stood under to the
// Trash since: the delete's undo at the key restores the row with its place in the node gone, so the main process
// brings it back in Bea's Library under ids of its own, and answers the take-out.
describe('an undo at the key of a delete whose row comes back under ids of its own', () => {
  const CALL = '0190c000-0000-7000-8000-000000000004'
  const CALL_OWN = '0190c000-0000-7000-8000-0000000000a4'
  const del: OutlineOp = { kind: 'trash', blockId: CALL, placementId: `p-${CALL}`, parentId: 'ferry' }
  const taken: TakenOut = {
    node: 'trip',
    root: [CALL, CALL_OWN],
    place: [`p-${CALL}`, 'p-call-own'],
    blocks: [[CALL, CALL_OWN]],
    places: [[`p-${CALL}`, 'p-call-own']],
    others: [],
    unwrapped: null,
  }
  const row = blockRow(CALL, { content: 'Call the harbour office', parentId: 'ferry', position: 'a3' })
  let recorder: Recorder

  beforeEach(() => {
    bridge.editRows.mockReturnValue(new Map([[row.placement.id, row]]))
    recorder = recordingService()
    historyStore.setRawService(recorder.service)
  })
  afterEach(() => {
    takenBackLanded(taken)
  })

  it('keeps the row under its new id with no bell, reads its lists again, and its redo sends the row to the Trash with the take-out', async () => {
    editAtKey({ label: 'delete', edit: { ops: [del] }, primaryBlockId: CALL })
    await flush()
    mocks.apply.mockResolvedValueOnce({ receipts: [taken] })
    await historyStore.undo()
    await flush()
    expect(sent().at(-1)).toEqual([{ kind: 'restore', blockId: CALL, placementId: `p-${CALL}`, parentId: 'ferry', position: 'a3' }])
    expect(mocks.bell).not.toHaveBeenCalled()
    // What the window landed reads again, so the row shows where the main process put it.
    expect(bridge.settleEdit).toHaveBeenLastCalledWith(7, false)
    expect(resolveRow(CALL)).toBe(CALL_OWN)
    expect(historyStore.hasRedo()).toBe(true)

    await historyStore.redo()
    expect(recorder.calls.filter((c) => c.method === 'trashBlock').at(-1)?.args).toEqual([CALL_OWN, taken])
  })
})
