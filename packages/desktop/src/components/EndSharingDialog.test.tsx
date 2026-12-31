// The question before a node's sharing ends, and what follows its answer (docs/plans/shared-node.md, SN4 step 3;
// docs/plans/network.md, rules 18 to 20): the owner takes someone out, stops sharing the node or deletes it, and
// someone it is shared with leaves it. Then the notice someone reads of a node no longer shared with them
// (docs/plans/kept-copy.md, step 5). Over a stand-in for the sharing service. Every name here is invented.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { HOME_BLOCK_ID, SHARED_NODE_STAYS, present, type NodeMember, type SharedEnding } from '@aleph/shared'
import { ANA_PERSON } from '../../test-support/identity-bridge.js'
import { BEA_PERSON, NODE, button, dialog, fakeSharing, node, resetSharingWindow, settle, shareTrip, show, wait } from '../../test-support/sharing-window.js'
import { leavingByChoice } from '../hooks/useViewOnlyNotice.js'
import { deleteGoesOn } from '../lib/shared-delete.js'
import { currentToast, dismissToast, showToast } from '../lib/toast.js'
import { historyStore } from '../services/history/index.js'
import type { LocalDataService } from '../services/local-data-service.js'
import { ToastLayer } from './ToastLayer.js'

const restoreBlock = vi.fn((_id: string) => Promise.resolve({ joinedInto: null }))
const jumpToBlock = vi.hoisted(() => vi.fn((_id: string, _how?: string) => Promise.resolve()))
const navigateToSection = vi.hoisted(() => vi.fn((_section: string) => {}))
/** The page the window shows. */
const page = vi.hoisted((): { view: unknown } => ({ view: { type: 'section', section: 'home' } }))
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ view: page.view, jumpToBlock, navigateToSection }) }))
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
  it('stops sharing after a question that says who keeps a copy, and Undo while its toast shows takes the stop back', async () => {
    const fake = await shared(ANA_PERSON, shareTrip)
    await press('Stop sharing…')
    expect(screen.getByText('Stop sharing Trip plan?')).toBeTruthy()
    expect(words()).toEqual([
      'Bea Sousa and Cai Reis each keep a copy of their own if they placed it or wrote in it. Later changes stop reaching them.',
      'The node stays in your notes. Undo shares it again.',
    ])
    await press('Stop sharing')
    // Held: the others hear of it once the toast has closed.
    expect(asked(fake)).toEqual([{ do: 'stop', node: NODE, hold: true }])
    expect(currentToast()?.text).toBe('Stopped sharing Trip plan')
    expect(dialog()).toBeNull()
    await act(() => historyStore.undo())
    expect(asked(fake).slice(1)).toEqual([{ do: 'take-back-stop', node: NODE }])
    expect(restoreBlock).not.toHaveBeenCalled()
    // The toast that closes after the Undo lets nothing go.
    act(() => {
      dismissToast(present(currentToast()).id)
    })
    expect(asked(fake)).toHaveLength(2)
  })

  it('lets the stop go to the others once its toast closes, and Undo then shares the node with them anew', async () => {
    const fake = await shared(ANA_PERSON, shareTrip)
    await press('Stop sharing…')
    await press('Stop sharing')
    act(() => {
      showToast('Link copied')
    })
    expect(asked(fake).slice(1)).toEqual([{ do: 'release-stop', node: NODE }])
    await act(() => historyStore.undo())
    expect(asked(fake).slice(2)).toEqual([
      { do: 'share', node: NODE, person: BEA_PERSON, role: 'edit' },
      { do: 'share', node: NODE, person: CAI_PERSON, role: 'view' },
    ])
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
    expect(words()).toEqual(['Bea Sousa keeps a copy of their own if they placed it or wrote in it. Later changes stop reaching them.'])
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
    expect(asked(fake)).toEqual([{ do: 'stop', node: NODE, hold: true }])
  })
})

