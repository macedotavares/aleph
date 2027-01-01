import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { IdentityView, NetworkAction, NetworkAnswer, NetworkPerson, NetworkRequest, PublishedEntry, SharedNodeDetails, SharingState } from '@aleph/shared'
import { ANA_PERSON, NONE_VIEW, READY_VIEW } from '../../test-support/identity-bridge.js'
import { identityCalls } from '../hooks/useIdentity.js'
import { useUnseenRequest } from '../hooks/useUnseenRequest.js'
import { closeSharingDialog, useSharingDialog } from '../lib/sharing-dialogs.js'
import { currentToast, dismissToast } from '../lib/toast.js'
import { onPublishOpen, type PublishOpen } from '../lib/publish-open.js'
import { refreshPublished } from '../services/published-data-service.js'
import { followSharing } from '../services/shared-nodes.js'
import { NetworkView } from './NetworkView.js'
import { SharedPageLine } from './SharedPageLine.js'
import { SectionButton } from './SectionButton.js'

// Network (docs/plans/network-1-people.md, step 1a.5): each state the page
// has, the words a person can give a request, and the sidebar's count and
// dot, over a stand-in for the sharing service. The rows themselves are the
// row primitive's, which the e2e spec opens. Every name here is invented.

const jump = vi.fn(() => Promise.resolve())
/** The nodes the person's outline holds nowhere, as their rows under the Shared node and the title's hook tell it. */
const unplaced = vi.hoisted(() => new Set<string>())
vi.mock('../hooks/useNotPlaced.js', () => ({ useNotPlaced: (node: string) => unplaced.has(node) }))
/** The instance each of the person's own nodes is public on, as its mark says. */
const marks = vi.hoisted(() => new Map<string, string>())
vi.mock('../hooks/useBlock.js', () => ({ useBlock: (node: string) => ({ block: { id: node, content: '', kind: null, published: marks.get(node) } }) }))
vi.mock('../contexts/NavigationContext.js', () => ({
  useNavigationContext: () => ({ jumpToBlock: jump, activeSection: 'home', navigateToSection: vi.fn() }),
}))
vi.mock('./outliner/OutlinerShell.js', () => ({ OutlinerShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('./NetworkRows.js', () => ({
  NetworkRows: ({
    nodes,
    elsewhere = [],
    about,
    end,
  }: {
    nodes: SharedNodeDetails[]
    elsewhere?: string[]
    about?: (node: SharedNodeDetails, notPlaced: boolean) => string | undefined
    end?: (node: SharedNodeDetails) => ReactNode
  }) =>
    nodes.map((node) => (
      <div key={node.node} data-testid="row" data-elsewhere={elsewhere.includes(node.node)}>
        {node.title} {about?.(node, unplaced.has(node.node))}
        {end?.(node)}
      </div>
    )),
}))

const BEA: NetworkPerson = { person: 'be'.repeat(32), name: 'Bea Sousa', handle: 'bea', domain: 'aleph.example', known: false, blocked: false }
const id = (n: number): string => `ab000000-0000-4000-a000-${n.toString(16).padStart(12, '0')}`

function node(n: number, title: string, over: Partial<SharedNodeDetails> = {}): SharedNodeDetails {
  return {
    node: id(n),
    title,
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
const fromBea = (n: number, title: string): SharedNodeDetails =>
  node(n, title, {
    owner: BEA.person,
    members: [
      { person: BEA.person, role: 'edit', name: 'Bea Sousa' },
      { person: ANA_PERSON, role: 'edit', name: 'Ana Lima' },
    ],
  })
const request = (n: number, title: string, from: NetworkPerson = BEA): NetworkRequest => ({
  room: String(n).repeat(64),
  node: id(n),
  title,
  role: 'edit',
  from,
})

const EMPTY: SharingState = { nodes: [], joins: [], requests: [], people: [], ended: [] }
let tell: (state: Partial<SharingState>) => void = () => undefined
let calls: NetworkAction[] = []
let answer: NetworkAnswer = { ok: true }
/** What publishing lists on this computer, how often it was asked, and the nodes whose readers are behind. */
const open = { entries: [] as PublishedEntry[], asked: 0, changed: [] as string[] }

beforeEach(async () => {
  calls = []
  answer = { ok: true }
  unplaced.clear()
  marks.clear()
  Object.assign(open, { entries: [], asked: 0, changed: [] })
  localStorage.clear()
  vi.stubGlobal('aleph', {
    identity: true,
    publishedList: () => {
      open.asked += 1
      return Promise.resolve({ entries: open.entries, total: open.entries.length })
    },
    publishedState: () =>
      Promise.resolve({ on: true, defaultInstance: 'aleph.example', accounts: [], name: null, changed: open.changed, takenDown: [], left: 0, progress: null }),
    onPublishedChanged: () => () => undefined,
    identityState: () => Promise.resolve(READY_VIEW),
    onIdentityChanged: () => () => undefined,
    onSharingChanged: (callback: (state: SharingState) => void) => {
      tell = (state) => {
        act(() => {
          callback({ ...EMPTY, ...state })
        })
      }
      return () => undefined
    },
    sharingNetwork: (action: NetworkAction) => {
      calls.push(action)
      return Promise.resolve(answer)
    },
  })
  await identityCalls.refresh()
  followSharing()
})

afterEach(() => {
  act(closeSharingDialog)
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  const shown = currentToast()
  if (shown !== null) dismissToast(shown.id)
})

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))
const group = (name: string) => screen.queryByRole('region', { name })
const press = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
  await wait(0)
}

describe('Network', () => {
  it('says what shows there while nothing is shared, and nothing of requests or blocked people', () => {
    render(<NetworkView />)
    expect(group('With me')?.textContent).toBe('With meNodes people share with you show here.')
    expect(group('By me')?.textContent).toBe('By meNodes you share show here. Right-click a node and choose Share…')
    expect(group('Requests')).toBeNull()
    expect(group('Blocked')).toBeNull()
    expect(calls).toEqual([{ do: 'look' }])
  })

  it('lists what others share with who shares it, and what you share with Share…, each by name', () => {
    render(<NetworkView />)
    tell({ nodes: [fromBea(1, 'Trip plan'), node(2, 'Reading list'), fromBea(3, 'Garden')] })
    const rows = (name: string) =>
      within(group(name) ?? document.body)
        .getAllByTestId('row')
        .map((row) => row.textContent)
    expect(rows('With me')).toEqual(['Garden Bea Sousa · can edit', 'Trip plan Bea Sousa · can edit'])
    // Who has a node of yours is in its Share window, not in the list.
    expect(rows('By me')).toEqual(['Reading list Share…'])
  })

  it('says on a With me row that everyone can view the node', () => {
    render(<NetworkView />)
    tell({ nodes: [{ ...fromBea(1, 'Trip plan'), everyone: { address: null } }] })
    expect(within(group('With me') ?? document.body).getByTestId('row').textContent).toBe('Trip plan Bea Sousa · can edit · Everyone can view')
  })

  it('says on a With me row that the node isn’t in the outline', () => {
    render(<NetworkView />)
    unplaced.add(id(3))
    tell({ nodes: [fromBea(1, 'Trip plan'), fromBea(3, 'Garden')] })
    expect(
      within(group('With me') ?? document.body)
        .getAllByTestId('row')
        .map((row) => row.textContent),
    ).toEqual(['Garden Bea Sousa · can edit · Not in your outline', 'Trip plan Bea Sousa · can edit'])
  })

  it('lists a hundred nodes', () => {
    render(<NetworkView />)
    tell({ nodes: Array.from({ length: 100 }, (_, i) => fromBea(i + 1, `Node ${String(i + 1)}`)) })
    expect(screen.getAllByTestId('row')).toHaveLength(100)
  })

  it('shows who a request is from, whole, and opens the node once it is accepted', async () => {
    render(<NetworkView />)
    tell({ requests: [request(1, 'Trip plan')] })
    expect(group('Requests')?.textContent).toContain('Trip plan')
    expect(group('Requests')?.textContent).toContain('Bea Sousa shared it with you. You can edit it.')
    expect(group('Requests')?.textContent).toContain('@bea@aleph.example')
    answer = { ok: true, node: id(1) }
    await press('Accept')
    expect(calls).toEqual([{ do: 'look' }, { do: 'accept', room: '1'.repeat(64), from: BEA.person }])
    expect(jump).toHaveBeenCalledWith(id(1), 'link')
  })

  it('has the inbox read as it opens, and marks a title its invitation cut', () => {
    render(<NetworkView />)
    expect(calls).toEqual([{ do: 'look' }])
    tell({ requests: [{ ...request(1, 'Notes from the long walk along the'), cut: true }] })
    expect(group('Requests')?.textContent).toContain('Notes from the long walk along the…')
  })

  it.each([
    ['Decline', 'decline'],
    ['Block', 'block'],
  ] as const)('takes %s for an answer, and opens nothing', async (name, word) => {
    render(<NetworkView />)
    tell({ requests: [request(1, '')] })
    expect(group('Requests')?.textContent).toContain('Untitled')
    await press(name)
    expect(calls).toEqual([{ do: 'look' }, { do: word, room: '1'.repeat(64), from: BEA.person }])
    expect(jump).not.toHaveBeenCalled()
  })

  it('puts a node from someone you share with under With me, to open', async () => {
    render(<NetworkView />)
    tell({ requests: [request(1, 'Trip plan', { ...BEA, known: true })] })
    expect(group('Requests')).toBeNull()
    expect(group('With me')?.textContent).toContain('Trip plan')
    expect(group('With me')?.textContent).not.toContain('Nodes people share with you show here.')
    expect(screen.queryByRole('button', { name: 'Block' })).toBeNull()
    answer = { ok: true, node: id(1) }
    await press('Open')
    expect(jump).toHaveBeenCalledWith(id(1), 'link')
  })

  it('names the people you blocked, and unblocks one', async () => {
    render(<NetworkView />)
    tell({
      people: [
        { ...BEA, blocked: true },
        { ...BEA, person: 'ca'.repeat(32), name: 'Cai Rocha', known: true },
      ],
    })
    expect(group('Blocked')?.textContent).toContain('Bea Sousa')
    expect(group('Blocked')?.textContent).not.toContain('Cai Rocha')
    await press('Unblock')
    expect(calls).toEqual([{ do: 'look' }, { do: 'unblock', person: BEA.person }])
  })

  it('says so when an answer didn’t go through', async () => {
    render(<NetworkView />)
    tell({ requests: [request(1, 'Trip plan')] })
    answer = { ok: false, reason: 'failed' }
    await press('Accept')
    expect(currentToast()?.text).toBe('That didn’t work. Try again.')
    expect(jump).not.toHaveBeenCalled()
  })

  it('says which side to update when the relay and this Aleph share no version', async () => {
    render(<NetworkView />)
    tell({ nodes: [{ ...node(2, 'Reading list'), online: false, apart: 'aleph-older' }] })
    await wait(1100)
    const update = 'Update Aleph on this computer to go on with shared nodes. What you write goes out after that.'
    expect(screen.getByText(`The relay at relay.example needs a newer version of Aleph. ${update}`)).toBeTruthy()
    tell({ nodes: [{ ...node(2, 'Reading list'), online: false, apart: 'relay-older' }] })
    expect(screen.getByText(/^This Aleph needs a newer relay than the one at relay\.example\. Whoever runs that relay has to update it/)).toBeTruthy()
  })

  it('says the relay is away once it has been for a second, and takes the line back', async () => {
    render(<NetworkView />)
    tell({ nodes: [fromBea(1, 'Trip plan'), { ...node(2, 'Reading list'), online: false }] })
    const line = 'Aleph can’t reach the relay at relay.example. What’s shared here may be out of date, and what you write goes out once it can.'
    expect(screen.queryByText(line)).toBeNull()
    await wait(1100)
    expect(screen.getByText(line).getAttribute('role')).toBe('status')
    tell({ nodes: [fromBea(1, 'Trip plan'), node(2, 'Reading list')] })
    expect(screen.queryByText(line)).toBeNull()
  })

  it('says to update Aleph when your own instance speaks a later protocol', async () => {
    answer = { ok: true, inboxAway: { domain: 'aleph.example', newer: true } }
    render(<NetworkView />)
    await wait(0)
    const line = 'Your instance at aleph.example needs a newer version of Aleph. Update Aleph on this computer to see the nodes people share with you.'
    expect(screen.getByText(line).getAttribute('role')).toBe('status')
  })

  it('says when your own instance can’t be reached to read what was shared with you, and takes the line back at the next read that reaches it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      answer = { ok: true, inboxAway: { domain: 'aleph.example', newer: false } }
      render(<NetworkView />)
      await wait(0)
      const line = 'Aleph can’t reach your instance at aleph.example. Nodes people share with you show here once it can.'
      expect(screen.getByText(line).getAttribute('role')).toBe('status')
      answer = { ok: true }
      act(() => {
        vi.advanceTimersByTime(30_000)
      })
      await wait(0)
      expect(calls).toEqual([{ do: 'look' }, { do: 'look' }])
      expect(screen.queryByText(line)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says this computer waits for approval, shows that line alone beside one of the instance, and takes it back once approved or run out', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const request = { words: ['amber', 'basin', 'cedar', 'delta', 'ember'], expiresAt: '2026-12-23T10:30:00Z', expired: false }
      const waiting: Extract<IdentityView, { status: 'none' }> = {
        available: true,
        status: 'none',
        keyStore: 'system',
        locked: false,
        workspaceOpen: true,
        folderIdentity: { person: ANA_PERSON, madeOn: 'Ana’s laptop' },
        request,
        requestLocked: false,
      }
      let view: IdentityView = waiting
      let changed: () => void = () => undefined
      vi.stubGlobal('aleph', {
        identity: true,
        publishedList: () => Promise.resolve({ entries: [], total: 0 }),
        identityState: () => Promise.resolve(view),
        onIdentityChanged: (callback: () => void) => {
          changed = callback
          return () => undefined
        },
        onSharingChanged: () => () => undefined,
        sharingNetwork: () => Promise.resolve(answer),
      })
      const become = async (next: IdentityView): Promise<void> => {
        view = next
        await act(() => identityCalls.refresh().then(changed))
      }
      await identityCalls.refresh()
      answer = { ok: true, inboxAway: { domain: 'aleph.example', newer: false } }
      render(<NetworkView />)
      await wait(0)
      const line =
        'This computer is waiting for approval. Nodes people share with you show here once you approve it in Settings › Identity on a computer that holds your key.'
      const away = 'Aleph can’t reach your instance at aleph.example. Nodes people share with you show here once it can.'
      expect(screen.getByText(line).getAttribute('role')).toBe('status')
      expect(screen.queryByText(away)).toBeNull()
      await become(READY_VIEW)
      expect(screen.queryByText(line)).toBeNull()
      expect(screen.getByText(away)).toBeTruthy()
      await become({ ...waiting, request: { ...request, words: [], expired: true } })
      expect(screen.queryByText(line)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says a locked computer’s request waits, and shows the line for approval once the passphrase opens it', async () => {
    const locked: IdentityView = { ...NONE_VIEW, keyStore: 'passphrase', locked: true }
    const request = { words: ['amber', 'basin', 'cedar', 'delta', 'ember'], expiresAt: '2026-12-23T10:30:00Z', expired: false }
    let view: IdentityView = locked
    vi.stubGlobal('aleph', {
      identity: true,
      publishedList: () => Promise.resolve({ entries: [], total: 0 }),
      identityState: () => Promise.resolve(view),
      identityUnlock: () => {
        view = { ...NONE_VIEW, keyStore: 'passphrase', request }
        return Promise.resolve({ ok: true })
      },
      onIdentityChanged: () => () => undefined,
      onSharingChanged: () => () => undefined,
      sharingNetwork: () => Promise.resolve(answer),
    })
    await identityCalls.refresh()
    render(<NetworkView />)
    await wait(0)
    const line = 'Your key is locked, so this computer’s request for approval waits.'
    // A locked computer that asked for nothing has nothing to say here.
    expect(screen.queryByRole('button', { name: 'Unlock…' })).toBeNull()
    view = { ...locked, requestLocked: true }
    await act(() => identityCalls.refresh().then(() => undefined))
    expect(screen.getByText(line)).toBeTruthy()
    await press('Unlock…')
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'ana-test-passphrase' } })
    await press('Unlock')
    expect(screen.queryByText(line)).toBeNull()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText(/^This computer is waiting for approval\./)).toBeTruthy()
  })

  it('says what waits while the key is locked, with the way to unlock it', async () => {
    vi.stubGlobal('aleph', {
      identity: true,
      publishedList: () => Promise.resolve({ entries: [], total: 0 }),
      identityState: () => Promise.resolve({ ...READY_VIEW, keyStore: 'passphrase', locked: true }),
      onIdentityChanged: () => () => undefined,
      onSharingChanged: () => () => undefined,
    })
    await identityCalls.refresh()
    render(<NetworkView />)
    await wait(0)
    expect(screen.getByText('Your key is locked, so what you share waits: nothing arrives, and what you write goes out once you unlock it.')).toBeTruthy()
    await press('Unlock…')
    expect(screen.getByRole('alertdialog').textContent).toContain('Passphrase')
  })
})

