// The Share window (docs/plans/shared-node.md, step 9; docs/plans/network-1-people.md,
// 1a.5 and 1d): each state the plans list, with its words, over a stand-in for
// the sharing service. Every name and address here is invented.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import type { NetworkAction, NetworkPerson, NodeInside } from '@aleph/shared'
import { ANA_PERSON, NONE_VIEW, READY_VIEW } from '../../test-support/identity-bridge.js'
import {
  BEA,
  BEA_PERSON,
  KEY_WAITING,
  LINK,
  NODE,
  NODE_WAITING,
  UNREACHABLE,
  button,
  dialog,
  fakeSharing,
  nameField,
  node,
  settle,
  shareTrip,
  show,
  wait,
  written,
  resetSharingWindow,
} from '../../test-support/sharing-window.js'
import { LOOKS_AFTER_MS } from '../hooks/useSharePerson.js'
import { closeSharingDialog } from '../lib/sharing-dialogs.js'
import { currentToast } from '../lib/toast.js'

const jump = vi.fn(() => Promise.resolve())
/** The nodes inside the shared one that live elsewhere. */
let inside: NodeInside[] = []
/** What the shared node is called. */
let called = 'Trip plan'
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: jump }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => Promise.resolve({ id, content: called, kind: null }),
    getNodesInside: () => Promise.resolve(inside),
    getBlockAncestors: () => Promise.resolve([]),
  },
}))

resetSharingWindow()

/** Each person's line as it reads: a choice by what it shows, not by all it offers. */
const lines = () =>
  Array.from(screen.getByRole('list', { name: 'People' }).querySelectorAll('li'), (li) => {
    const read = li.cloneNode(true) as HTMLElement
    const shown = Array.from(li.querySelectorAll('select'), (select) => select.selectedOptions[0]?.textContent ?? '')
    read.querySelectorAll('select').forEach((select, i) => {
      select.replaceWith(shown[i] ?? '')
    })
    return read.textContent
  })
const choice = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name: `What ${name} can do` })
const choose = (name: string, role: 'edit' | 'view') => {
  fireEvent.change(choice(name), { target: { value: role } })
}
/** Ana's own line, the same before the node is shared as after: it is hers already, by the handle this computer knows (#2187). */
const ANA_OWNS = 'AAna Lima (you)@ana@aleph.exampleOwner'

