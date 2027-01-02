// The sharing windows over a stand-in for the sharing service
// (docs/plans/shared-node.md, step 9): the main process's answers as a test
// sets them, the calls a window made, and what the windows show. The Share
// window's tests and the Join window's stand on it. Every name and address
// here is invented.

import { afterEach, beforeEach, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { formatLinkPart } from '@aleph/shared'
import type {
  IdentityView,
  LinkWait,
  NetworkAction,
  NetworkAnswer,
  NetworkFailure,
  NetworkPerson,
  PublishingResult,
  PublishPlan,
  SharedEnding,
  RelayApart,
  SharedJoin,
  SharedNodeDetails,
  SharingResult,
  SharingState,
} from '@aleph/shared'
import { SharingDialogs } from '../src/components/SharingDialogs.js'
import { publishedCalls } from '../src/hooks/usePublished.js'
import { identityCalls } from '../src/hooks/useIdentity.js'
import { followSharing } from '../src/services/shared-nodes.js'
import { closeSharingDialog, openJoin, showShare } from '../src/lib/sharing-dialogs.js'
import { currentToast, dismissToast } from '../src/lib/toast.js'
import { ANA_PERSON, READY_VIEW, SHEET_WORDS } from './identity-bridge.js'

export const NODE = 'ab000000-0000-4000-a000-000000000001'
export const ROOM = 'c'.repeat(64)
export const BEA_PERSON = 'be'.repeat(32)
export const LINK = `aleph://join?r=wss%3A%2F%2Frelay.example&n=${ROOM}&i=${'d'.repeat(32)}&s=${'e'.repeat(64)}`
export const PRIVATE_LINK = `https://aleph.example/@ana/${NODE}#secret`
/** The same as Aleph takes it, with a part of the right length. */
export const OPENABLE_LINK = `https://aleph.example/@ana/${NODE}#${formatLinkPart({ secret: new Uint8Array(32).fill(7), fingerprint: new Uint8Array(16).fill(8) })}`
export const OK: SharingResult = { ok: true }
export const BEA: NetworkPerson = { person: BEA_PERSON, name: 'Bea Sousa', handle: 'bea', domain: 'aleph.example', known: false, blocked: false }

export function node(over: Partial<SharedNodeDetails> = {}): SharedNodeDetails {
  return {
    node: NODE,
    title: 'Trip plan',
    relay: 'wss://relay.example',
    online: true,
    apart: null,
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
export function fakeSharing(view: IdentityView = READY_VIEW) {
  const listeners = new Set<(state: SharingState) => void>()
  const linkListeners = new Set<(link: string) => void>()
  const fake = {
    name: 'Ana Lima' as string | null,
    relay: 'wss://relay.example' as string | null,
    reachable: true,
    apart: null as RelayApart | null,
    nodes: [] as SharedNodeDetails[],
    /** The shared nodes this computer holds no document of yet. */
    awaited: [] as string[],
    joins: [] as SharedJoin[],
    /** The notices of nodes no longer shared with Ana, each with the copy she keeps where she keeps one. */
    ended: [] as SharedEnding[],
    /** The copy a leave answers with, null where Ana keeps nothing. */
    copy: null as string | null,
    /** The people Ana shares with, and who each handle names at the instance. */
    people: [] as NetworkPerson[],
    handles: {} as Record<string, NetworkPerson>,
    refuse: null as NetworkFailure | null,
    /** What the node's link waits for once a choice was made. */
    linkWaits: null as LinkWait | null,
    /** Who another window shared the node with meanwhile. */
    already: [] as string[],
    answers: {} as { share?: SharingResult; join?: SharingResult },
    calls: [] as Array<[string, ...unknown[]]>,
    /** What opening a private link answers, and whether its node is here already. */
    openedLink: { ok: true, node: NODE } as NetworkAnswer | (() => Promise<NetworkAnswer>),
    linkIsHere: false,
    /** What a yes to an invitation answers, where a test says. */
    accepted: null as (() => Promise<NetworkAnswer>) | null,
    /** The public copy of the node, as publishing answers for it, and what each call of publishing's answers. */
    plan: null as PublishPlan | null,
    sends: { ok: true, value: { address: '', sent: 1, removed: 0 } } as PublishingResult<{ address: string; sent: number; removed: number }>,
    /** The questions whether the relay answers, apart from the calls that change something. */
    asked: [] as string[],
    /** The main process sends every window the state, whole. */
    emit: () => {
      for (const listener of listeners) listener({ nodes: fake.nodes, joins: fake.joins, requests: [], people: fake.people, ended: fake.ended })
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
        accounts: [{ domain: 'aleph.example', handle: 'ana', author: ANA_PERSON, registration: 'open' }],
        name: fake.name,
        changed: [],
        left: 0,
        progress: null,
        operates: [],
      }),
    onPublishedChanged: () => () => {},
    publishedPlan: () => Promise.resolve(fake.plan === null ? { ok: false, reason: 'not-publishable' } : { ok: true, value: fake.plan }),
    publishedUnpublishPlan: () =>
      Promise.resolve({ ok: true, value: { root: NODE, title: 'Trip plan', nodes: fake.plan?.nodes ?? 1, kept: 0, keptBy: null, takenDownBy: null } }),
    publishedSend: (id: string, quiet: boolean) => {
      call('send', id, quiet)
      if (fake.sends.ok && fake.plan !== null) fake.plan = { ...fake.plan, state: 'in-step', changed: 0, fresh: 0, gone: 0 }
      return Promise.resolve(fake.sends)
    },
    publishedUnpublish: (id: string) => {
      call('unpublish', id)
      return Promise.resolve({ ok: true, value: { removed: 1 } })
    },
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
      return Promise.resolve(fake.relay === null ? { ok: false, reason: 'no-relay' } : { ok: true, online: fake.reachable, apart: fake.apart })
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
        const made = node({ node: id, online: fake.reachable, opened: fake.reachable, members: [{ person: ANA_PERSON, role: 'edit' }] })
        fake.nodes = [...fake.nodes.filter((held) => held.node !== id), made]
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
      if (action.do === 'open-link') {
        if (fake.linkIsHere) return Promise.resolve({ ok: true, node: NODE })
        if (action.here === true) return Promise.resolve({ ok: true })
        return typeof fake.openedLink === 'function' ? fake.openedLink() : Promise.resolve(fake.openedLink)
      }
      if (action.do === 'find') {
        const person = fake.handles[action.typed]
        return Promise.resolve(person === undefined ? { ok: false, reason: 'nobody' } : { ok: true, person })
      }
      if (action.do === 'told') {
        fake.ended = fake.ended.filter((ending) => ending.node !== action.node)
        fake.emit()
      }
      const [held = node()] = fake.nodes
      if (action.do === 'leave') return Promise.resolve({ ok: true, node: held.node, copy: fake.copy })
      if (action.do === 'role') {
        fake.nodes = [{ ...held, members: held.members.map((member) => (member.person === action.person ? { ...member, role: action.role } : member)) }]
        fake.emit()
      }
      if (action.do === 'release') {
        fake.nodes = [{ ...held, linkBehind: { fresh: 0, changed: 0, gone: 0 } }]
        fake.emit()
      }
      if (action.do === 'copy-link') return Promise.resolve({ ok: true, node: held.node, link: PRIVATE_LINK })
      if (action.do === 'link') {
        const { link: _before, ...rest } = held
        const members = held.members.filter((member) => member.byLink !== true || action.keep.includes(member.person))
        fake.nodes = [
          { ...rest, members, ...(action.to === 'people' ? {} : { link: action.to }), ...(fake.linkWaits === null ? {} : { linkWaits: fake.linkWaits }) },
        ]
        fake.emit()
      }
      if (action.do === 'accept' && fake.accepted !== null) return fake.accepted()
      if (action.do !== 'share') return Promise.resolve({ ok: true })
      if (fake.already.includes(action.person)) return Promise.resolve({ ok: false, reason: 'already-member' })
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

export const written = vi.fn((_text: string) => Promise.resolve())
export const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))
export const settle = () => wait(0)
export const button = (name: string) => screen.getByRole('button', { name })
export const dialog = () => screen.queryByRole('alertdialog')
export const nameField = () => screen.queryByLabelText('Your name, as others see it')
export const linkField = () => screen.getByPlaceholderText('Paste a link to a shared node…')
export const UNREACHABLE = 'Aleph can’t reach the relay at relay.example. The link is ready once it does.'
export const KEY_WAITING = 'Waiting for Aleph on your other computer… Once it’s open there, you can invite people from here too.'
export const NODE_WAITING = 'Getting this shared node from the relay… You’ll see who’s in it once it’s here.'

export const shareTrip = () => {
  // The window itself: the set-up before a first one is `PublishHost.share.test.tsx`'s.
  showShare(NODE)
}
export const join = () => {
  openJoin()
}

/** The app's sharing windows mounted, the identity read and the state the main process sends at the load heard, then `open`. */
export async function show(open?: () => void) {
  await identityCalls.refresh()
  await publishedCalls.state()
  followSharing()
  if (current !== null && [current.nodes, current.joins, current.people, current.ended].some((held) => held.length > 0)) current.emit()
  render(<SharingDialogs />)
  await settle()
  if (open !== undefined) {
    act(open)
    await settle()
  }
}

/** Each test starts with a clipboard to write to, and leaves no window, stand-in or toast behind. */
export function resetSharingWindow(): void {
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
}
