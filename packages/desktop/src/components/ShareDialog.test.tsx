import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { IdentityView, SharedJoin, SharedNodeDetails, SharingResult } from '@aleph/shared'
import { ANA_PERSON, NONE_VIEW, READY_VIEW } from '../../test-support/identity-bridge.js'
import { identityCalls } from '../hooks/useIdentity.js'
import { followSharing } from '../services/shared-nodes.js'
import { closeSharingDialog, openJoin, openShare } from '../lib/sharing-dialogs.js'
import { currentToast, dismissToast } from '../lib/toast.js'
import { SharingDialogs } from './SharingDialogs.js'

// The Share and Join windows (docs/plans/shared-node.md, step 9): each state
// the plan lists, with its words, over a stand-in for the sharing service.
// Every name and address here is invented.

const jump = vi.fn(() => Promise.resolve())
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: jump }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => Promise.resolve({ id, content: 'Trip plan', kind: null }),
    getBlockAncestors: () => Promise.resolve([]),
  },
}))

const NODE = 'ab000000-0000-4000-a000-000000000001'
const ROOM = 'c'.repeat(64)
const BEA_PERSON = 'be'.repeat(32)
const LINK = `aleph://join?r=wss%3A%2F%2Frelay.example&n=${ROOM}&i=${'d'.repeat(32)}&s=${'e'.repeat(64)}`
const OK: SharingResult = { ok: true }

function node(over: Partial<SharedNodeDetails> = {}): SharedNodeDetails {
  return {
    node: NODE,
    room: ROOM,
    relay: 'wss://relay.example',
    online: true,
    opened: true,
    owner: ANA_PERSON,
    role: 'edit',
    members: [{ person: ANA_PERSON, role: 'edit', name: 'Ana Lima' }],
    you: ANA_PERSON,
    keyed: true,
    invitations: [],
    unsent: 0,
    title: 'Trip plan',
    placed: true,
    ended: false,
    audience: 'people',
    ...over,
  }
}

/** The stand-in the case stood up last, whose state the window is sent as it loads. */
let current: ReturnType<typeof fakeSharing> | null = null

/** The sharing service as the preload bridge shows it: what the test sets, and the calls a window made. */
function fakeSharing(view: IdentityView = READY_VIEW) {
  const listeners = new Set<(state: { nodes: SharedNodeDetails[]; joins: SharedJoin[] }) => void>()
  const linkListeners = new Set<(link: string) => void>()
  const fake = {
    name: 'Ana Lima' as string | null,
    relay: 'wss://relay.example' as string | null,
    reachable: true,
    nodes: [] as SharedNodeDetails[],
    /** The shared nodes this computer holds no document of yet. */
    awaited: [] as string[],
    joins: [] as SharedJoin[],
    answers: {} as { share?: SharingResult; join?: SharingResult },
    calls: [] as Array<[string, ...unknown[]]>,
    /** The questions whether the relay answers, apart from the calls that change something. */
    asked: [] as string[],
    /** The main process sends every window the state, whole. */
    emit: () => {
      for (const listener of listeners) listener({ nodes: fake.nodes, joins: fake.joins })
    },
    openLink: (link: string) => {
      for (const listener of linkListeners) listener(link)
    },
  }
  const call = (name: string, ...args: unknown[]) => {
    fake.calls.push([name, ...args])
  }
  vi.stubGlobal('aleph', {
    identity: true,
    identityState: () => Promise.resolve(view),
    onIdentityChanged: () => () => {},
    onSharingChanged: (callback: (state: { nodes: SharedNodeDetails[]; joins: SharedJoin[] }) => void) => {
      listeners.add(callback)
      return () => listeners.delete(callback)
    },
    onJoinLink: (callback: (link: string) => void) => {
      linkListeners.add(callback)
      return () => linkListeners.delete(callback)
    },
    sharingProfile: () => Promise.resolve({ ready: true, name: fake.name, relay: fake.relay }),
    sharingAwaited: () => Promise.resolve(fake.awaited),
    sharingReach: () => {
      fake.asked.push('reach')
      return Promise.resolve(fake.relay === null ? { ok: false, reason: 'no-relay' } : { ok: true, online: fake.reachable })
    },
    sharingUnreach: () => {
      fake.asked.push('unreach')
      return Promise.resolve(null)
    },
    sharingSetName: (name: string) => {
      call('setName', name)
      fake.name = name
      fake.emit()
      return Promise.resolve(OK)
    },
    sharingShare: (id: string) => {
      call('share', id)
      const answer = fake.answers.share ?? OK
      if (answer.ok) {
        fake.nodes = [node({ online: fake.reachable, opened: fake.reachable, members: [{ person: ANA_PERSON, role: 'edit' }] })]
        fake.emit()
      }
      return Promise.resolve(answer)
    },
    sharingInvite: (id: string) => {
      call('invite', id)
      const invitation = { id: 'f'.repeat(32), made_at: '2026-12-26T09:00:00Z', ends_at: '2027-01-02T09:00:00Z' }
      fake.nodes = fake.nodes.map((held) => ({ ...held, invitations: [...held.invitations, invitation] }))
      fake.emit()
      return Promise.resolve({ ok: true, link: LINK, invitation })
    },
    sharingCancelInvite: (id: string, invitation: string) => {
      call('cancelInvite', id, invitation)
      fake.nodes = fake.nodes.map((held) => ({ ...held, invitations: held.invitations.filter((i) => i.id !== invitation) }))
      fake.emit()
      return Promise.resolve(OK)
    },
    sharingJoin: (link: string) => {
      call('join', link)
      const answer = fake.answers.join ?? OK
      if (answer.ok) {
        fake.joins = [{ room: ROOM, relay: 'wss://relay.example', requested_at: '2026-12-26T09:00:00Z', state: 'waiting', online: true }]
        fake.emit()
      }
      return Promise.resolve(answer)
    },
    sharingDismissJoin: (room: string) => {
      call('dismissJoin', room)
      fake.joins = fake.joins.filter((join) => join.room !== room)
      fake.emit()
      return Promise.resolve()
    },
  })
  current = fake
  return fake
}

