// The undo and redo of a step whose move took a row out of a shared node (docs/plans/moved-out-row.md, section 6.8).
// The undo sends the move under the row's new ids with the take-out to take back first, and its redo sends the move
// as it was made, under the old ids, keeping what the main process answers for the next undo. Both ways hold: the
// replay at the key and the main process's. The Trash's Restore that took a row out goes back the same way. The main
// process is a stand-in that keeps what it was sent.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { present, type OutlineEditAnswer, type OutlineOp, type PasteReceipt, type RelinkedFromTrash, type TakenOut } from '@aleph/shared'
import { recordingService, type Recorder } from '../../../test-support/recording-service.js'
import type { ReplayExtras } from './types.js'
import { historyStore } from './history-store.js'
import { touchedBy } from './touched.js'
import { setBumpBridge } from '../data-version-bridge.js'
import { resolveRow, ROW_RENAMED_EVENT, takenBackLanded, type RowRenamed } from '../taken-out-rows.js'
import { getCursorOffsetWithin, setEditorContent } from '../../lib/editor-dom.js'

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

// The window landed the undo at the key under the row's new ids, so until the main process answers, the row it shows
// in Trip plan has the new id; the answer swaps it to the old one. The caret goes into the row under whichever id it
// has when the frame comes, at the offset it had when Bea pressed the key, and stays in it through the swap.
describe('the caret, when the undo of that move takes its row back at the key', () => {
  let frames: Array<() => void>
  let renamed: RowRenamed[]
  let answered: (answer: OutlineEditAnswer) => void
  const hear = (e: Event) => {
    renamed.push((e as CustomEvent<RowRenamed>).detail)
  }
  /** The next frame's callbacks, run. */
  const frame = () => {
    const due = frames
    frames = []
    for (const run of due) run()
  }
  /** A row's editor on the page, as the outline draws it. */
  const editor = (blockId: string): HTMLDivElement => {
    const el = document.createElement('div')
    el.dataset['blockId'] = blockId
    el.tabIndex = 0
    setEditorContent(el, 'Book the ferry')
    document.body.appendChild(el)
    return el
  }

  beforeEach(() => {
    frames = []
    renamed = []
    answered = () => {}
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run))
    setBumpBridge({
      bump: (_topics, afterNotify) => afterNotify?.(),
      hear: () => {},
      notify: () => {},
      landEdit: () => null,
      settleEdit: () => {},
      editRows: () => undefined,
      shownList: () => undefined,
    })
    historyStore.setReplayAtKey((_ops, _rows, _primary, _refused, extras) => {
      answered = extras?.answered ?? answered
      return true
    })
    window.addEventListener(ROW_RENAMED_EVENT, hear)
    const step = present(historyStore.recordStep('shift-tab', [{ ...MOVE, takenOut: TAKEN }], FERRY, 4))
    step.rows = new Map()
  })

  afterEach(() => {
    window.removeEventListener(ROW_RENAMED_EVENT, hear)
    setBumpBridge(null)
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('goes into the row under its new id when the frame comes before the answer, and follows it to the old id', async () => {
    const own = editor(FERRY_OWN)
    await historyStore.undo()
    frame()
    expect(document.activeElement).toBe(own)
    expect(getCursorOffsetWithin(own)).toBe(4)
    answered({ receipts: [null] })
    expect(renamed).toEqual([{ from: FERRY_OWN, to: FERRY, col: 4 }])
  })

  it('goes into the row under its old id when the answer comes before the frame', async () => {
    const own = editor(FERRY_OWN)
    await historyStore.undo()
    own.remove()
    answered({ receipts: [null] })
    const back = editor(FERRY)
    frame()
    expect(document.activeElement).toBe(back)
    expect(getCursorOffsetWithin(back)).toBe(4)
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

// Bea selected "Book the ferry" and "Pack the maps" in Trip plan and deleted both, and Ana moved the row above
// "Pack the maps" away since: the delete's undo, replayed as one run, restores both, and "Pack the maps" comes back
// in Bea's Library under ids of its own.
describe('a selection’s delete whose undo brought one row back under ids of its own', () => {
  const PACK = '0190c000-0000-7000-8000-000000000003'
  const PACK_OWN = '0190c000-0000-7000-8000-0000000000a3'
  const PACKED: TakenOut = { ...TAKEN, root: [PACK, PACK_OWN], place: ['p-pack', 'p-pack-own'], blocks: [[PACK, PACK_OWN]], places: [['p-pack', 'p-pack-own']] }

  beforeEach(() => {
    recorder = recordingService((method) => (method === 'restoreBlocks' ? [PACKED] : undefined))
    historyStore.setRawService(recorder.service)
  })
  afterEach(() => {
    takenBackLanded(PACKED)
  })

  it('keeps that row’s take-out, and its redo trashes the run with it taken back, so undo and redo repeat', async () => {
    const ferry = { kind: 'trashBlock' as const, blockId: FERRY }
    const pack = { kind: 'trashBlock' as const, blockId: PACK }
    historyStore.record('delete', [ferry, pack], FERRY)
    for (let round = 0; round < 2; round++) {
      await historyStore.undo()
      expect(calls('restoreBlocks').at(-1)?.args).toEqual([[PACK, FERRY]])
      expect(pack).toMatchObject({ takenOut: PACKED })
      expect(ferry).not.toHaveProperty('takenOut')
      expect(resolveRow(PACK)).toBe(PACK_OWN)

      await historyStore.redo()
      expect(calls('trashBlocks').at(-1)?.args).toEqual([[FERRY, PACK], [PACKED]])
      expect(pack).not.toHaveProperty('takenOut')
      expect(resolveRow(PACK)).toBe(PACK)
    }
  })
})

// Bea cut "Book the ferry" from Trip plan and pasted it into her Notebook: the paste took it out under ids of its own,
// and its receipt keeps the old ids with the take-out. After the paste's redo the row stands under its new id.
describe('a cut’s paste that took its row out, undone and redone', () => {
  const PASTED: PasteReceipt = {
    created: [],
    placed: [],
    restored: [{ blockId: FERRY, placementId: 'p-ferry', fromParentId: TRIP, fromPosition: 'a2', toParentId: NOTES, toPosition: 'b0', takenOut: TAKEN }],
    replaced: null,
    tagBlocks: [],
  }

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
      run()
      return 1
    })
    // The redo answers the receipt again, with the same take-out.
    recorder = recordingService((method, args) => (method === 'redoPasteRows' ? args[0] : undefined))
    historyStore.setRawService(recorder.service)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('puts the caret in the row under the id it stands under after the redo, and marks it there', async () => {
    historyStore.run({ kind: 'pasteRows', receipt: PASTED })
    await historyStore.undo()
    const own = document.createElement('div')
    own.dataset['blockId'] = FERRY_OWN
    own.tabIndex = 0
    document.body.appendChild(own)
    await historyStore.redo()
    expect(document.activeElement).toBe(own)
    const step = { kind: 'pasteRows' as const, receipt: PASTED }
    expect(touchedBy([step], 'redo')).toEqual({ blocks: [FERRY_OWN], placements: ['p-ferry-own'] })
    // After its undo the row is in the Trash under its old ids.
    expect(touchedBy([step], 'undo')).toEqual({ blocks: [FERRY], placements: ['p-ferry'] })
  })
})

// Bea's Restore of "Book the ferry" from her Trash put back the link her "Read the ferry times" row held, and brought
// the row back outside Trip plan under ids of its own, so the link names the new id. Its undo takes the rows back
// first, which points the link at the old id again, and then takes the link out, back to the plain text.
describe('a Restore that put a link back and brought its row back under ids of its own', () => {
  const TIMES = '0190c000-0000-7000-8000-000000000005'
  const PLAIN = 'Read the ferry times for Book the ferry'
  const RELINKED: RelinkedFromTrash = {
    blockId: FERRY,
    record: { mentions: [{ blockId: TIMES, before: `Read the ferry times for [[id:${FERRY}][Book the ferry]]` }], values: [] },
    mentions: [{ blockId: TIMES, linked: `Read the ferry times for [[id:${FERRY_OWN}][Book the ferry]]`, plain: PLAIN }],
    values: [],
    taken: [],
    back: 1,
    total: 1,
  }
  const FROM = { holderId: 'row', fieldId: 'field', key: null }

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
      run()
      return 1
    })
    recorder = recordingService((method) => (method === 'restoreFromTrash' ? { joinedInto: null, relinked: RELINKED, from: FROM, takenOut: AGAIN } : undefined))
    historyStore.setRawService(recorder.service)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('takes the link out after the take-back, shows the plain text, and marks the row under the id it stands under after each way', async () => {
    const times = document.createElement('div')
    times.dataset['blockId'] = TIMES
    document.body.appendChild(times)
    const restore = { kind: 'restoreFromTrash' as const, blockId: FERRY, relinked: RELINKED, from: FROM, takenOut: TAKEN }
    historyStore.run(restore)
    await historyStore.undo()
    expect(calls('unrestoreFromTrash').at(-1)?.args).toEqual([{ blockId: FERRY, relinked: RELINKED, from: FROM }, TAKEN])
    expect(times.textContent).toBe(PLAIN)
    // Back in the Trash under its old id, and the row whose link went is marked.
    expect(touchedBy([restore], 'undo')).toEqual({ blocks: [FERRY, TIMES], placements: [] })

    await historyStore.redo()
    expect(restore).toMatchObject({ relinked: RELINKED, takenOut: AGAIN })
    expect(touchedBy([restore], 'redo')).toEqual({ blocks: [FERRY_OWN, TIMES], placements: [] })
  })
})
