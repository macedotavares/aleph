import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { formatInviteLink, formatLinkPart, present } from '@aleph/shared'
import type { IdentityView, NetworkAction, NetworkAnswer, NetworkPerson, NetworkRequest, PublishedEntry, SharedNodeDetails, SharingState } from '@aleph/shared'
import { ANA_PERSON, NONE_VIEW, READY_VIEW } from '../../test-support/identity-bridge.js'
import { identityCalls } from '../hooks/useIdentity.js'
import { guardInvitations } from '../lib/invitation-paste.js'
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
/** Where a test draws the rows themselves: the app's listing entry over these, with the row inside it left out. */
const drawn = vi.hoisted(() => ({ real: false, items: [] as unknown[] }))
vi.mock('../hooks/useChildren.js', () => ({ useChildren: () => ({ items: drawn.items }) }))
vi.mock('./OutlineItem.js', () => ({ OutlineItem: () => <div /> }))
vi.mock('../hooks/useNotPlaced.js', () => ({ useNotPlaced: (node: string) => unplaced.has(node) }))
/** The instance each of the person's own nodes is public on, as its mark says. */
const marks = vi.hoisted(() => new Map<string, string>())
vi.mock('../hooks/useBlock.js', () => ({ useBlock: (node: string) => ({ block: { id: node, content: '', kind: null, published: marks.get(node) } }) }))
vi.mock('../contexts/NavigationContext.js', () => ({
  useNavigationContext: () => ({ jumpToBlock: jump, activeSection: 'home', navigateToSection: vi.fn() }),
}))
vi.mock('./outliner/OutlinerShell.js', () => ({ OutlinerShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('./NetworkRows.js', async (original) => {
  const { NetworkRows: Real } = await original<typeof import('./NetworkRows.js')>()
  return {
    NetworkRows: (props: Parameters<typeof Real<{ node: string; title: string }>>[0]) =>
      drawn.real ? (
        <Real {...props} />
      ) : (
        props.nodes.map((node) => (
          <div key={node.node} data-testid="row" data-elsewhere={props.elsewhere?.includes(node.node) === true}>
            {node.title} {props.note?.(node, unplaced.has(node.node))}
            {props.action !== undefined && <button type="button">{props.action.label}</button>}
          </div>
        ))
      ),
  }
})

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
  drawn.real = false
  drawn.items = []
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
    expect(group('With me')?.textContent).toBe('With meNodes people share with you show here. If someone sent you a link, paste it in the field above.')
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
    expect(rows('With me')).toEqual(['Garden Bea Sousa', 'Trip plan Bea Sousa'])
    expect(rows('By me')).toEqual(['Reading list Nobody else is in this node yetShare…'])
  })

  it('draws each node as a listed entry, its words in the entry’s note and By me’s Share… a text button on the same line', () => {
    drawn.real = true
    drawn.items = [fromBea(1, 'Trip plan'), node(2, 'Reading list')].map(({ node: id }) => ({ block: { id }, placement: { id, parentId: '' } }))
    const { container } = render(<NetworkView />)
    tell({ nodes: [fromBea(1, 'Trip plan'), node(2, 'Reading list')] })
    const entries = (name: string) => [...(group(name)?.querySelectorAll('.references-entry') ?? [])]
    expect(entries('With me').map((entry) => entry.querySelector('.references-entry-note')?.textContent)).toEqual(['Bea Sousa'])
    expect(entries('With me')[0]?.querySelector('button')).toBeNull()
    const [byMe] = entries('By me')
    expect(byMe?.querySelector('.references-entry-note')?.textContent).toBe('Nobody else is in this node yet')
    const share = byMe?.querySelector('.references-entry-about > .btn--text')
    expect(share?.textContent).toBe('Share…')
    expect(container.querySelector('.crumbs--compact'), 'a node in Network shows no path').toBeNull()
  })

  /** A node of yours that `others` hold, by name and what each may do. */
  const yours = (n: number, title: string, others: ReadonlyArray<[string, 'edit' | 'view']>): SharedNodeDetails =>
    node(n, title, {
      members: [{ person: ANA_PERSON, role: 'edit', name: 'Ana Lima' }, ...others.map(([name, role], i) => ({ person: String(i + 1).repeat(64), role, name }))],
    })
  /** What stands on a By me row's line: its words, and the tooltip over them. */
  const byMeLine = (): { words: string; tooltip: string } => {
    const row = within(group('By me') ?? document.body).getByTestId('row')
    const line = present(row.querySelector('[title]'))
    return { words: line.textContent, tooltip: line.getAttribute('title') ?? '' }
  }

  it.each<[string, ReadonlyArray<[string, 'edit' | 'view']>, string, string]>([
    ['one person', [['Bob Tan', 'edit']], 'Bob Tan · can edit', 'Bob Tan · can edit'],
    [
      'three with one access',
      [
        ['Bob Tan', 'view'],
        ['Cai Rocha', 'view'],
        ['Dee Park', 'view'],
      ],
      'Bob Tan and 2 others · can view',
      'Bob Tan · can view\nCai Rocha · can view\nDee Park · can view',
    ],
    [
      'three with mixed access',
      [
        ['Bob Tan', 'edit'],
        ['Cai Rocha', 'view'],
        ['Dee Park', 'edit'],
      ],
      'Bob Tan and 2 others',
      'Bob Tan · can edit\nCai Rocha · can view\nDee Park · can edit',
    ],
    [
      'two people',
      [
        ['Bob Tan', 'edit'],
        ['Cai Rocha', 'edit'],
      ],
      'Bob Tan and 1 other · can edit',
      'Bob Tan · can edit\nCai Rocha · can edit',
    ],
  ])('says on a By me row who has the node: %s', (_, others, words, tooltip) => {
    render(<NetworkView />)
    tell({ nodes: [yours(2, 'Trip plan', others)] })
    expect(byMeLine()).toEqual({ words, tooltip })
    expect(within(group('By me') ?? document.body).getByRole('button', { name: 'Share…' })).toBeTruthy()
  })

  /** `yours` with those named in `waiting` not yet heard to have accepted. */
  const unaccepted = (others: ReadonlyArray<[string, 'edit' | 'view']>, waiting: readonly string[]): SharedNodeDetails => {
    const shared = yours(2, 'Trip plan', others)
    return { ...shared, members: shared.members.map((member) => (waiting.includes(member.name ?? '') ? { ...member, waiting: true as const } : member)) }
  }
  const THREE: ReadonlyArray<[string, 'edit' | 'view']> = [
    ['Bob Tan', 'edit'],
    ['Cai Rocha', 'edit'],
    ['Dee Park', 'edit'],
  ]

  it.each<[string, ReadonlyArray<[string, 'edit' | 'view']>, readonly string[], string, string]>([
    ['one person who hasn’t', [['Bob Tan', 'edit']], ['Bob Tan'], 'Bob Tan · Hasn’t accepted yet', 'Bob Tan · can edit · Hasn’t accepted yet'],
    [
      'three, none of whom has',
      THREE,
      ['Bob Tan', 'Cai Rocha', 'Dee Park'],
      'Bob Tan and 2 others · Haven’t accepted yet',
      'Bob Tan · can edit · Hasn’t accepted yet\nCai Rocha · can edit · Hasn’t accepted yet\nDee Park · can edit · Hasn’t accepted yet',
    ],
    [
      'three, the first of whom hasn’t',
      THREE,
      ['Bob Tan'],
      'Cai Rocha and 2 others · can edit',
      'Bob Tan · can edit · Hasn’t accepted yet\nCai Rocha · can edit\nDee Park · can edit',
    ],
  ])('says on a By me row who hasn’t accepted: %s', (_, others, waiting, words, tooltip) => {
    render(<NetworkView />)
    tell({ nodes: [unaccepted(others, waiting)] })
    expect(byMeLine()).toEqual({ words, tooltip })
  })

  it('says on a By me row that nobody else is in the node, with Share…', () => {
    render(<NetworkView />)
    tell({ nodes: [node(2, 'Reading list')] })
    const row = within(group('By me') ?? document.body).getByTestId('row')
    expect(row.textContent).toBe('Reading list Nobody else is in this node yetShare…')
  })

  it('cuts a long name and keeps it whole in the tooltip', () => {
    const name = 'Bartholomew Featherstonehaugh-Worthington of the Allotment Society'
    render(<NetworkView />)
    tell({ nodes: [yours(2, 'Trip plan', [[name, 'edit']])] })
    const row = within(group('By me') ?? document.body).getByTestId('row')
    expect(present(row.querySelector('.network-who-name')).textContent).toBe(name)
    expect(byMeLine().tooltip).toBe(`${name} · can edit`)
  })

  it('says on a With me row that everyone can view the node', () => {
    render(<NetworkView />)
    tell({ nodes: [{ ...fromBea(1, 'Trip plan'), everyone: { address: null } }] })
    expect(within(group('With me') ?? document.body).getByTestId('row').textContent).toBe('Trip plan Bea Sousa · Everyone can view')
  })

  it('says on a With me row that the node isn’t in the outline', () => {
    render(<NetworkView />)
    unplaced.add(id(3))
    tell({ nodes: [fromBea(1, 'Trip plan'), fromBea(3, 'Garden')] })
    expect(
      within(group('With me') ?? document.body)
        .getAllByTestId('row')
        .map((row) => row.textContent),
    ).toEqual(['Garden Bea Sousa · Not in your outline', 'Trip plan Bea Sousa'])
  })

  it('heads every group with the app’s group label, and folds none with a control of its own', () => {
    const { container } = render(<NetworkView />)
    tell({ nodes: [fromBea(1, 'Trip plan'), node(2, 'Reading list')], requests: [request(3, 'Garden')], people: [{ ...BEA, blocked: true }] })
    const headings = screen.getAllByRole('region').map((region) => [region.firstElementChild?.className, region.firstElementChild?.textContent])
    expect(headings).toEqual(['Requests', 'With me', 'By me', 'Blocked'].map((title) => ['view-group-label', title]))
    expect(container.querySelector('[aria-expanded], .disclosure-toggle, details, summary')).toBeNull()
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
      'Budget Nobody else is in this node yetShare…',
      'Maps Still public. Its mark is gone from your notes.Share…',
      'Trip plan Everyone can view · Readers have your latest versionShare…',
    ])
    // The two nobody is named in have their homes elsewhere than under the Shared node.
    expect(rows.map((row) => row.dataset['elsewhere'])).toEqual(['true', 'false', 'true', 'false'])
    expect(open.asked).toBe(1)
  })

  it('says who has a node that everyone can view too, and then how its readers stand, in the tooltip as well', async () => {
    open.entries = [entry(1, 'Trip plan', 'changed')]
    render(<NetworkView />)
    await wait(0)
    const members = [
      { person: ANA_PERSON, role: 'edit' as const, name: 'Ana Lima' },
      { person: BEA.person, role: 'view' as const, name: 'Bea Sousa' },
    ]
    tell({ nodes: [node(1, 'Trip plan', { members })] })
    const line = within(screen.getByRole('region', { name: 'By me' })).getByTitle(/Bea Sousa/)
    expect(line.textContent).toBe('Bea Sousa · can view · Everyone can view')
    expect(line.getAttribute('title')).toBe('Bea Sousa · can view\nEveryone can view')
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
  it('says so all the time, and no more while readers are behind, which the globe says (#2231)', async () => {
    marks.set(id(1), 'aleph.example')
    await act(() => refreshPublished())
    const { container } = render(<SharedPageLine blockId={id(1)} />)
    expect(container.textContent).toBe('Everyone can viewShare…')
    open.changed = [id(1)]
    await act(() => refreshPublished())
    expect(container.textContent).toBe('Everyone can viewShare…')
    open.changed = []
    await act(() => refreshPublished())
    expect(container.textContent).toBe('Everyone can viewShare…')
  })
})