describe('By me, with the nodes everyone can view', () => {
  const entry = (n: number, title: string, state: PublishedEntry['state']): PublishedEntry => ({
    root: id(n),
    title,
    domain: 'aleph.example',
    address: null,
    state,
    takenDown: state === 'taken-down',
    publishedAt: null,
  })

  it('lists each once by title, says how its readers stand, and asks one call for all of them', async () => {
    open.entries = [entry(1, 'Trip plan', 'in-step'), entry(2, 'Apples', 'changed'), entry(3, 'Maps', 'unmarked')]
    render(<NetworkView />)
    await wait(0)
    tell({ nodes: [node(1, 'Trip plan'), node(4, 'Budget')] })
    const rows = within(screen.getByRole('region', { name: 'By me' })).getAllByTestId('row')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Apples Everyone can viewShare…',
      'Budget Share…',
      'Maps Still public. Its mark is gone from your notes.Share…',
      'Trip plan Everyone can view · Readers have your latest versionShare…',
    ])
    // The two nobody is named in have their homes elsewhere than under the Shared node.
    expect(rows.map((row) => row.dataset['elsewhere'])).toEqual(['true', 'false', 'true', 'false'])
    expect(open.asked).toBe(1)
  })

  it('says who took a node down, one that left the notes among them', async () => {
    open.entries = [entry(1, 'Trip plan', 'taken-down'), { ...entry(2, 'Apples', 'in-trash'), takenDown: true }]
    render(<NetworkView />)
    await wait(0)
    const byMe = screen.getByRole('region', { name: 'By me' })
    expect(within(byMe).getByTestId('row').textContent).toBe('Trip plan Taken down by aleph.exampleShare…')
    expect(byMe.textContent).toContain('In the Trash, and taken down by aleph.example')
  })

  it('keeps one that left the notes, with the question that takes it down', async () => {
    open.entries = [entry(1, 'Trip plan', 'in-trash')]
    render(<NetworkView />)
    await wait(0)
    const byMe = screen.getByRole('region', { name: 'By me' })
    expect(byMe.textContent).toContain('In the Trash, and still public')
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((ask) => heard.push(ask))
    fireEvent.click(within(byMe).getByRole('button', { name: 'Stop sharing…' }))
    stop()
    expect(heard).toEqual([{ blockId: id(1), at: 'take-down', domain: 'aleph.example' }])
  })
})