describe('Share…', () => {
  it('names the node, says what people can do, and asks your name the first time', async () => {
    const fake = fakeSharing()
    fake.name = null
    await show(shareTrip)
    expect(screen.getByRole('alertdialog').textContent).toContain('Share Trip plan')
    expect(
      screen.getByText(
        'People you invite see this node and everything under it. Someone who joins by an invitation link can edit it, until you choose Can view. They keep a copy if they leave.',
      ),
    ).toBeTruthy()
    expect(nameField()).toBe(document.activeElement)
    // The node is yours before you have a name to show (#2187).
    expect(lines()).toEqual(['YYou@ana@aleph.exampleOwner'])
    expect(button('Copy invitation link')).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Your name, as others see it'), { target: { value: '  Ana Lima ' } })
    expect(lines()).toEqual([ANA_OWNS])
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
    expect(lines()).toEqual([ANA_OWNS, 'Invitation · not used yetCancel invitation'])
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
    expect(lines()).toEqual([ANA_OWNS, 'BBea SousaCan edit', 'Invitation · not used yetCancel invitation'])
    fireEvent.click(button('Cancel invitation'))
    await settle()
    expect(fake.calls).toEqual([['cancelInvite', NODE, invitation.id]])
    expect(lines()).toEqual([ANA_OWNS, 'BBea SousaCan edit'])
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

  it('tells a member who isn’t the owner that everyone can view it, and where, and never the owner twice', async () => {
    const fake = fakeSharing()
    fake.name = 'Bea Sousa'
    const members = [
      { person: ANA_PERSON, role: 'edit' as const, name: 'Ana Lima' },
      { person: BEA_PERSON, role: 'edit' as const, name: 'Bea Sousa' },
    ]
    fake.nodes = [node({ you: BEA_PERSON, members, everyone: { address: 'https://aleph.example/@ana/trip' } })]
    await show(shareTrip)
    expect(screen.getByRole('region', { name: 'Everyone else' }).textContent).toContain('Everyone can view this node.')
    expect(screen.getByText('https://aleph.example/@ana/trip')).toBeTruthy()
    expect(button('Copy link')).toBeTruthy()
    expect(screen.queryByRole('combobox', { name: 'Everyone else' })).toBeNull()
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

  it('says to update Aleph before a node is shared through a newer relay', async () => {
    const fake = fakeSharing()
    fake.nodes = []
    fake.reachable = false
    fake.apart = 'aleph-older'
    await show(shareTrip)
    await wait(1100)
    expect(screen.getByText(/needs a newer version of Aleph\. Update Aleph on this computer/)).toBeTruthy()
    expect(screen.queryByText(UNREACHABLE)).toBeNull()
  })

  it('waits for the node’s key on the owner’s other computer, and invites once it arrives', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ keyed: false })]
    await show(shareTrip)
    // The window is the owner's, with its people, and its button waits.
    expect(lines()).toEqual([ANA_OWNS])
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
  /** The list under the field, which jsdom never shows: it stays unseen until it is placed. */
  const offered = () => screen.queryByLabelText('People you share with')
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
    expect(lines()).toEqual([ANA_OWNS, 'BBea Sousa · Not shared yet@bea@aleph.exampleCan edit'])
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
    expect(lines()).toEqual([ANA_OWNS, 'BBea Sousa · Hasn’t accepted yet@bea@aleph.exampleCan edit'])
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
    expect(lines()).toEqual([ANA_OWNS])
  })

  it('shares with someone to view alone, chosen before the one Share', async () => {
    const fake = fakeSharing()
    fake.people = [{ ...BEA, known: true }]
    await show(shareTrip)
    write('bea')
    await enter()
    choose('Bea Sousa', 'view')
    expect(lines().at(-1)).toBe('BBea Sousa · Not shared yet@bea@aleph.exampleCan view')
    fireEvent.click(button('Share'))
    await wait(20)
    expect(fake.calls).toEqual([['network', { do: 'share', node: NODE, person: BEA_PERSON, role: 'view' }]])
    expect(currentToast()?.text).toBe('Shared with Bea Sousa')
  })

  it('changes what people in the node may do at the one Share, and nothing for one put back', async () => {
    const fake = fakeSharing()
    const members = [
      ...node().members,
      { person: BEA_PERSON, role: 'edit' as const, name: 'Bea Sousa' },
      { person: CAI.person, role: 'view' as const, name: 'Cai Rocha' },
    ]
    fake.nodes = [node({ members })]
    await show(shareTrip)
    // The owner's own line offers no choice: the node is theirs.
    expect(screen.getAllByRole('combobox', { name: /^What / })).toHaveLength(2)
    choose('Bea Sousa', 'view')
    expect(button('Share')).toHaveProperty('disabled', false)
    expect(button('Cancel')).toBeTruthy()
    choose('Bea Sousa', 'edit')
    expect(button('Done')).toBeTruthy()
    choose('Bea Sousa', 'view')
    expect(fake.calls).toEqual([])
    fireEvent.click(button('Share'))
    await wait(20)
    expect(fake.calls).toEqual([['network', { do: 'role', node: NODE, person: BEA_PERSON, role: 'view' }]])
    expect(dialog()).toBeNull()
    expect(currentToast()?.text).toBe('Bea Sousa can view this node now')
    act(shareTrip)
    await settle()
    expect(lines().slice(1)).toEqual(['BBea SousaCan view', 'CCai RochaCan view'])
  })

  it('shares with someone new and changes someone else at one press, and keeps what couldn’t be done with why', async () => {
    const fake = fakeSharing()
    fake.people = [CAI]
    fake.nodes = [node({ members: [...node().members, { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' }] })]
    await show(shareTrip)
    choose('Bea Sousa', 'view')
    write('cai')
    await enter()
    fake.refuse = 'unreachable'
    fireEvent.click(button('Share'))
    await wait(20)
    // One line says so, the dialogs' own error line.
    expect(screen.getAllByRole('alert').map((line) => [line.className, line.textContent])).toEqual([
      ['identity-error', 'Aleph can’t reach the relay. Try again in a moment.'],
    ])
    expect(lines().slice(1)).toEqual(['BBea SousaCan view', 'CCai Rocha · Not shared yet@cai@aleph.exampleCan edit'])
    fake.refuse = null
    fake.calls = []
    fireEvent.click(button('Share'))
    await wait(20)
    expect(asked(fake)).toEqual(['share', 'role'])
    expect(dialog()).toBeNull()
  })

  it('gives someone shared with from another window meanwhile what was chosen in this one', async () => {
    const fake = fakeSharing()
    fake.people = [CAI]
    await show(shareTrip)
    write('cai')
    await enter()
    choose('Cai Rocha', 'view')
    fake.already = [CAI.person]
    fireEvent.click(button('Share'))
    await wait(20)
    expect(fake.calls.map(([, action]) => action)).toEqual([
      { do: 'share', node: NODE, person: CAI.person, role: 'view' },
      { do: 'role', node: NODE, person: CAI.person, role: 'view' },
    ])
    expect(dialog()).toBeNull()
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
    expect(lines().at(-1)).toBe('CCai Rocha · Not shared yet@cai@aleph.exampleCan edit')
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
    fireEvent.mouseDown(screen.getByText('Cai Rocha'))
    expect(lines().at(-1)).toBe('CCai Rocha · Not shared yet@cai@aleph.exampleCan edit')
    // Someone in the list already isn't offered again.
    write('rocha')
    expect(offered()).toBeNull()
  })

  const DEE: NetworkPerson = { ...CAI, person: 'de'.repeat(32), name: 'Dee Rocha', handle: 'dee' }
  /** The name on the highlighted row of the list, where one is. */
  const highlighted = () => offered()?.querySelector('.picker-item.is-active .person-name')?.textContent
  const key = (pressed: string) => {
    fireEvent.keyDown(field(), { key: pressed })
  }

  it('highlights nobody where the words could mean two, and the arrows choose whom Enter adds', async () => {
    const fake = fakeSharing()
    fake.people = [CAI, DEE]
    await show(shareTrip)
    write('rocha')
    expect(highlighted()).toBeUndefined()
    // As before the list: Enter looks the words up, and they are nobody's handle.
    await enter()
    expect(screen.getByText('Nobody has that handle. Check how it’s spelled.')).toBeTruthy()
    expect(asked(fake)).toEqual(['find'])
    write('roch')
    key('ArrowUp')
    expect(highlighted()).toBe('Dee Rocha')
    key('ArrowDown')
    expect(highlighted()).toBe('Cai Rocha')
    key('ArrowDown')
    expect(highlighted()).toBe('Dee Rocha')
    await enter()
    expect(lines().at(-1)).toBe('DDee Rocha · Not shared yet@dee@aleph.exampleCan edit')
    expect(asked(fake)).toEqual(['find'])
  })

  it('highlights whom the words already mean, whom Enter adds', async () => {
    const fake = fakeSharing()
    fake.people = [CAI, DEE]
    await show(shareTrip)
    // A name only one of them has.
    write('dee')
    expect(highlighted()).toBe('Dee Rocha')
    await enter()
    expect(lines().at(-1)).toBe('DDee Rocha · Not shared yet@dee@aleph.exampleCan edit')
    expect(fake.calls).toEqual([])
  })

  it('closes the list at Escape and leaves the window, which the next Escape closes', async () => {
    const fake = fakeSharing()
    fake.people = [CAI]
    await show(shareTrip)
    write('cai')
    const escape = () => fireEvent.keyDown(document.body, { key: 'Escape' })
    escape()
    expect(offered()).toBeNull()
    expect(dialog()).not.toBeNull()
    expect(field().value).toBe('cai')
    // ↓ opens it again, and so does a click on the field.
    key('ArrowDown')
    expect(highlighted()).toBe('Cai Rocha')
    escape()
    fireEvent.click(field())
    expect(offered()).not.toBeNull()
    escape()
    // Enter with the list closed adds whom the words mean, as it always has.
    await enter()
    expect(lines()).toHaveLength(2)
    escape()
    await wait(20)
    expect(dialog()).toBeNull()
  })

  it('closes the list at Tab and at a press outside it, not at a press on the field', async () => {
    const fake = fakeSharing()
    fake.people = [CAI]
    await show(shareTrip)
    write('cai')
    fireEvent.mouseDown(field())
    expect(offered()).not.toBeNull()
    fireEvent.mouseDown(screen.getByText('Share Trip plan'))
    expect(offered()).toBeNull()
    write('ca')
    key('Tab')
    expect(offered()).toBeNull()
    expect(dialog()).not.toBeNull()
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
    ['instance-away', 'Aleph can’t reach their instance to look them up. Try again in a moment.'],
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

describe('the nodes inside that stay private', () => {
  const CAMPING = 'ab000000-0000-4000-a000-000000000002'
  const CABIN = 'ab000000-0000-4000-a000-000000000003'
  const camping: NodeInside = { id: CAMPING, content: 'Camping list', kind: null, sharedNode: null, shareable: true }
  const cabin: NodeInside = { id: CABIN, content: 'Ask about the cabin', kind: null, sharedNode: null, shareable: true }
  const ana = { person: ANA_PERSON, role: 'edit', name: 'Ana Lima' } as const
  const bea = { person: BEA_PERSON, role: 'view', name: 'Bea Sousa', handle: 'bea', domain: 'aleph.example' } as const
  const offer = () => screen.queryByRole('switch')
  const shared = (calls: ReadonlyArray<[string, ...unknown[]]>) => calls.filter(([name]) => name === 'network').map(([, action]) => action)

  afterEach(() => {
    inside = []
  })

  it('names them with who doesn’t have them, and shares them at the one Share with the rights each person has', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ members: [ana, bea] })]
    inside = [camping, cabin]
    await show(shareTrip)
    expect(
      screen.getByText('2 nodes inside aren’t shared with Bea Sousa: Camping list and Ask about the cabin. They see “private node” in their place.'),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'Share them too' }))
    // Nothing is shared before the window's one button.
    expect(shared(fake.calls)).toEqual([])
    fireEvent.click(button('Share'))
    await wait(20)
    expect(shared(fake.calls)).toEqual([
      { do: 'share', node: CAMPING, person: BEA_PERSON, role: 'view' },
      { do: 'share', node: CABIN, person: BEA_PERSON, role: 'view' },
    ])
    expect(currentToast()?.text).toBe('Shared Camping list and Ask about the cabin with Bea Sousa')
    expect(dialog()).toBeNull()
  })

  it('says nothing for a node with nobody else in it, nor where everyone has what is inside', async () => {
    const fake = fakeSharing()
    inside = [camping]
    await show(shareTrip)
    expect(screen.queryByText(/private node/)).toBeNull()
    act(closeSharingDialog)
    inside = [{ ...camping, sharedNode: CAMPING }]
    fake.nodes = [node({ members: [ana, bea] }), node({ node: CAMPING, members: [ana, bea] })]
    fake.emit()
    act(shareTrip)
    await settle()
    expect(dialog()).toBeTruthy()
    expect(screen.queryByText(/private node/)).toBeNull()
  })

  it('counts whoever waits for Share, and shares with them after the node itself', async () => {
    const fake = fakeSharing()
    fake.handles = { '@bea': BEA }
    inside = [camping]
    await show(shareTrip)
    fireEvent.change(screen.getByLabelText('Share with'), { target: { value: '@bea' } })
    fireEvent.keyDown(screen.getByLabelText('Share with'), { key: 'Enter' })
    await wait(20)
    expect(screen.getByText('1 node inside isn’t shared with Bea Sousa: Camping list. They see “private node” in its place.')).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'Share it with them too' }))
    fireEvent.click(button('Share'))
    await wait(20)
    expect(shared(fake.calls).slice(-2)).toEqual([
      { do: 'share', node: NODE, person: BEA_PERSON, role: 'edit' },
      { do: 'share', node: CAMPING, person: BEA_PERSON, role: 'edit' },
    ])
  })

  it('offers only what is yours to share, with people a node can reach', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ members: [ana, { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' }] })]
    inside = [camping]
    await show(shareTrip)
    expect(screen.getByText(/^1 node inside isn’t shared with Bea Sousa/)).toBeTruthy()
    // Bea goes by no handle, so no invitation reaches her.
    expect(offer()).toBeNull()
    act(closeSharingDialog)
    fake.nodes = [node({ members: [ana, bea] })]
    fake.emit()
    inside = [{ ...camping, shareable: false }, cabin]
    act(shareTrip)
    await settle()
    expect(screen.getByRole('switch', { name: 'Share the ones that are yours too' })).toBeTruthy()
  })

  it('lists someone with no handle as unavailable, with a link to copy for them, and shares with the others alone', async () => {
    const fake = fakeSharing()
    const cai = { person: 'ca'.repeat(32), role: 'edit', name: 'Cai Rocha' } as const
    fake.nodes = [node({ members: [ana, bea, cai] })]
    inside = [camping]
    await show(shareTrip)
    expect(screen.getByText('1 node inside isn’t shared with Bea Sousa and Cai Rocha: Camping list. They see “private node” in its place.')).toBeTruthy()
    expect(screen.getByText('Aleph can’t tell Cai Rocha about Camping list, because they have no handle.')).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'Share Camping list with Bea Sousa too' }))
    fireEvent.click(button('Share'))
    await wait(20)
    expect(shared(fake.calls)).toEqual([{ do: 'share', node: CAMPING, person: BEA_PERSON, role: 'view' }])
    expect(currentToast()?.text).toBe('Shared Camping list with Bea Sousa')
    expect(dialog()).toBeNull()
  })

  it('copies a link to the node inside from that line, and keeps what waits in the window', async () => {
    const fake = fakeSharing()
    const cai = { person: 'ca'.repeat(32), role: 'edit', name: 'Cai Rocha' } as const
    fake.nodes = [node({ members: [ana, cai] })]
    inside = [camping]
    await show(shareTrip)
    // Nobody here goes by a handle: there is nothing for the window's one button to share.
    expect(offer()).toBeNull()
    expect(button('Done')).toBeTruthy()
    fake.calls = []
    fireEvent.click(button('Copy invitation link to Camping list'))
    await wait(20)
    expect(fake.calls).toEqual([
      ['share', CAMPING],
      ['invite', CAMPING],
    ])
    expect(written).toHaveBeenCalledWith(LINK)
    expect(currentToast()?.text).toBe('Invitation link copied')
    expect(dialog()).toBeTruthy()
  })

  it('keeps the window open with why when one couldn’t be shared', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ members: [ana, bea] })]
    fake.refuse = 'unreachable'
    inside = [camping]
    await show(shareTrip)
    fireEvent.click(screen.getByRole('switch'))
    fireEvent.click(button('Share'))
    await wait(20)
    expect(screen.getByRole('alert').textContent).not.toBe('')
    expect(screen.getByRole('switch')).toBeTruthy()
  })
})