describe('With me’s field for a link to a node', () => {
  const LINK = formatInviteLink({ relay: 'wss://relay.example', node: 'e'.repeat(64), invite: 'f'.repeat(32), secret: 'd'.repeat(64) })
  const REFUSED = 'That isn’t a link Aleph can open. Paste an invitation link, or a node’s private link.'
  const Open = () => {
    const dialog = useSharingDialog()
    return <output>{dialog?.kind === 'join' ? dialog.link : 'none'}</output>
  }
  let unguard: () => void = () => undefined

  function field(): HTMLInputElement {
    render(
      <>
        <NetworkView />
        <Open />
      </>,
    )
    unguard = guardInvitations(window)
    return within(group('With me') ?? document.body).getByRole('textbox', { name: 'Link to the node' })
  }
  afterEach(() => {
    unguard()
  })

  const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } })
  const enter = (input: HTMLInputElement) => fireEvent.keyDown(input, { key: 'Enter' })
  const opened = () => screen.getAllByRole('status').find((el) => el.tagName === 'OUTPUT')?.textContent

  it('is there empty, asking for a link, and Enter does nothing', () => {
    const input = field()
    expect(input.value).toBe('')
    expect(input.placeholder).toBe('Paste a link…')
    enter(input)
    expect(opened()).toBe('none')
    expect(screen.queryByText(REFUSED)).toBeNull()
  })

  it('takes a pasted link as text, and Enter opens Join with it and empties the field', () => {
    const input = field()
    const data = { getData: (kind: string) => (kind === 'text/plain' ? LINK : '') }
    // The window's guard leaves this field's paste alone.
    expect(fireEvent.paste(input, { clipboardData: data })).toBe(true)
    expect(opened()).toBe('none')
    type(input, LINK)
    expect(screen.queryByText(REFUSED)).toBeNull()
    enter(input)
    expect(opened()).toBe(LINK)
    expect(input.value).toBe('')
  })

  it('takes a node’s private link too, and a link that only looks like one is refused', async () => {
    const part = formatLinkPart({ secret: new Uint8Array(32).fill(7), fingerprint: new Uint8Array(16).fill(8) })
    const address = `https://aleph.example/@ana/${id(1)}#${part}`
    const input = field()
    type(input, ` aleph://link?to=${encodeURIComponent(address)} `)
    enter(input)
    expect(input.value).toBe('')
    await vi.waitFor(() => {
      expect(opened()).toBe(address)
    })
    type(input, address.slice(0, -10))
    enter(input)
    expect(screen.getByText(REFUSED)).toBeTruthy()
  })

  it('opens the link inside a sentence that was pasted with it', () => {
    const input = field()
    type(input, `Here it is: ${LINK}.`)
    enter(input)
    expect(opened()).toBe(LINK)
  })

  it.each([
    ['text that is no link', 'the trip plan'],
    ['a link cut short', LINK.slice(0, -10)],
  ])('refuses %s at Enter, keeps it, and takes the line back at the next change', (_, text) => {
    const input = field()
    type(input, text)
    expect(screen.queryByText(REFUSED)).toBeNull()
    enter(input)
    expect(screen.getByText(REFUSED).getAttribute('role')).toBe('status')
    expect(input.value).toBe(text)
    expect(opened()).toBe('none')
    type(input, `${text} x`)
    expect(screen.queryByText(REFUSED)).toBeNull()
  })

  it('leaves a paste anywhere else on the page to open Join at once', () => {
    field()
    expect(fireEvent.paste(document.body, { clipboardData: { getData: (kind: string) => (kind === 'text/plain' ? LINK : '') } })).toBe(false)
    expect(opened()).toBe(LINK)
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