describe('the line under the title of a node everyone can view', () => {
  it('says so all the time, with Release changes… only while readers are behind', async () => {
    marks.set(id(1), 'aleph.example')
    await act(() => refreshPublished())
    const { container } = render(<SharedPageLine blockId={id(1)} />)
    expect(container.textContent).toBe('Everyone can viewShare…')
    open.changed = [id(1)]
    await act(() => refreshPublished())
    expect(container.textContent).toBe('Everyone can view Release changes…Share…')
    open.changed = []
    await act(() => refreshPublished())
    expect(container.textContent).toBe('Everyone can viewShare…')
  })
})

describe('the line under a shared node’s title', () => {
  it('says whose it is and what you may do, and People… opens its Share window', () => {
    const Open = () => <output>{useSharingDialog()?.kind ?? 'none'}</output>
    render(
      <>
        <SharedPageLine blockId={id(1)} />
        <Open />
      </>,
    )
    expect(screen.queryByText(/can edit/)).toBeNull()
    tell({ nodes: [fromBea(1, 'Trip plan')] })
    expect(screen.getByText('Bea Sousa · can edit')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'People…' }))
    expect(screen.getByRole('status').textContent).toBe('share')
  })

  it('says the node isn’t in the outline under its title, and says nothing of it once placed', () => {
    unplaced.add(id(1))
    const { rerender } = render(<SharedPageLine blockId={id(1)} />)
    tell({ nodes: [fromBea(1, 'Trip plan')] })
    expect(screen.getByText('Bea Sousa · can edit · Not in your outline')).toBeTruthy()
    unplaced.clear()
    rerender(<SharedPageLine blockId={id(1)} />)
    expect(screen.getByText('Bea Sousa · can edit')).toBeTruthy()
  })

  it('isn’t there on a copy kept of a node no longer shared, nor on the id that node had', () => {
    const { container } = render(
      <>
        <SharedPageLine blockId={id(1)} />
        <SharedPageLine blockId={id(2)} />
      </>,
    )
    tell({ ended: [{ node: id(1), title: 'Trip plan', owner: BEA.person, ownerName: 'Bea Sousa', copy: id(2) }] })
    expect(container.textContent).toBe('')
  })

  it('isn’t there on a node of yours, nor on one that isn’t shared', () => {
    const { container } = render(
      <>
        <SharedPageLine blockId={id(1)} />
        <SharedPageLine blockId={id(2)} />
      </>,
    )
    tell({ nodes: [node(1, 'Reading list')] })
    expect(container.textContent).toBe('')
  })
})

