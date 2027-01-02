// The Join window (docs/plans/shared-node.md, step 9): each state the plan
// lists, with its words, over a stand-in for the sharing service. Every name
// and address here is invented.

import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { ANA_PERSON, NONE_VIEW } from '../../test-support/identity-bridge.js'
import {
  BEA_PERSON,
  LINK,
  NODE,
  OK,
  ROOM,
  button,
  dialog,
  fakeSharing,
  join,
  linkField,
  nameField,
  node,
  settle,
  show,
  wait,
  resetSharingWindow,
} from '../../test-support/sharing-window.js'
import { currentToast } from '../lib/toast.js'

const jump = vi.fn(() => Promise.resolve())
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: jump }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => Promise.resolve({ id, content: 'Trip plan', kind: null }),
    getNodesInside: () => Promise.resolve([]),
    getBlockAncestors: () => Promise.resolve([]),
  },
}))

resetSharingWindow()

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
    // The app's labelled field, which takes a pasted or dropped invitation as text.
    const field = screen.getByLabelText('Link to the node')
    expect(field.closest('.identity-field')).not.toBeNull()
    expect(field.closest('[data-takes-invitation]')).not.toBeNull()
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

  it('says which side to update in place of a wait nothing would end', async () => {
    const fake = fakeSharing()
    fake.joins = [{ room: ROOM, relay: 'wss://relay.example', requested_at: '2026-12-26T09:00:00Z', state: 'waiting', apart: 'relay-older' }]
    await show(join)
    expect(screen.getByText(/^This Aleph needs a newer relay than the one at relay\.example\./)).toBeTruthy()
    expect(screen.queryByText(/^Waiting for/)).toBeNull()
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
    expect(screen.getByRole('alert').textContent).toBe('That isn’t a link Aleph can open. Paste an invitation link, or a node’s private link.')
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
    expect(currentToast()?.text).toBe('Joined Trip plan from Ana Lima. It’s in Network.')
    expect(jump).toHaveBeenCalledWith(NODE, 'link')
    expect(dialog()).toBeNull()
  })

  it('says so when the node lands after the window was closed', async () => {
    const fake = fakeSharing()
    await show(join)
    await send()
    fireEvent.click(button('Close'))
    await land(fake)
    expect(currentToast()?.text).toBe('Joined Trip plan from Ana Lima. It’s in Network.')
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
    expect(currentToast()?.text).toBe('Joined Trip plan from Ana Lima. It’s in Network.')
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
    expect(screen.getByRole('alert').textContent).toBe('That isn’t a link Aleph can open. Paste an invitation link, or a node’s private link.')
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