describe('the owner deletes a node they share', () => {
  it('is asked first, and the delete stops sharing it and sends it to the Trash; Undo brings it back and takes the stop back', async () => {
    const fake = await shared()
    const done = vi.fn()
    act(() => {
      expect(deleteGoesOn(refusal, NODE, done)).toBe(true)
    })
    expect(screen.getByText('Delete Trip plan?')).toBeTruthy()
    expect(done).not.toHaveBeenCalled()
    expect(words()).toEqual([
      'Deleting this node stops sharing it. Bea Sousa and Cai Reis each keep a copy of their own if they placed it or wrote in it. Later changes stop reaching them.',
      'The node goes to the Trash. Undo brings it back and shares it again.',
    ])
    await press('Delete and stop sharing')
    expect(asked(fake)).toEqual([{ do: 'stop', node: NODE, trash: true, hold: true }])
    expect(currentToast()?.text).toBe('Deleted Trip plan and stopped sharing it')
    expect(dialog()).toBeNull()
    // The surface that asked goes on as after any delete.
    expect(done).toHaveBeenCalledTimes(1)
    await act(() => historyStore.undo())
    expect(restoreBlock).toHaveBeenCalledWith(NODE)
    expect(asked(fake).slice(1)).toEqual([{ do: 'take-back-stop', node: NODE }])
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
      'If you placed it or wrote in it, you keep a copy of your own, as the node is now.',
      'Undo can’t take you back. Bea Sousa can share the node with you again.',
    ])
    await press('Leave')
    expect(asked(fake)).toEqual([{ do: 'leave', node: NODE }])
    // A notice of it that the main process held is no news: the toast stays the one the leave gave, and it is told no more.
    end(fake, ending())
    expect(currentToast()?.text).toBe('Left Trip plan')
    await act(() => historyStore.undo())
    expect(asked(fake)).toEqual([
      { do: 'leave', node: NODE },
      { do: 'told', node: NODE },
    ])
  })

  it.each([
    ['the node’s page goes to the copy the leave kept', [NODE], 'ab000000-0000-4000-a000-000000000002', [['ab000000-0000-4000-a000-000000000002', 'link']], []],
    [
      'a row’s page in it goes to that copy',
      [NODE, 'ab000000-0000-4000-a000-000000000003'],
      'ab000000-0000-4000-a000-000000000002',
      [['ab000000-0000-4000-a000-000000000002', 'link']],
      [],
    ],
    ['the node’s page goes to Network where nothing was kept', [NODE], null, [], [['network']]],
    ['another page stays', ['ab000000-0000-4000-a000-000000000004'], 'ab000000-0000-4000-a000-000000000002', [], []],
  ])('as they leave, %s', async (_name, hoistStack, copy, jumps, sections) => {
    page.view = { type: 'block', rootId: hoistStack[0], blockId: hoistStack.at(-1), hoistStack, pathFrom: 0 }
    const fake = await shared(BEA_PERSON, shareTrip)
    fake.copy = copy
    await press('Leave…')
    await press('Leave')
    expect(jumpToBlock.mock.calls).toEqual(jumps)
    expect(navigateToSection.mock.calls).toEqual(sections)
    page.view = { type: 'section', section: 'home' }
    leavingByChoice(NODE, false)
  })

  it('is not asked when they delete it: the refusal stays theirs to read', async () => {
    const fake = await shared(BEA_PERSON)
    expect(deleteGoesOn(refusal, NODE)).toBe(false)
    expect(dialog()).toBeNull()
    expect(asked(fake)).toEqual([])
  })
})

const COPY = 'ab000000-0000-4000-a000-000000000002'
const ROW = 'ab000000-0000-4000-a000-000000000003'
const LIST = 'ab000000-0000-4000-a000-000000000004'
const WITH_COPY = 'Trip plan is no longer shared with you. Your copy is now your own node.'
const WITH_NONE = 'Trip plan is no longer shared with you.'

/** The notice that the trip plan is no longer shared with this person, with the copy they keep. */
const ending = (over: Partial<SharedEnding> = {}): SharedEnding => ({
  node: NODE,
  title: 'Trip plan',
  owner: BEA_PERSON,
  ownerName: 'Bea Sousa',
  copy: COPY,
  ...over,
})

/** The main process's word that nothing is shared any more, with `notices` to tell. */
function end(fake: ReturnType<typeof fakeSharing>, ...notices: SharedEnding[]): void {
  act(() => {
    fake.nodes = []
    fake.ended = notices
    fake.emit()
  })
}

/** Past the toast's way out, which no transition ends here. */
const gone = () => wait(700)