describe('the sidebar', () => {
  it('counts every node that waits beside Network, from people you share with too', () => {
    render(<SectionButton section="network" />)
    expect(screen.getByRole('button').textContent).toBe('Network')
    tell({ requests: [request(1, 'Trip plan'), request(2, 'Garden'), request(3, 'Notes', { ...BEA, known: true })] })
    expect(screen.getByLabelText('3 new nodes').textContent).toBe('3')
    tell({ requests: [request(1, 'Trip plan')] })
    expect(screen.getByLabelText('1 new node').textContent).toBe('1')
  })

  function Dot({ open }: { open: boolean }) {
    return <span>{useUnseenRequest(open) ? 'dot' : 'none'}</span>
  }

  it('has a dot while it is hidden and a request came, until it is opened, a restart included', () => {
    const { rerender, unmount } = render(<Dot open={false} />)
    expect(screen.getByText('none')).toBeTruthy()
    tell({ requests: [request(1, 'Trip plan', { ...BEA, known: true })] })
    expect(screen.getByText('dot')).toBeTruthy()
    rerender(<Dot open />)
    expect(screen.getByText('none')).toBeTruthy()
    unmount()
    const again = render(<Dot open={false} />)
    expect(screen.getByText('none')).toBeTruthy()
    tell({ requests: [request(1, 'Trip plan'), request(2, 'Garden')] })
    expect(screen.getByText('dot')).toBeTruthy()
    // One that goes, declined or accepted, takes its dot with it.
    tell({ requests: [request(1, 'Trip plan')] })
    expect(again.container.textContent).toBe('none')
  })
})
