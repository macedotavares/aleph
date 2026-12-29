import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type {
  IdentityView,
  NetworkAction,
  NetworkAnswer,
  NetworkFailure,
  NetworkPerson,
  SharedJoin,
  SharedNodeDetails,
  SharingResult,
  SharingState,
} from '@aleph/shared'
import { ANA_PERSON, NONE_VIEW, READY_VIEW, SHEET_WORDS } from '../../test-support/identity-bridge.js'
import { publishedCalls } from '../hooks/usePublished.js'
import { identityCalls } from '../hooks/useIdentity.js'
import { followSharing } from '../services/shared-nodes.js'
import { onPublishOpen, type PublishOpen } from '../lib/publish-open.js'
import { closeSharingDialog, openJoin, showShare } from '../lib/sharing-dialogs.js'
import { currentToast, dismissToast } from '../lib/toast.js'
import { LOOKS_AFTER_MS } from '../hooks/useSharePerson.js'
import { SharingDialogs } from './SharingDialogs.js'

// The Share and Join windows (docs/plans/shared-node.md, step 9): each state
// the plan lists, with its words, over a stand-in for the sharing service.
// Every name and address here is invented.

const jump = vi.fn(() => Promise.resolve())
/** What the shared node is called. */
let called = 'Trip plan'
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: jump }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => Promise.resolve({ id, content: called, kind: null }),
    getBlockAncestors: () => Promise.resolve([]),
  },
}))

const NODE = 'ab000000-0000-4000-a000-000000000001'
const ROOM = 'c'.repeat(64)
const BEA_PERSON = 'be'.repeat(32)
const LINK = `aleph://join?r=wss%3A%2F%2Frelay.example&n=${ROOM}&i=${'d'.repeat(32)}&s=${'e'.repeat(64)}`
const OK: SharingResult = { ok: true }
const BEA: NetworkPerson = { person: BEA_PERSON, name: 'Bea Sousa', handle: 'bea', domain: 'aleph.example', known: false, blocked: false }

function node(over: Partial<SharedNodeDetails> = {}): SharedNodeDetails {
  return {
    node: NODE,
    title: 'Trip plan',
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
    ...over,
  }
}

/** The stand-in the case stood up last, whose state the window is sent as it loads. */
let current: ReturnType<typeof fakeSharing> | null = null

