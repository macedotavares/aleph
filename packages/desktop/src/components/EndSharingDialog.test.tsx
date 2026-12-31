// The question before a node's sharing ends, and what follows its answer (docs/plans/shared-node.md, SN4 step 3;
// docs/plans/network.md, rules 18 to 20): the owner takes someone out, stops sharing the node or deletes it, and
// someone it is shared with leaves it or deletes the copy they kept. Over a stand-in for the sharing service. Every
// name here is invented.

import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { SHARED_NODE_STAYS, type NodeMember } from '@aleph/shared'
import { ANA_PERSON } from '../../test-support/identity-bridge.js'
import { BEA_PERSON, NODE, button, dialog, fakeSharing, node, resetSharingWindow, settle, shareTrip, show } from '../../test-support/sharing-window.js'
import { deleteGoesOn } from '../lib/shared-delete.js'
import { currentToast } from '../lib/toast.js'
import { historyStore } from '../services/history/index.js'
import type { LocalDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'

const restoreBlock = vi.fn((_id: string) => Promise.resolve({ joinedInto: null }))
const jumpToBlock = vi.hoisted(() => vi.fn((_id: string, _how?: string) => Promise.resolve()))
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => Promise.resolve({ id, content: 'Trip plan', kind: null }),
    getBlockAncestors: () => Promise.resolve([]),
    restoreBlock: (id: string) => restoreBlock(id),
  },
}))

resetSharingWindow()

/** The history replays through a stand-in that brings a node back from the Trash and does nothing else. */
const stand = new Proxy({} as LocalDataService, {
  get: (_, method) => (method === 'restoreBlock' ? restoreBlock : () => Promise.resolve(undefined)),
})

