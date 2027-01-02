// A node's private link in the Join window (docs/plans/network-2-links.md,
// 2b): the node it opens, what it says of one that opens nothing here with the
// way on, and a join that waits for its relay. Every name is invented.

import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { alephLinkTo } from '@aleph/shared'
import type { NetworkAction, NetworkAnswer, NetworkFailure, NetworkPerson, SharedJoin } from '@aleph/shared'
import { ANA_PERSON, NONE_VIEW } from '../../test-support/identity-bridge.js'
import {
  BEA_PERSON,
  NODE,
  OPENABLE_LINK,
  ROOM,
  button,
  dialog,
  fakeSharing,
  join,
  linkField,
  node,
  resetSharingWindow,
  settle,
  show,
  wait,
} from '../../test-support/sharing-window.js'
import { currentToast } from '../lib/toast.js'

const jump = vi.fn(() => Promise.resolve())
const browser = vi.hoisted(() => vi.fn((_url: string) => Promise.resolve()))
vi.mock('../lib/ipc.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../lib/ipc.js')>()), openUrl: browser }))
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: jump }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => Promise.resolve({ id, content: 'Trip plan', kind: null }),
    getNodesInside: () => Promise.resolve([]),
    getBlockAncestors: () => Promise.resolve([]),
  },
}))

resetSharingWindow()

/** The link, as Aleph names it. */
const ADDRESS = OPENABLE_LINK
const ANA: NetworkPerson = { person: ANA_PERSON, name: 'Ana Lima', handle: 'ana', domain: 'aleph.example', known: false, blocked: false }
const JOINED = 'Joined Trip plan from Ana Lima. It’s in Network.'
const brought = () => node({ you: BEA_PERSON })
const waiting: SharedJoin = {
  room: ROOM,
  relay: 'wss://relay.example',
  requested_at: '2026-12-26T09:00:00Z',
  state: 'waiting',
  byLink: true,
  inviter: 'Ana Lima',
}

async function send(typed = ADDRESS) {
  fireEvent.change(linkField(), { target: { value: typed } })
  fireEvent.click(button('Join'))
  await wait(20)
}
/** The opening of the link, answered with the node on its way in before the answer, as the service sends them. */
const lands = (fake: ReturnType<typeof fakeSharing>) => () => {
  fake.nodes = [brought()]
  fake.emit()
  return Promise.resolve<NetworkAnswer>({ ok: true, node: NODE })
}
const opening = (link: string, more: { here?: true } = {}): NetworkAction => ({ do: 'open-link', link, ...more })
const opens = (calls: Array<[string, ...unknown[]]>) => calls.filter(([, action]) => (action as { do?: string } | null)?.do === 'open-link')