/** The sharing service as the preload bridge shows it: what the test sets, and the calls a window made. */
function fakeSharing(view: IdentityView = READY_VIEW) {
  const listeners = new Set<(state: SharingState) => void>()
  const linkListeners = new Set<(link: string) => void>()
  const fake = {
    name: 'Ana Lima' as string | null,
    relay: 'wss://relay.example' as string | null,
    reachable: true,
    nodes: [] as SharedNodeDetails[],
    /** The shared nodes this computer holds no document of yet. */
    awaited: [] as string[],
    joins: [] as SharedJoin[],
    /** The people Ana shares with, and who each handle names at the instance. */
    people: [] as NetworkPerson[],
    handles: {} as Record<string, NetworkPerson>,
    refuse: null as NetworkFailure | null,
    /** Whether Ana holds a handle at an instance. */
    hasHandle: true,
    answers: {} as { share?: SharingResult; join?: SharingResult },
    calls: [] as Array<[string, ...unknown[]]>,
    /** The questions whether the relay answers, apart from the calls that change something. */
    asked: [] as string[],
    /** The main process sends every window the state, whole. */
    emit: () => {
      for (const listener of listeners) listener({ nodes: fake.nodes, joins: fake.joins, requests: [], people: fake.people })
    },
    openLink: (link: string) => {
      for (const listener of linkListeners) listener(link)
    },
  }
  const call = (name: string, ...args: unknown[]) => {
    fake.calls.push([name, ...args])
  }
  let shownView = view
  vi.stubGlobal('aleph', {
    identity: true,
    identityState: () => Promise.resolve(shownView),
    identityCreate: (passphrase: string | null) => {
      call('create', passphrase)
      shownView = READY_VIEW
      return Promise.resolve({ ok: true, words: SHEET_WORDS })
    },
    onIdentityChanged: () => () => {},
    publishedState: () =>
      Promise.resolve({
        on: true,
        defaultInstance: 'aleph.example',
        accounts: fake.hasHandle ? [{ domain: 'aleph.example', handle: 'ana', author: ANA_PERSON, registration: 'open' }] : [],
        name: fake.name,
        changed: [],
        left: 0,
        progress: null,
      }),
    onPublishedChanged: () => () => {},
    onSharingChanged: (callback: (state: SharingState) => void) => {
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
        fake.joins = [{ room: ROOM, relay: 'wss://relay.example', requested_at: '2026-12-26T09:00:00Z', state: 'waiting' }]
        fake.emit()
      }
      return Promise.resolve(answer)
    },
    sharingNetwork: (action: NetworkAction): Promise<NetworkAnswer> => {
      call('network', action)
      if (fake.refuse !== null) return Promise.resolve({ ok: false, reason: fake.refuse })
      if (action.do === 'find') {
        const person = fake.handles[action.typed]
        return Promise.resolve(person === undefined ? { ok: false, reason: 'nobody' } : { ok: true, person })
      }
      if (action.do !== 'share') return Promise.resolve({ ok: true })
      const [held = node()] = fake.nodes
      const person = [...fake.people, ...Object.values(fake.handles)].find((one) => one.person === action.person)
      const { name, handle, domain } = person ?? BEA
      fake.nodes = [
        {
          ...held,
          members: [...held.members, { person: action.person, role: action.role, name: name ?? '', handle: handle ?? '', domain: domain ?? '', waiting: true }],
        },
      ]
      fake.emit()
      return Promise.resolve({ ok: true, node: NODE })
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
const linkField = () => screen.getByPlaceholderText('Paste an invitation link…')
const UNREACHABLE = 'Aleph can’t reach the relay at relay.example. The link is ready once it does.'
const KEY_WAITING = 'Waiting for Aleph on your other computer… Once it’s open there, you can invite people from here too.'
const NODE_WAITING = 'Getting this shared node from the relay… You’ll see who’s in it once it’s here.'

const shareTrip = () => {
  // The window itself: the set-up before a first one is `PublishHost.share.test.tsx`'s.
  showShare(NODE)
}
const join = () => {
  openJoin()
}

/** The app's sharing windows mounted, the identity read and the state the main process sends at the load heard, then `open`. */
async function show(open?: () => void) {
  await identityCalls.refresh()
  await publishedCalls.state()
  followSharing()
  if (current !== null && [current.nodes, current.joins, current.people].some((held) => held.length > 0)) current.emit()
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

/** The people of the Share window, a line each as it reads. */
const lines = () => Array.from(screen.getByRole('list', { name: 'People' }).querySelectorAll('li'), (li) => li.textContent)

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

  it('keeps a long name to one line, the whole of it in the title’s tooltip', async () => {
    fakeSharing()
    called = 'Trip plan '.repeat(50).trim()
    try {
      await show(shareTrip)
      const title = screen.getByText(`Share ${called}`)
      expect(title.className).toBe('confirm-title-line')
      expect(title.title).toBe(`Share ${called}`)
    } finally {
      called = 'Trip plan'
    }
  })

  it('keeps the name, shares the node, copies the link and says so', async () => {
    const fake = fakeSharing()
    fake.name = null
    await show(shareTrip)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Ana Lima' } })
    fireEvent.click(button('Copy invitation link'))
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
    expect(lines()).toEqual(['AAna Lima (you)Owner', 'Invitation · not used yetCancel invitation'])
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
    expect(lines()).toEqual(['AAna Lima (you)Owner', 'BBea SousaCan edit', 'Invitation · not used yetCancel invitation'])
    fireEvent.click(button('Cancel invitation'))
    await settle()
    expect(fake.calls).toEqual([['cancelInvite', NODE, invitation.id]])
    expect(lines()).toEqual(['AAna Lima (you)Owner', 'BBea SousaCan edit'])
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
    expect(lines()).toEqual(['AAna LimaOwner', 'BBea Sousa (you)Can edit'])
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
    expect(lines()).toEqual(['AAna Lima (you)Owner'])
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

describe('naming someone in Share…', () => {
  const field = () => screen.getByLabelText<HTMLInputElement>('Share with')
  const write = (value: string) => {
    fireEvent.change(field(), { target: { value } })
  }
  const enter = async () => {
    fireEvent.keyDown(field(), { key: 'Enter' })
    await wait(20)
  }
  /** Long enough for the typing to have rested, and the handle to have been looked up. */
  const rest = () => wait(LOOKS_AFTER_MS + 50)
  const offered = () => screen.queryByRole('list', { name: 'People you share with' })
  const asked = (fake: ReturnType<typeof fakeSharing>) => fake.calls.map(([, action]) => (action as NetworkAction).do)
  const CAI: NetworkPerson = { ...BEA, person: 'ca'.repeat(32), name: 'Cai Rocha', handle: 'cai', known: true }

  it('shows whoever the handle names once the typing rests, adds them at Enter, and shares at the one Share', async () => {
    const fake = fakeSharing()
    fake.handles = { '@bea': BEA }
    await show(shareTrip)
    // Typing starts in the field, and with nobody waiting the window's button is Done.
    expect(document.activeElement).toBe(field())
    expect(button('Done')).toHaveProperty('disabled', false)
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    write('@be')
    write('@bea')
    expect(fake.calls).toEqual([])
    await rest()
    expect(fake.calls).toEqual([['network', { do: 'find', typed: '@bea' }]])
    expect(offered()?.textContent).toBe('BBea Sousa@bea@aleph.exampleFirst time sharing with them')
    // Found, and not in the list: the window's button won't pass over the handle.
    expect(button('Share')).toHaveProperty('disabled', true)
    await enter()
    expect(offered()).toBeNull()
    expect(field().value).toBe('')
    expect(lines()).toEqual(['AAna Lima (you)Owner', 'BBea Sousa@bea@aleph.exampleNot shared yet'])
    // Nothing has left yet.
    expect(asked(fake)).toEqual(['find'])
    expect(button('Cancel')).toBeTruthy()
    fireEvent.click(button('Share'))
    await wait(20)
    expect(fake.calls.slice(1)).toEqual([['network', { do: 'share', node: NODE, person: BEA_PERSON, role: 'edit' }]])
    expect(dialog()).toBeNull()
    expect(currentToast()?.text).toBe('Shared with Bea Sousa')
    // Opened again, it lists them as in the node, and nobody waits.
    act(shareTrip)
    await settle()
    expect(lines()).toEqual(['AAna Lima (you)Owner', 'BBea Sousa@bea@aleph.exampleHasn’t accepted yet'])
    expect(button('Done')).toBeTruthy()
  })

  it('shares with everyone in the list at one press, and with nobody taken off it', async () => {
    const fake = fakeSharing()
    fake.people = [{ ...BEA, known: true }, CAI, { ...CAI, person: 'da'.repeat(32), name: 'Dan Reis', handle: 'dan' }]
    await show(shareTrip)
    for (const name of ['bea', 'rocha', 'dan']) {
      write(name)
      await enter()
    }
    fireEvent.click(button('Don’t share with Cai Rocha'))
    expect(lines()).toHaveLength(3)
    // Enter in the empty field presses the window's button.
    await enter()
    expect(fake.calls.map(([, action]) => action)).toEqual([
      { do: 'share', node: NODE, person: BEA_PERSON, role: 'edit' },
      { do: 'share', node: NODE, person: 'da'.repeat(32), role: 'edit' },
    ])
    expect(currentToast()?.text).toBe('Shared with Bea Sousa and Dan Reis')
  })

  it('shares with nobody when the window is cancelled', async () => {
    const fake = fakeSharing()
    fake.people = [CAI]
    await show(shareTrip)
    write('cai')
    await enter()
    fireEvent.click(button('Cancel'))
    await wait(20)
    expect(dialog()).toBeNull()
    expect(fake.calls).toEqual([])
    act(shareTrip)
    await settle()
    expect(lines()).toEqual(['AAna Lima (you)Owner'])
  })

  it('keeps whoever couldn’t be shared with in the list, with why, and tries again', async () => {
    const fake = fakeSharing()
    fake.people = [CAI]
    await show(shareTrip)
    write('cai')
    await enter()
    fake.refuse = 'unreachable'
    fireEvent.click(button('Share'))
    await wait(20)
    expect(screen.getByRole('alert').textContent).toBe('Aleph can’t reach the relay. Try again in a moment.')
    expect(lines().at(-1)).toBe('CCai Rocha@cai@aleph.exampleNot shared yet')
    fake.refuse = null
    fireEvent.click(button('Share'))
    await wait(20)
    expect(dialog()).toBeNull()
  })

  it('looks a handle up at Enter without waiting, and drops an answer to words that changed', async () => {
    const fake = fakeSharing()
    fake.handles = { '@bea': BEA }
    await show(shareTrip)
    write('@bea')
    fireEvent.keyDown(field(), { key: 'Enter' })
    write('@be')
    await wait(20)
    expect(lines()).toHaveLength(1)
    await enter()
    expect(screen.getByText('Nobody has that handle. Check how it’s spelled.')).toBeTruthy()
    write('@bea')
    expect(screen.queryByText(/Nobody has that handle/)).toBeNull()
    await enter()
    expect(lines()).toHaveLength(2)
    expect(asked(fake)).toEqual(['find', 'find', 'find'])
  })

  it('offers the people shared with before, by handle and by name, and a click adds one', async () => {
    const fake = fakeSharing()
    fake.people = [{ ...BEA, known: true }, CAI, { ...BEA, person: 'da'.repeat(32), name: 'Dan', handle: 'beaver', known: false, blocked: true }]
    await show(shareTrip)
    expect(offered()).toBeNull()
    write('be')
    expect(offered()?.textContent).toBe('BBea Sousa@bea@aleph.example')
    // Nobody has the handle "be" itself, which isn't said over someone it could mean.
    await rest()
    expect(screen.queryByText(/Nobody has that handle/)).toBeNull()
    write('rocha')
    fireEvent.click(screen.getByRole('button', { name: /Cai Rocha/ }))
    expect(lines().at(-1)).toBe('CCai Rocha@cai@aleph.exampleNot shared yet')
    // Someone in the list already isn't offered again.
    write('rocha')
    expect(offered()).toBeNull()
  })

  it('says when someone is in the node or in the list already', async () => {
    const fake = fakeSharing()
    fake.handles = { '@bea': { ...BEA, known: true }, '@cai': CAI }
    fake.nodes = [node({ members: [...node().members, { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' }] })]
    await show(shareTrip)
    write('@bea')
    await enter()
    expect(screen.getByText('Bea Sousa is in this node already.')).toBeTruthy()
    for (let press = 0; press < 2; press++) {
      write('@cai')
      await enter()
    }
    expect(screen.getByText('Cai Rocha is in the list already.')).toBeTruthy()
  })

  it('keeps your name first, the first time', async () => {
    const fake = fakeSharing()
    fake.name = null
    fake.handles = { '@bea': { ...BEA, known: true } }
    await show(shareTrip)
    expect(field().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Ana Lima' } })
    expect(field().disabled).toBe(false)
    write('@bea')
    await enter()
    await enter()
    expect(fake.calls.map(([name]) => name)).toEqual(['network', 'setName', 'network'])
  })

  it.each([
    ['bad-handle', 'That isn’t a handle. One looks like @name.'],
    ['yourself', 'That’s your own handle.'],
    ['instance-away', 'Aleph can’t reach your instance to look them up. Try again in a moment.'],
    ['elsewhere', 'That person is on another instance. You can only share with people on yours for now. Send them an invitation link instead.'],
    ['failed', 'Aleph couldn’t share this node. Try again.'],
  ] as const)('says why nobody was found, once the typing rests: %s', async (reason, words) => {
    const fake = fakeSharing()
    fake.refuse = reason
    await show(shareTrip)
    write('@bea')
    await rest()
    expect(screen.getByText(words).getAttribute('role')).toBe('status')
    // What was typed stays, to be mended.
    expect(field().value).toBe('@bea')
  })

  it('waits while the relay is away for a node that isn’t shared, and names people in one that is', async () => {
    const fake = fakeSharing()
    fake.reachable = false
    await show(shareTrip)
    expect(field().disabled).toBe(true)
    act(closeSharingDialog)
    fake.nodes = [node({ online: false })]
    act(fake.emit)
    act(shareTrip)
    await settle()
    expect(field().disabled).toBe(false)
  })

  it('is the owner’s alone, and waits for the node’s key on their other computer', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ keyed: false })]
    await show(shareTrip)
    expect(field().disabled).toBe(true)
    fake.nodes = [node({ you: BEA_PERSON })]
    act(fake.emit)
    await settle()
    expect(screen.queryByLabelText('Share with')).toBeNull()
  })

  it('offers a handle in the field’s place to someone with none, who can still send a link', async () => {
    const fake = fakeSharing()
    fake.hasHandle = false
    await show(shareTrip)
    expect(screen.queryByLabelText('Share with')).toBeNull()
    expect(screen.getByText('To share with someone by their handle, you need one too. Without one, send an invitation link.')).toBeTruthy()
    expect(button('Copy invitation link')).toHaveProperty('disabled', false)
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((open) => heard.push(open))
    fireEvent.click(button('Get a handle…'))
    stop()
    expect(heard).toEqual([{ blockId: NODE, at: 'share', forHandle: true }])
    expect(dialog()).toBeNull()
  })

  it('lists a hundred people', async () => {
    const fake = fakeSharing()
    const members = Array.from({ length: 100 }, (_, i) => ({
      person: i.toString(16).padStart(64, '0'),
      role: 'edit' as const,
      name: `Person ${String(i + 1)}`,
    }))
    fake.nodes = [node({ members: [{ person: ANA_PERSON, role: 'edit', name: 'Ana Lima' }, ...members] })]
    await show(shareTrip)
    expect(lines()).toHaveLength(101)
  })
})

describe('Join a shared node…', () => {
  async function send(link = LINK) {
    fireEvent.change(linkField(), { target: { value: link } })
    fireEvent.keyDown(linkField(), { key: 'Enter' })
    await wait(20)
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

  it('takes a pasted link, and waits for the owner’s Aleph to answer', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    await show(join)
    expect(screen.getByRole('alertdialog').textContent).toContain('Join a shared node')
    expect(linkField()).toBe(document.activeElement)
    expect(button('Join')).toHaveProperty('disabled', true)
    await send()
    expect(fake.calls).toEqual([['join', LINK]])
    expect(screen.getByText('Waiting for the other person’s Aleph to answer…')).toBeTruthy()
    expect(linkField()).toHaveProperty('value', '')
  })

  it('names who it waits for when it knows', async () => {
    const fake = fakeSharing()
    fake.joins = [{ room: ROOM, relay: 'wss://relay.example', requested_at: '2026-12-26T09:00:00Z', state: 'waiting', inviter: 'Ana' }]
    await show(join)
    expect(screen.getByText('Waiting for Ana’s Aleph to answer…')).toBeTruthy()
  })

  it('asks your name first when you have none', async () => {
    const fake = fakeSharing()
    fake.name = null
    await show(join)
    expect(nameField()).toBe(document.activeElement)
    fireEvent.change(linkField(), { target: { value: LINK } })
    expect(button('Join')).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Bea Sousa' } })
    fireEvent.click(button('Join'))
    await wait(20)
    expect(fake.calls).toEqual([
      ['setName', 'Bea Sousa'],
      ['join', LINK],
    ])
  })

  it('takes a name alone from someone with nothing set up, and makes their key as they join', async () => {
    const fake = fakeSharing(NONE_VIEW)
    fake.name = null
    await show(join)
    expect(screen.queryByText(/Set up your identity/)).toBeNull()
    expect(screen.queryByLabelText('Passphrase')).toBeNull()
    fireEvent.change(linkField(), { target: { value: LINK } })
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Bea Sousa' } })
    // Nothing is made until they join.
    expect(fake.calls).toEqual([])
    fireEvent.click(button('Join'))
    await wait(20)
    expect(fake.calls).toEqual([
      ['create', null],
      ['setName', 'Bea Sousa'],
      ['join', LINK],
    ])
    // The recovery sheet waits for the first node they share.
    expect(screen.getByRole('alertdialog').textContent).not.toContain('recovery sheet')
    expect(screen.getByText('Waiting for the other person’s Aleph to answer…')).toBeTruthy()
  })

  it('asks for a passphrase too where the computer has no key store', async () => {
    const fake = fakeSharing({ ...NONE_VIEW, keyStore: 'passphrase' })
    fake.name = null
    await show(join)
    expect(nameField()).toBe(document.activeElement)
    fireEvent.change(linkField(), { target: { value: LINK } })
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Bea Sousa' } })
    expect(button('Join')).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'a long passphrase' } })
    fireEvent.change(screen.getByLabelText('Type it again'), { target: { value: 'a long passphrasf' } })
    fireEvent.click(button('Join'))
    expect(screen.getByRole('alert').textContent).toBe('The two don’t match.')
    expect(fake.calls).toEqual([])
    fireEvent.change(screen.getByLabelText('Type it again'), { target: { value: 'a long passphrase' } })
    fireEvent.click(button('Join'))
    await wait(20)
    expect(fake.calls[0]).toEqual(['create', 'a long passphrase'])
    expect(fake.calls.at(-1)).toEqual(['join', LINK])
    expect(screen.queryByLabelText('Passphrase')).toBeNull()
  })

  it('makes no second key when the first link was refused', async () => {
    const fake = fakeSharing(NONE_VIEW)
    fake.name = null
    fake.answers.join = { ok: false, reason: 'bad-link' }
    await show(join)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Bea Sousa' } })
    await send('https://example.org')
    expect(screen.getByRole('alert').textContent).toBe('That isn’t an invitation link.')
    fake.answers.join = OK
    await send()
    expect(fake.calls.map(([name]) => name)).toEqual(['create', 'setName', 'join', 'join'])
  })

  it('sends someone whose workspace holds an identity already to Settings', async () => {
    const fake = fakeSharing({ ...NONE_VIEW, folderIdentity: { person: ANA_PERSON, madeOn: 'Studio Mac' } })
    await show(join)
    await send()
    expect(screen.getByText('Set up your identity in Settings › Identity before you join.')).toBeTruthy()
    expect(fake.calls).toEqual([])
  })

  it('can be closed, and the request goes on', async () => {
    const fake = fakeSharing()
    await show(join)
    await send()
    fireEvent.click(button('Close'))
    expect(dialog()).toBeNull()
    expect(fake.calls).toEqual([['join', LINK]])
    act(join)
    await settle()
    expect(screen.getByText('Waiting for the other person’s Aleph to answer…')).toBeTruthy()
  })

  it('says the node joined, and opens it as a page', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    await show(join)
    await send()
    await land(fake)
    expect(currentToast()?.text).toBe('Trip plan is on today’s page, shared with Ana Lima')
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
    expect(dialog()).toBeNull()
  })

  it('says so when the node lands after the window was closed', async () => {
    const fake = fakeSharing()
    await show(join)
    await send()
    fireEvent.click(button('Close'))
    await land(fake)
    expect(currentToast()?.text).toBe('Trip plan is on today’s page, shared with Ana Lima')
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
  })

  it('says it too when the owner answers before the request is read back', async () => {
    const fake = fakeSharing()
    await show(join)
    fireEvent.change(linkField(), { target: { value: LINK } })
    // The node is here before any read saw the request waiting.
    window.aleph.sharingJoin = () => {
      fake.nodes = [node({ you: BEA_PERSON })]
      fake.emit()
      return Promise.resolve(OK)
    }
    fireEvent.keyDown(linkField(), { key: 'Enter' })
    await wait(20)
    expect(currentToast()?.text).toBe('Trip plan is on today’s page, shared with Ana Lima')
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

  for (const [state, words] of [
    ['used', 'This invitation was used already. Ask Ana for a new one.'],
    ['ended', 'This invitation ended after seven days. Ask Ana for a new one.'],
  ] as const) {
    it(`says when the invitation is ${state}, until you dismiss it`, async () => {
      const fake = fakeSharing()
      fake.joins = [{ room: ROOM, relay: 'wss://relay.example', requested_at: '2026-12-18T09:00:00Z', state, inviter: 'Ana' }]
      await show(join)
      expect(screen.getByText(words)).toBeTruthy()
      fireEvent.click(button('Dismiss'))
      await settle()
      expect(fake.calls).toEqual([['dismissJoin', ROOM]])
      expect(screen.queryByText(words)).toBeNull()
    })
  }

  it('asks the person who invited you, when it doesn’t know their name', async () => {
    const fake = fakeSharing()
    fake.joins = [{ room: ROOM, relay: 'wss://relay.example', requested_at: '2026-12-18T09:00:00Z', state: 'ended' }]
    await show(join)
    expect(screen.getByText('This invitation ended after seven days. Ask the person who invited you for a new one.')).toBeTruthy()
  })

  it('refuses text that is no invitation, and a node you’re in', async () => {
    const fake = fakeSharing()
    await show(join)
    fake.answers.join = { ok: false, reason: 'bad-link' }
    await send('https://example.org')
    expect(screen.getByRole('alert').textContent).toBe('That isn’t an invitation link.')
    fake.answers.join = { ok: false, reason: 'already-member' }
    await send()
    expect(screen.getByRole('alert').textContent).toBe('You’re in this shared node already.')
  })

  it('opens with the link filled in when one is opened outside the app', async () => {
    const fake = fakeSharing()
    await show()
    act(() => {
      fake.openLink(LINK)
    })
    await settle()
    expect(linkField()).toHaveProperty('value', LINK)
    // Nothing is sent until the person says so.
    expect(fake.calls).toEqual([])
  })
})