const written = vi.fn((_text: string) => Promise.resolve())
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))
const settle = () => wait(0)
const button = (name: string) => screen.getByRole('button', { name })
const dialog = () => screen.queryByRole('alertdialog')
const nameField = () => screen.queryByLabelText('Your name, as others see it')
const UNREACHABLE = 'Aleph can’t reach the relay at relay.example. The link is ready once it does.'
const KEY_WAITING = 'Waiting for Aleph on your other computer… Once it’s open there, you can invite people from here too.'
const NODE_WAITING = 'Getting this shared node from the relay… You’ll see who’s in it once it’s here.'

const shareTrip = () => {
  openShare(NODE)
}

/** The app's sharing windows mounted, the identity read and the state the main process sends at the load heard, then `open`. */
async function show(open?: () => void) {
  await identityCalls.refresh()
  followSharing()
  if (current !== null && (current.nodes.length > 0 || current.joins.length > 0)) current.emit()
  render(<SharingDialogs />)
  await settle()
  if (open !== undefined) {
    act(open)
    await settle()
  }
}

beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: written }, configurable: true })
})

afterEach(() => {
  act(closeSharingDialog)
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  const shown = currentToast()
  if (shown !== null) dismissToast(shown.id)
})

describe('Share…', () => {
  it('names the node, says what people can do, and asks your name the first time', async () => {
    const fake = fakeSharing()
    fake.name = null
    await show(shareTrip)
    expect(screen.getByRole('alertdialog').textContent).toContain('Share Trip plan')
    expect(screen.getByText('People you invite see this node and everything under it, and can edit it. They keep a copy if they leave.')).toBeTruthy()
    expect(nameField()).toBe(document.activeElement)
    expect(screen.queryByRole('list', { name: 'People' })).toBeNull()
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: '  Ana Lima ' } })
    expect(button('Copy invitation link')).toHaveProperty('disabled', false)
    // Opening the window shares nothing.
    expect(fake.calls).toEqual([])
  })

  it('keeps the name, shares the node, copies the link and says so', async () => {
    const fake = fakeSharing()
    fake.name = null
    await show(shareTrip)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Ana Lima' } })
    fireEvent.keyDown(screen.getByLabelText('Your name, as others see it'), { key: 'Enter' })
    await wait(20)
    expect(fake.calls).toEqual([
      ['setName', 'Ana Lima'],
      ['share', NODE],
      ['invite', NODE],
    ])
    expect(written).toHaveBeenCalledWith(LINK)
    expect(currentToast()?.text).toBe('Invitation link copied')
    // The window stays, with the invitation it made.
    expect(nameField()).toBeNull()
    expect(screen.getByText('Ana Lima (you)')).toBeTruthy()
    expect(screen.getByText('Invitation · not used yet')).toBeTruthy()
    expect(button('Cancel invitation')).toBeTruthy()
  })

  it('shares once: a node already shared gets another link', async () => {
    const fake = fakeSharing()
    fake.nodes = [node()]
    await show(shareTrip)
    fireEvent.click(button('Copy invitation link'))
    await wait(20)
    expect(fake.calls).toEqual([['invite', NODE]])
    expect(written).toHaveBeenCalledWith(LINK)
  })

  it('lists the people and the invitations that wait, and cancels one', async () => {
    const fake = fakeSharing()
    const invitation = { id: 'f'.repeat(32), made_at: '2026-12-26T09:00:00Z', ends_at: '2027-01-02T09:00:00Z' }
    fake.nodes = [
      node({
        members: [
          { person: ANA_PERSON, role: 'edit', name: 'Ana Lima' },
          { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' },
        ],
        invitations: [invitation],
      }),
    ]
    await show(shareTrip)
    const lines = () => Array.from(screen.getByRole('list', { name: 'People' }).querySelectorAll('li'), (li) => li.textContent)
    expect(lines()).toEqual(['Ana Lima (you)', 'Bea Sousa · can edit', 'Invitation · not used yetCancel invitation'])
    fireEvent.click(button('Cancel invitation'))
    await settle()
    expect(fake.calls).toEqual([['cancelInvite', NODE, invitation.id]])
    expect(lines()).toEqual(['Ana Lima (you)', 'Bea Sousa · can edit'])
  })

  it('shows a member who isn’t the owner the people, and no way to invite', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    fake.nodes = [
      node({
        you: BEA_PERSON,
        members: [
          { person: ANA_PERSON, role: 'edit', name: 'Ana Lima' },
          { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' },
        ],
      }),
    ]
    await show(shareTrip)
    expect(screen.getByText('Only Ana Lima can invite people.')).toBeTruthy()
    expect(screen.getByText('Bea Sousa (you)')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Copy invitation link' })).toBeNull()
    fireEvent.click(button('Close'))
    expect(dialog()).toBeNull()
  })

  it('keeps the button off while the relay can’t be reached, and turns it on once it can', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ online: false })]
    await show(shareTrip)
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
    await wait(1100)
    expect(screen.getByText(UNREACHABLE)).toBeTruthy()
    fake.nodes = [node()]
    act(fake.emit)
    await settle()
    expect(screen.queryByText(UNREACHABLE)).toBeNull()
    expect(button('Copy invitation link')).toHaveProperty('disabled', false)
  })

  it('waits for the node’s key on the owner’s other computer, and invites once it arrives', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ keyed: false })]
    await show(shareTrip)
    // The window is the owner's, with its people, and its button waits.
    expect(screen.getByText('Ana Lima (you)')).toBeTruthy()
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
    // A key that arrives within a second draws no line.
    expect(screen.queryByText(KEY_WAITING)).toBeNull()
    fireEvent.click(button('Copy invitation link'))
    await wait(1100)
    expect(screen.getByText(KEY_WAITING).getAttribute('role')).toBe('status')
    expect(fake.calls).toEqual([])
    // The key arrives: the service says so, the line goes and the same window invites.
    fake.nodes = [node()]
    act(fake.emit)
    await settle()
    expect(screen.queryByText(KEY_WAITING)).toBeNull()
    expect(button('Copy invitation link')).toHaveProperty('disabled', false)
    fireEvent.click(button('Copy invitation link'))
    await wait(20)
    expect(fake.calls).toEqual([['invite', NODE]])
    expect(written).toHaveBeenCalledWith(LINK)
  })

  it('says the relay can’t be reached before it says it waits for the key', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ keyed: false, online: false })]
    await show(shareTrip)
    await wait(1100)
    expect(screen.getByText(UNREACHABLE)).toBeTruthy()
    expect(screen.queryByText(KEY_WAITING)).toBeNull()
    fake.nodes = [node({ keyed: false })]
    act(fake.emit)
    await settle()
    expect(screen.getByText(KEY_WAITING)).toBeTruthy()
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
  })

  it('waits for a node another of your computers shared, shares nothing, and invites once the node and its key are here', async () => {
    const fake = fakeSharing()
    fake.awaited = [NODE]
    await show(shareTrip)
    // Whose node it is isn't known here yet: no button offers a link, and nothing is asked of the relay new nodes go through.
    expect(screen.queryByRole('button', { name: 'Copy invitation link' })).toBeNull()
    expect(button('Close')).toBeTruthy()
    expect(nameField()).toBeNull()
    expect(fake.asked).toEqual([])
    await wait(1100)
    expect(screen.getByText(NODE_WAITING).getAttribute('role')).toBe('status')
    expect(fake.calls).toEqual([])
    // Its rows arrive, and it is Ana's: the window waits for the key next.
    fake.awaited = []
    fake.nodes = [node({ keyed: false })]
    act(fake.emit)
    await settle()
    expect(screen.queryByText(NODE_WAITING)).toBeNull()
    expect(screen.getByText(KEY_WAITING)).toBeTruthy()
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
    // Then the key: the window invites.
    fake.nodes = [node()]
    act(fake.emit)
    await settle()
    expect(screen.queryByText(KEY_WAITING)).toBeNull()
    expect(button('Copy invitation link')).toHaveProperty('disabled', false)
  })

  it('becomes the members’ window when the node that arrived is someone else’s', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    fake.awaited = [NODE]
    await show(shareTrip)
    await wait(1100)
    expect(screen.getByText(NODE_WAITING)).toBeTruthy()
    fake.awaited = []
    fake.nodes = [
      node({
        you: BEA_PERSON,
        keyed: false,
        members: [
          { person: ANA_PERSON, role: 'edit', name: 'Ana Lima' },
          { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' },
        ],
      }),
    ]
    act(fake.emit)
    await settle()
    expect(screen.getByText('Only Ana Lima can invite people.')).toBeTruthy()
    expect(screen.queryByText(KEY_WAITING)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy invitation link' })).toBeNull()
  })

  it('shares nothing while the relay can’t be reached, says why, and shares once it answers', async () => {
    const fake = fakeSharing()
    fake.reachable = false
    await show(shareTrip)
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
    fireEvent.click(button('Copy invitation link'))
    await wait(1100)
    expect(screen.getByText(UNREACHABLE)).toBeTruthy()
    expect(fake.calls).toEqual([])
    // The relay answers: the window hears it, and the first link shares the node.
    fake.reachable = true
    act(fake.emit)
    await settle()
    expect(screen.queryByText(UNREACHABLE)).toBeNull()
    fireEvent.click(button('Copy invitation link'))
    await wait(20)
    expect(fake.calls).toEqual([
      ['share', NODE],
      ['invite', NODE],
    ])
    expect(written).toHaveBeenCalledWith(LINK)
  })

  it('stops asking whether the relay answers once the window closes', async () => {
    const fake = fakeSharing()
    await show(shareTrip)
    expect(fake.asked).toContain('reach')
    act(closeSharingDialog)
    await settle()
    expect(fake.asked.at(-1)).toBe('unreach')
  })

  it('asks for the recovery sheet’s check first', async () => {
    const fake = fakeSharing({ ...READY_VIEW, sheetConfirmed: false })
    fake.name = null
    await show(shareTrip)
    expect(screen.getByText('Check your recovery sheet in Settings › Identity before you share.')).toBeTruthy()
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
    expect(nameField()).toBeNull()
  })

  it('asks for an identity, and for a relay, where there is none', async () => {
    fakeSharing(NONE_VIEW)
    await show(shareTrip)
    expect(screen.getByText('Set up your identity in Settings › Identity before you share.')).toBeTruthy()
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
    cleanup()
    act(closeSharingDialog)
    const fake = fakeSharing()
    fake.relay = null
    await show(shareTrip)
    expect(screen.getByText('Add a relay in Settings › Sharing before you share.')).toBeTruthy()
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
  })

  it('says when the node can’t be shared', async () => {
    const fake = fakeSharing()
    fake.answers.share = { ok: false, reason: 'not-shareable' }
    await show(shareTrip)
    fireEvent.click(button('Copy invitation link'))
    await wait(20)
    expect(currentToast()?.text).toBe('This node can’t be shared.')
    expect(written).not.toHaveBeenCalled()
  })

  it('opens nothing where identity is off', async () => {
    fakeSharing({ available: false })
    await show(shareTrip)
    expect(dialog()).toBeNull()
  })
})

