// An undo of a structural step in a shared node (docs/plans/shared-node.md,
// D45): it runs only where nobody else changed the step's rows since. When
// someone did, the step is skipped and a toast names them. Examples are
// invented.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { OutlineOp } from '@aleph/shared'
import { recordingService, type Recorder } from '../../../test-support/recording-service.js'
import { laterLeft } from '../../lib/network-words.js'
import { currentToast, dismissToast } from '../../lib/toast.js'
import { historyStore } from './history-store.js'
import { setSharedLater, type SharedLater } from './shared-later.js'
import type { Command } from './types.js'

const NODE = 'node-trip'
const SHARED_ROWS = new Set([NODE, 'row-ferry', 'row-pack'])

/** Tab on "Pack the maps": under "Book the ferry", in the shared node. */
const TAB: Command = {
  kind: 'movePlacement',
  placementId: 'pl-pack',
  blockId: 'row-pack',
  oldParentId: NODE,
  oldPos: 'a2',
  newParentId: 'row-ferry',
  newPos: 'a0',
}

let recorder: Recorder
/** The copy's version, which grows as changes arrive. */
let version = 1
/** Who the main process says changed the rows since. */
let names: string[] = []
const asked: Array<{ node: string; point: number[]; rows: string[] }> = []

const copies: SharedLater = {
  pointOf: (rows) => (rows.some((id) => SHARED_ROWS.has(id)) ? { node: NODE, point: new Uint8Array([version]) } : null),
  later: (node, point, rows) => {
    asked.push({ node, point: [...point], rows: [...rows] })
    return Promise.resolve(names)
  },
}

const replayed = () => recorder.calls.filter((c) => c.method !== 'recordActivityEvent').map((c) => c.method)

beforeEach(() => {
  historyStore.clear()
  recorder = recordingService((method, args) =>
    method === 'applyOutlineEdit' ? { receipts: (args[0] as { ops: OutlineOp[] }).ops.map(() => null) } : undefined,
  )
  historyStore.setRawService(recorder.service)
  setSharedLater(copies)
  version = 1
  names = []
  asked.length = 0
})

afterEach(() => {
  setSharedLater(null)
  const shown = currentToast()
  if (shown !== null) dismissToast(shown.id)
})

describe('an undo of a step in a shared node (D45)', () => {
  it('skips a step whose rows Bea changed since, says so, and the next undo runs', async () => {
    historyStore.recordStep(
      'rename',
      [{ kind: 'updateBlock', blockId: 'row-own', before: 'Notes', after: 'My notes', beforeKind: null, afterKind: null }],
      'row-own',
    )
    historyStore.recordStep('tab', [TAB], 'row-pack')
    names = ['Bea Sousa']
    await historyStore.undo()
    expect(asked).toEqual([{ node: NODE, point: [1], rows: ['row-pack'] }])
    expect(replayed()).toEqual([])
    expect(currentToast()?.text).toBe('Undo left Bea Sousa’s later changes as they are.')
    // The step is gone from both stacks; the step below it is next.
    expect(historyStore.hasRedo()).toBe(false)
    await historyStore.undo()
    expect(replayed()).toEqual(['updateBlock'])
    expect(asked).toHaveLength(1)
  })

  it('runs a step nobody else changed, and its redo asks from where the undo left the node', async () => {
    historyStore.recordStep('tab', [TAB], 'row-pack')
    version = 2
    await historyStore.undo()
    expect(replayed()).toEqual(['movePlacement'])
    expect(asked).toEqual([{ node: NODE, point: [1], rows: ['row-pack'] }])
    // Bea moves the row after the undo: the redo leaves her move.
    version = 3
    names = ['Bea Sousa', 'Rui']
    await historyStore.redo()
    expect(asked[1]).toEqual({ node: NODE, point: [2], rows: ['row-pack'] })
    expect(replayed()).toEqual(['movePlacement'])
    expect(currentToast()?.text).toBe('Redo left Bea Sousa and Rui’s later changes as they are.')
    expect(historyStore.hasRedo()).toBe(false)
  })

  it('undoes a Restore though Bea typed in one of its rows since, as the document keeps her words', async () => {
    const texts = [{ id: 'row-ferry', before: 'Book the ferry on Friday', after: 'Book the ferry' }]
    const receipt = { blocks: ['row-ferry'], parents: [], before: {}, after: {}, restored: 1, copied: 0, unfiled: [], left: [], shared: { node: NODE, texts } }
    historyStore.recordStep('restore', [{ kind: 'restoreVersion', receipt, pageId: NODE }], NODE)
    names = ['Bea Sousa']
    await historyStore.undo()
    expect(replayed()).toEqual(['undoRestoreVersion'])
    expect(asked).toEqual([])
  })

  it('asks nothing for typing, which the copy undoes, nor for a step on rows of no shared node', async () => {
    historyStore.recordStep('typing', [{ kind: 'sharedText', blockId: 'row-ferry', node: NODE }], 'row-ferry')
    historyStore.recordStep(
      'rename',
      [{ kind: 'updateBlock', blockId: 'row-own', before: 'Notes', after: 'My notes', beforeKind: null, afterKind: null }],
      'row-own',
    )
    names = ['Bea Sousa']
    await historyStore.undo()
    await historyStore.undo()
    expect(asked).toEqual([])
    expect(currentToast()).toBeNull()
  })

  it('finds the node of a row made under a shared row, which the copy doesn’t hold yet', async () => {
    historyStore.recordStep('add', [{ kind: 'createBlock', blockId: 'row-new', parentId: 'row-ferry' }], 'row-new')
    names = ['Bea Sousa']
    await historyStore.undo()
    expect(asked).toEqual([{ node: NODE, point: [1], rows: ['row-new'] }])
    expect(replayed()).toEqual([])
  })
})

describe('the toast’s words', () => {
  it('names one person, two or three, and counts the rest past three', () => {
    expect(laterLeft('undo', ['Bea Sousa'])).toBe('Undo left Bea Sousa’s later changes as they are.')
    expect(laterLeft('undo', ['Bea', 'Rui', 'Eva'])).toBe('Undo left Bea, Rui and Eva’s later changes as they are.')
    expect(laterLeft('redo', ['Ana', 'Bea', 'Rui', 'Eva'])).toBe('Redo left Ana, Bea and 2 more people’s later changes as they are.')
  })

  it('says another member for someone with no name', () => {
    expect(laterLeft('undo', [''])).toBe('Undo left another member’s later changes as they are.')
    expect(laterLeft('undo', ['', ''])).toBe('Undo left other members’ later changes as they are.')
    expect(laterLeft('undo', ['Bea', ''])).toBe('Undo left Bea and another member’s later changes as they are.')
  })
})