describe('a private link in the Join window', () => {
  it('opens its node, and says it joined once', async () => {
    const fake = fakeSharing()
    fake.openedLink = lands(fake)
    await show(join)
    await send(`  ${ADDRESS}/a-row-in-it `)
    expect(fake.calls).toEqual([['network', opening(ADDRESS)]])
    expect(currentToast()?.text).toBe(JOINED)
    expect(jump).toHaveBeenCalledExactlyOnceWith(NODE, 'link')
    expect(dialog()).toBeNull()
  })

  it('takes a name alone from someone with nothing set up', async () => {
    const fake = fakeSharing(NONE_VIEW)
    fake.name = null
    fake.openedLink = lands(fake)
    await show(join)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: 'Bea Sousa' } })
    await send()
    expect(fake.calls).toEqual([
      ['create', null],
      ['setName', 'Bea Sousa'],
      ['network', opening(ADDRESS)],
    ])
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
  })

  it('lists a join that waits for its relay, which can be given up, and opens the node when it lands', async () => {
    const fake = fakeSharing()
    fake.openedLink = () => {
      fake.joins = [waiting]
      fake.emit()
      return Promise.resolve({ ok: true, joining: ROOM })
    }
    await show(join)
    await send()
    const line = 'Waiting for the relay to send the node from Ana Lima… It opens here once it arrives, and you can close this window.'
    expect(screen.getByText(line)).toBeTruthy()
    expect(linkField()).toHaveProperty('value', '')
    fireEvent.click(button('Close'))
    fake.joins = []
    fake.nodes = [brought()]
    act(fake.emit)
    await wait(20)
    expect(currentToast()?.text).toBe(JOINED)
    expect(jump).toHaveBeenCalledWith(NODE, 'link')

    fake.joins = [waiting]
    act(fake.emit)
    act(join)
    await settle()
    fireEvent.click(button('Stop waiting'))
    await settle()
    expect(fake.calls.at(-1)).toEqual(['dismissJoin', ROOM])
    expect(screen.queryByText(line)).toBeNull()
  })

  it('says nothing more once the person stopped the wait for it', async () => {
    const fake = fakeSharing()
    fake.openedLink = { ok: false, reason: 'cancelled', from: ANA }
    await show(join)
    await send()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(linkField()).toHaveProperty('value', '')
  })

  it('says which join the relay refused while nobody was looking', async () => {
    const fake = fakeSharing()
    fake.joins = [{ ...waiting, state: 'closed' }]
    await show(join)
    expect(
      screen.getByText('You didn’t get into the node from Ana Lima, because its link no longer lets people in. Ask them to share it with you.'),
    ).toBeTruthy()
    fireEvent.click(button('Dismiss'))
    await settle()
    expect(fake.calls).toEqual([['dismissJoin', ROOM]])
  })

  it('offers the browser for a link that is for reading', async () => {
    const fake = fakeSharing()
    fake.openedLink = { ok: false, reason: 'link-views', from: ANA }
    await show(join)
    await send()
    expect(screen.getByRole('alert').textContent).toBe('This link is for reading. You can read the node in your browser, or ask Ana Lima to let you edit it.')
    fireEvent.click(button('Open in browser'))
    expect(browser).toHaveBeenCalledWith(ADDRESS)
    // Another link in the field takes the words and the way on with it.
    fireEvent.change(linkField(), { target: { value: 'aleph' } })
    expect(screen.queryByRole('button', { name: 'Open in browser' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers the invitation that waits for this person, where its owner named them', async () => {
    const fake = fakeSharing()
    fake.openedLink = { ok: false, reason: 'link-nothing', from: ANA, invited: ROOM }
    await show(join)
    await send()
    expect(screen.getByRole('alert').textContent).toBe('Ana Lima has shared this node with you. Accept it to open it here.')
    fake.openedLink = lands(fake)
    fake.accepted = lands(fake)
    fireEvent.click(button('Accept'))
    await wait(20)
    expect(fake.calls.at(-1)).toEqual(['network', { do: 'accept', room: ROOM, from: ANA_PERSON }])
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
    expect(currentToast()?.text).toBe(JOINED)
  })

  const said: Array<[NetworkFailure, string]> = [
    ['link-nothing', 'Only the people Ana Lima chose can open this node, or Ana Lima no longer shares it. Ask them to share it with you.'],
    ['link-reset', 'This link no longer opens the node. Ana Lima made a new one, so ask them for it.'],
    ['link-taken-down', 'This node isn’t available, because the people who run aleph.example took it down. Ask Ana Lima about it.'],
    ['link-older', 'aleph.example sent an older copy of this link than the one Aleph has seen before, so Aleph didn’t open it. Try again later.'],
    ['link-refused', 'What aleph.example sent for this link isn’t what Ana Lima signed, so Aleph didn’t open it. Let them know, and try again later.'],
    ['link-ended', 'This link no longer lets people into the node. Ask Ana Lima to share it with you.'],
    ['link-changed', 'Ana Lima changed this link as you opened it. Try again in a moment.'],
    ['link-full', 'This node has no room for another person. Ask Ana Lima to make some.'],
    ['instance-away', 'aleph.example didn’t answer. Check your connection, then try again.'],
    ['failed', 'Aleph couldn’t open this link. Try again.'],
  ]
  it('says why any other link opens nothing, with whose node it is', async () => {
    const fake = fakeSharing()
    await show(join)
    for (const [reason, words] of said) {
      fake.openedLink = { ok: false, reason, from: ANA }
      await send()
      expect(screen.getByRole('alert').textContent).toBe(words)
      expect(linkField()).toHaveProperty('value', ADDRESS)
    }
    fake.openedLink = { ok: false, reason: 'nobody' }
    await send()
    expect(screen.getByRole('alert').textContent).toBe('Nobody on aleph.example goes by @ana. Ask whoever sent you the link for a new one.')
  })

  it('can be used again after a call that failed outright', async () => {
    const fake = fakeSharing()
    fake.openedLink = () => Promise.reject(new Error('refused'))
    await show(join)
    await send()
    expect(screen.getByRole('alert').textContent).toBe('Aleph couldn’t send your request. Try again.')
    expect(button('Join')).toHaveProperty('disabled', false)
    fake.openedLink = lands(fake)
    await send()
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
  })
})

describe('a private link that came from outside the window', () => {
  it('goes to a node that is here, with no window and no toast', async () => {
    const fake = fakeSharing()
    fake.linkIsHere = true
    await show()
    act(() => {
      fake.openLink(ADDRESS)
    })
    await settle()
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
    expect(dialog()).toBeNull()
    expect(currentToast()).toBeNull()
  })

  it('opens Join with the link in its field for any other, and joins nothing until the person says so', async () => {
    const fake = fakeSharing()
    await show()
    act(() => {
      fake.openLink(alephLinkTo(ADDRESS))
    })
    await settle()
    expect(linkField()).toHaveProperty('value', ADDRESS)
    expect(opens(fake.calls)).toEqual([['network', opening(alephLinkTo(ADDRESS), { here: true })]])
    expect(jump).not.toHaveBeenCalled()
  })

  it('opens Join too where looking for the node failed', async () => {
    const fake = fakeSharing()
    await show()
    window.aleph.sharingNetwork = () => Promise.reject(new Error('refused'))
    act(() => {
      fake.openLink(ADDRESS)
    })
    await settle()
    expect(linkField()).toHaveProperty('value', ADDRESS)
  })
})