describe('the notice that a node is no longer shared with this person', () => {
  beforeEach(() => {
    leavingByChoice(NODE, false)
    page.view = { type: 'section', section: 'home' }
  })

  /** The window over Bea's trip plan shared with Ana, with the toast drawn. */
  async function sharedWithMe() {
    const fake = await shared(BEA_PERSON)
    render(<ToastLayer />)
    return fake
  }

  it('says their copy is their own, with Open, which shows it and answers the notice', async () => {
    const fake = await sharedWithMe()
    end(fake, ending())
    expect(currentToast()?.text).toBe(WITH_COPY)
    expect(currentToast()?.actions.map(({ label }) => label)).toEqual(['Open'])
    await press('Open')
    expect(jumpToBlock).toHaveBeenCalledWith(COPY, 'link')
    expect(asked(fake)).toEqual([{ do: 'told', node: NODE }])
    await gone()
    expect(currentToast()).toBeNull()
  })

  it('holds with no button where no copy was kept, until a press anywhere answers it', async () => {
    const fake = await sharedWithMe()
    vi.useFakeTimers()
    end(fake, ending({ copy: null }))
    expect(currentToast()).toMatchObject({ text: WITH_NONE, actions: [] })
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(currentToast()?.text).toBe(WITH_NONE)
    expect(asked(fake)).toEqual([])
    fireEvent.pointerDown(document.body)
    expect(asked(fake)).toEqual([{ do: 'told', node: NODE }])
    act(() => {
      vi.advanceTimersByTime(700)
    })
    expect(currentToast()).toBeNull()
    vi.useRealTimers()
  })

  it('shows those there as the window opens, one at a time, the next once the first is answered', async () => {
    const fake = fakeSharing()
    fake.ended = [ending({ copy: null }), ending({ node: LIST, title: 'Reading list', copy: null })]
    await show()
    render(<ToastLayer />)
    expect(currentToast()?.text).toBe(WITH_NONE)
    fireEvent.keyDown(window, { key: 'Escape' })
    await gone()
    expect(currentToast()?.text).toBe('Reading list is no longer shared with you.')
    expect(asked(fake)).toEqual([{ do: 'told', node: NODE }])
  })

  it('gains its Open as the copy arrives, while it shows', async () => {
    const fake = await sharedWithMe()
    end(fake, ending({ copy: null }))
    end(fake, ending())
    expect(currentToast()?.text).toBe(WITH_COPY)
    await press('Open')
    expect(jumpToBlock).toHaveBeenCalledWith(COPY, 'link')
  })

  it('comes back once a line that took its place has left, unanswered until then', async () => {
    const fake = await sharedWithMe()
    end(fake, ending())
    let link = 0
    act(() => {
      link = showToast('Link copied')
    })
    expect(currentToast()?.text).toBe('Link copied')
    act(() => {
      dismissToast(link)
    })
    expect(currentToast()?.text).toBe(WITH_COPY)
    expect(asked(fake)).toEqual([])
  })

  it('leaves as another window answers it', async () => {
    const fake = await sharedWithMe()
    end(fake, ending())
    end(fake)
    expect(currentToast()).toBeNull()
    expect(asked(fake)).toEqual([])
  })

  it('is told of a later removal from a node they left and were given again', async () => {
    const fake = await sharedWithMe()
    leavingByChoice(NODE)
    end(fake, ending())
    expect(currentToast()).toBeNull()
    act(() => {
      fake.nodes = [node({ owner: BEA_PERSON, members: [BEA, ANA] })]
      fake.emit()
    })
    end(fake, ending())
    expect(currentToast()?.text).toBe(WITH_COPY)
  })

  const onPage = (blockId: string, hoistStack: string[]) => ({ type: 'block', rootId: hoistStack[0], blockId, hoistStack, pathFrom: 0 })

  it.each([
    ['the node’s page goes to the copy', onPage(NODE, [NODE]), COPY, [[COPY, 'link']], []],
    ['a row’s page in it goes to the copy', onPage(ROW, [HOME_BLOCK_ID, NODE]), COPY, [[COPY, 'link']], []],
    ['the node’s page goes to Network where no copy was kept', onPage(NODE, [NODE]), null, [], [['network']]],
    ['another page stays', onPage(LIST, [LIST]), COPY, [], []],
  ])('as it arrives, %s', async (_name, view, copy, jumps, sections) => {
    page.view = view
    const fake = await sharedWithMe()
    end(fake, ending({ copy }))
    expect(jumpToBlock.mock.calls).toEqual(jumps)
    expect(navigateToSection.mock.calls).toEqual(sections)
  })
})