describe('A node’s link, opened', () => {
  const openLink = async () => {
    await show(() => {
      openJoin(LINK)
    })
  }

  /** The owner's Aleph answers: the request leaves the list and the node is here. */
  async function land(fake: ReturnType<typeof fakeSharing>) {
    fake.joins = []
    fake.nodes = [
      node({
        you: BEA_PERSON,
        members: [
          { person: ANA_PERSON, role: 'edit', name: 'Ana Lima' },
          { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' },
        ],
      }),
    ]
    act(fake.emit)
    await wait(20)
  }

  it('sends nothing until Open, then waits for the owner’s Aleph to answer', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    await openLink()
    expect(screen.getByRole('alertdialog').textContent).toContain('Open a shared node?')
    expect(fake.calls).toEqual([])
    fireEvent.click(button('Open'))
    await wait(20)
    expect(fake.calls).toEqual([['join', LINK]])
    expect(screen.getByRole('status').textContent).toBe('Waiting for the other person’s Aleph to answer…')
    fireEvent.click(button('Done'))
    expect(dialog()).toBeNull()
  })

  it('asks your name first when you have none', async () => {
    const fake = fakeSharing()
    fake.name = null
    await openLink()
    expect(nameField()).toBe(document.activeElement)
    expect(button('Open')).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Bea Sousa' } })
    fireEvent.click(button('Open'))
    await wait(20)
    expect(fake.calls).toEqual([
      ['setName', 'Bea Sousa'],
      ['join', LINK],
    ])
  })

  it('opens the node as a page once it is here, the window closed or not', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    await openLink()
    fireEvent.click(button('Open'))
    await wait(20)
    await land(fake)
    expect(currentToast()?.text).toBe('Trip plan is in Network, shared by Ana Lima')
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
    expect(dialog()).toBeNull()
  })

  it('says it too when the owner answers before the request is read back', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    await openLink()
    // The node is here before any read saw the request waiting.
    window.aleph.sharingJoin = () => {
      fake.nodes = [node({ you: BEA_PERSON })]
      fake.emit()
      return Promise.resolve(OK)
    }
    fireEvent.click(button('Open'))
    await wait(20)
    expect(currentToast()?.text).toBe('Trip plan is in Network, shared by Ana Lima')
  })

  it('says why when nobody will let you in', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    await openLink()
    fireEvent.click(button('Open'))
    await wait(20)
    fake.joins = fake.joins.map((join) => ({ ...join, state: 'used' as const, inviter: 'Ana' }))
    act(fake.emit)
    await wait(20)
    const words = 'This link no longer opens the node. Ask Ana to share it with you.'
    expect(screen.getByRole('status').textContent).toBe(words)
    expect(currentToast()?.text).toBe(words)
  })

  it('goes to a node you have, and asks nobody', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ you: BEA_PERSON })]
    await openLink()
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
    expect(dialog()).toBeNull()
    expect(fake.calls).toEqual([])
  })

  it('says nothing of a node that no request of yours brought', async () => {
    const fake = fakeSharing()
    await show()
    fake.nodes = [node({ you: BEA_PERSON })]
    act(fake.emit)
    await wait(20)
    expect(currentToast()).toBeNull()
    expect(jump).not.toHaveBeenCalled()
  })
})