const CAI_PERSON = 'ca'.repeat(32)
const ANA: NodeMember = { person: ANA_PERSON, role: 'edit', name: 'Ana Lima' }
const BEA: NodeMember = { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' }
const CAI: NodeMember = { person: CAI_PERSON, role: 'view', name: 'Cai Reis' }
const refusal = new Error(`Error invoking remote method 'delete_rendering': ${SHARED_NODE_STAYS}`)

/** The window over a trip plan Ana shares with Bea and Cai, or one Bea shares with Ana when `owner` is Bea. */
async function shared(owner = ANA_PERSON, open?: () => void) {
  const fake = fakeSharing()
  fake.nodes = [node({ owner, members: owner === ANA_PERSON ? [ANA, BEA, CAI] : [BEA, ANA] })]
  historyStore.clear()
  historyStore.setRawService(stand)
  await show(open)
  return fake
}

const asked = (fake: ReturnType<typeof fakeSharing>) => fake.calls.filter(([name]) => name === 'network').map(([, action]) => action)
const words = () => Array.from(dialog()?.querySelectorAll('p') ?? [], (p) => p.textContent)
const press = async (name: string) => {
  fireEvent.click(button(name))
  await settle()
}

describe('the owner ends a node’s sharing from the Share window', () => {
  it('stops sharing after a question that says who keeps a copy, and Undo shares it with them again', async () => {
    const fake = await shared(ANA_PERSON, shareTrip)
    await press('Stop sharing…')
    expect(screen.getByText('Stop sharing Trip plan?')).toBeTruthy()
    expect(words()).toEqual([
      'Bea Sousa and Cai Reis each keep a copy as it is now. Later changes stop reaching them.',
      'The node stays in your notes. Undo shares it again.',
    ])
    await press('Stop sharing')
    expect(asked(fake)).toEqual([{ do: 'stop', node: NODE }])
    expect(currentToast()?.text).toBe('Stopped sharing Trip plan')
    expect(dialog()).toBeNull()
    await act(() => historyStore.undo())
    expect(asked(fake).slice(1)).toEqual([
      { do: 'share', node: NODE, person: BEA_PERSON, role: 'edit' },
      { do: 'share', node: NODE, person: CAI_PERSON, role: 'view' },
    ])
    expect(restoreBlock).not.toHaveBeenCalled()
  })

  it('goes back to the Share window from Cancel, and nothing was asked', async () => {
    const fake = await shared(ANA_PERSON, shareTrip)
    await press('Stop sharing…')
    await press('Cancel')
    expect(screen.getByText('Share Trip plan')).toBeTruthy()
    expect(asked(fake)).toEqual([])
  })

  it('takes one person out by the button on their line, and stays in the Share window', async () => {
    const fake = await shared(ANA_PERSON, shareTrip)
    await press('Remove Bea Sousa')
    expect(screen.getByText('Remove Bea Sousa from Trip plan?')).toBeTruthy()
    expect(words()).toEqual(['Bea Sousa keeps a copy as it is now. Later changes stop reaching them.'])
    await press('Remove')
    expect(asked(fake)).toEqual([{ do: 'remove', node: NODE, person: BEA_PERSON }])
    expect(currentToast()?.text).toBe('Removed Bea Sousa from Trip plan')
    expect(screen.getByText('Share Trip plan')).toBeTruthy()
    await act(() => historyStore.undo())
    expect(asked(fake).slice(1)).toEqual([{ do: 'share', node: NODE, person: BEA_PERSON, role: 'edit' }])
  })

  it('says so when the main process refuses, and leaves no step to undo', async () => {
    const fake = await shared(ANA_PERSON, shareTrip)
    await press('Stop sharing…')
    fake.refuse = 'not-owner'
    await press('Stop sharing')
    expect(currentToast()?.text).toBe('Only the node’s owner can do that.')
    fake.refuse = null
    await act(() => historyStore.undo())
    expect(asked(fake)).toEqual([{ do: 'stop', node: NODE }])
  })
})

describe('the owner deletes a node they share', () => {
  it('is asked first, and the delete stops sharing it and sends it to the Trash; Undo brings it back and shares it again', async () => {
    const fake = await shared()
    const done = vi.fn()
    act(() => {
      expect(deleteGoesOn(refusal, NODE, done)).toBe(true)
    })
    expect(screen.getByText('Delete Trip plan?')).toBeTruthy()
    expect(done).not.toHaveBeenCalled()
    expect(words()).toEqual([
      'Deleting this node stops sharing it. Bea Sousa and Cai Reis each keep a copy as it is now. Later changes stop reaching them.',
      'The node goes to the Trash. Undo brings it back and shares it again.',
    ])
    await press('Delete and stop sharing')
    expect(asked(fake)).toEqual([{ do: 'stop', node: NODE, trash: true }])
    expect(currentToast()?.text).toBe('Deleted Trip plan and stopped sharing it')
    expect(dialog()).toBeNull()
    // The surface that asked goes on as after any delete.
    expect(done).toHaveBeenCalledTimes(1)
    await act(() => historyStore.undo())
    expect(restoreBlock).toHaveBeenCalledWith(NODE)
    expect(
      asked(fake)
        .slice(1)
        .map((action) => (action as { do: string }).do),
    ).toEqual(['share', 'share'])
    await act(() => historyStore.redo())
    expect(asked(fake).at(-1)).toEqual({ do: 'stop', node: NODE, trash: true })
    // An undo the sharing service refuses says so: the node is back, and Share… is where to go.
    fake.refuse = 'unreachable'
    await act(() => historyStore.undo())
    expect(currentToast()?.text).toBe('Aleph couldn’t share the node again. Choose Share… in its menu.')
  })

  it('closes from Cancel with nothing asked, and any other failure is the caller’s', async () => {
    const fake = await shared()
    expect(deleteGoesOn(new Error('The disk is full.'), NODE)).toBe(false)
    act(() => {
      deleteGoesOn(refusal, NODE)
    })
    await press('Cancel')
    expect(dialog()).toBeNull()
    expect(asked(fake)).toEqual([])
  })
})

describe('someone a node is shared with', () => {
  it('leaves it from the Share window, after a question that says what they keep', async () => {
    const fake = await shared(BEA_PERSON, shareTrip)
    await press('Leave…')
    expect(screen.getByText('Leave Trip plan?')).toBeTruthy()
    expect(words()).toEqual([
      'You keep a copy as it is now, to read and to copy from. Later changes stop reaching you.',
      'Undo can’t take you back. Bea Sousa can share the node with you again.',
    ])
    await press('Leave')
    expect(asked(fake)).toEqual([{ do: 'leave', node: NODE }])
    // The copy the main process then tells the window of is no news: the toast stays the one the leave gave.
    act(() => {
      fake.nodes = []
      fake.ended = [{ node: NODE, title: 'Trip plan', owner: BEA_PERSON, ownerName: 'Bea Sousa', copy: null }]
      fake.emit()
    })
    expect(currentToast()?.text).toBe('Left Trip plan')
    await act(() => historyStore.undo())
    expect(asked(fake)).toEqual([{ do: 'leave', node: NODE }])
  })

  it('is not asked when they delete it: the refusal stays theirs to read', async () => {
    const fake = await shared(BEA_PERSON)
    expect(deleteGoesOn(refusal, NODE)).toBe(false)
    expect(dialog()).toBeNull()
    expect(asked(fake)).toEqual([])
  })

  it('reads that it is no longer shared with them, once, in a toast that holds until they answer or open their copy, which they can view and send to the Trash', async () => {
    const fake = await shared(BEA_PERSON)
    const store = windowSharedNodes()
    expect(store.roles().get(NODE)).toBe('edit')
    act(() => {
      fake.nodes = []
      fake.ended = [{ node: NODE, title: 'Trip plan', owner: BEA_PERSON, ownerName: 'Bea Sousa', copy: null }]
      fake.emit()
    })
    expect(currentToast()?.text).toBe('Trip plan is no longer shared with you. Your copy stays as it is now.')
    // It asks, so it holds until they answer it: they may be looking at another page, or away from the window.
    expect(currentToast()?.actions.map(({ label }) => label)).toEqual(['Open'])
    act(() => {
      currentToast()?.actions[0]?.run()
    })
    expect(jumpToBlock).toHaveBeenCalledWith(NODE, 'link')
    expect(store.roles().get(NODE)).toBe('view')
    expect(store.liveRoles().has(NODE)).toBe(false)
    expect(store.endedOf(NODE)?.ownerName).toBe('Bea Sousa')
    // Deleting the copy asks nothing: it goes to the Trash, and Undo brings it back as a node of their own.
    expect(deleteGoesOn(refusal, NODE)).toBe(true)
    await settle()
    expect(dialog()).toBeNull()
    expect(asked(fake)).toEqual([{ do: 'stop', node: NODE, trash: true }])
    await act(() => historyStore.undo())
    expect(restoreBlock).toHaveBeenCalledWith(NODE)
  })
})
