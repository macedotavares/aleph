// Everyone else in the Share window (docs/plans/network-2-links.md, 2a step
// 4), over the stand-ins for sharing and publishing: what each state says, that
// a choice waits for the one button, and what each press sends. Every name and
// address here is invented.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import type { PublishPlan } from '@aleph/shared'
import { ANA_PERSON } from '../../test-support/identity-bridge.js'
import { BEA_PERSON, NODE, button, dialog, fakeSharing, node, resetSharingWindow, settle, shareTrip, show } from '../../test-support/sharing-window.js'
import { onPublishOpen, type PublishOpen } from '../lib/publish-open.js'
import { currentToast } from '../lib/toast.js'

/** What the notes say of the node: the instance its mark names, and whether it is the Calendar's. */
const notes = { published: undefined as string | undefined, calendar: false }
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: () => Promise.resolve() }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => Promise.resolve({ id, content: 'Trip plan', kind: null, published: notes.published }),
    getBlockAncestors: () => Promise.resolve([]),
    isCalendarBlock: () => Promise.resolve(notes.calendar),
    getNodesInside: () => Promise.resolve([]),
  },
}))
resetSharingWindow()
beforeEach(() => {
  Object.assign(notes, { published: undefined, calendar: false })
})

const ADDRESS = `https://aleph.example/@ana/${NODE}`
const none = { count: 0, labels: [] }
const plan = (over: Partial<PublishPlan> = {}): PublishPlan => ({
  root: NODE,
  title: 'Trip plan',
  state: 'new',
  takenDown: null,
  account: { domain: 'aleph.example', handle: 'ana', author: ANA_PERSON, registration: 'open' },
  address: ADDRESS,
  nodes: 4,
  fresh: 0,
  changed: 0,
  gone: 0,
  byMention: { rows: 0, opened: none, closed: none },
  mentions: none,
  files: none,
  apart: none,
  within: null,
  publishedAt: null,
  reachable: true,
  ...over,
})
const PUBLIC = plan({ state: 'in-step' })
const BEHIND = plan({ state: 'changed', changed: 2, fresh: 1 })

const who = (name = 'Everyone else') => screen.getByRole<HTMLSelectElement>('combobox', { name })
const choose = async (to: 'everyone' | 'people') => {
  fireEvent.change(who(), { target: { value: to } })
  await settle()
}
const press = async (name: string) => {
  fireEvent.click(button(name))
  await settle()
}
const text = () => screen.getByRole('alertdialog').textContent

describe('Everyone else', () => {
  it('tells its owner who took the node down, when and why, and offers no release and no address', async () => {
    Object.assign(notes, { published: 'aleph.example' })
    const fake = fakeSharing()
    fake.plan = plan({
      state: 'taken-down',
      changed: 2,
      takenDown: { domain: 'aleph.example', at: Date.parse('2027-01-01T10:00:00Z'), reason: 'It lists where people live.' },
    })
    await show(shareTrip)
    expect(text()).toContain('aleph.example took this node down on 1 January 2027, so nobody can open it there.')
    expect(text()).toContain('Its operator wrote: “It lists where people live.”')
    expect(text()).toContain('You can’t release it again until they let it back. Your notes stay as they are.')
    expect(text()).not.toContain(ADDRESS)
    expect(screen.queryByRole('button', { name: 'Release changes' })).toBeNull()
  })

  it('can’t make public a node that is down already, and says so before the press', async () => {
    const fake = fakeSharing()
    fake.plan = plan({ state: 'taken-down', takenDown: { domain: 'aleph.example', at: null, reason: 'It lists where people live.' } })
    await show(shareTrip)
    await choose('everyone')
    expect(text()).toContain('aleph.example took this node down, so nobody can open it there.')
    expect(button('Share').hasAttribute('disabled')).toBe(true)
    expect(fake.calls).toEqual([])
  })

  it('is No one for a node that is the person’s alone, and reads nothing of it', async () => {
    const fake = fakeSharing()
    await show(shareTrip)
    expect(who().selectedOptions[0]?.textContent).toBe('No one')
    expect(text()).not.toContain('public')
    expect(button('Done')).toBeTruthy()
    expect(fake.calls).toEqual([])
  })

  it('says before the press what becomes public and what readers don’t get, and sends nothing until Share', async () => {
    const fake = fakeSharing()
    fake.plan = plan({ mentions: { count: 1, labels: ['Bea'] }, apart: { count: 1, labels: ['Budget'] } })
    await show(shareTrip)
    await choose('everyone')
    expect(text()).toContain('Press Share to make this node and the 3 nodes under it public. Anyone can read them at aleph.example/@ana/ab00…')
    expect(text()).toContain('Signed by this computer as Ana Lima (@ana@aleph.example).')
    expect(text()).toContain('1 node under it is shared separately, so readers won’t see it: Budget.')
    expect(text()).toContain('so it’ll read as plain text: Bea.')
    expect(button('Cancel')).toBeTruthy()
    expect(fake.calls).toEqual([])
    await press('Share')
    expect(fake.calls).toEqual([['send', NODE, false]])
    expect(dialog()).toBeNull()
    expect(currentToast()?.text).toBe('Everyone can view “Trip plan” now')
  })

  it('leaves the node as it was when the window is cancelled, and waits for nothing once the choice is put back', async () => {
    const fake = fakeSharing()
    fake.plan = plan()
    await show(shareTrip)
    await choose('everyone')
    await choose('people')
    expect(button('Done')).toBeTruthy()
    await choose('everyone')
    await press('Cancel')
    expect(dialog()).toBeNull()
    expect(fake.calls).toEqual([])
  })

  it('shows the address and that readers have the latest, where they do', async () => {
    notes.published = 'aleph.example'
    fakeSharing().plan = PUBLIC
    await show(shareTrip)
    expect(who().value).toBe('everyone')
    expect(text()).toContain(ADDRESS)
    expect(text()).toContain('Readers have your latest version.')
    expect(screen.queryByRole('button', { name: 'Release changes' })).toBeNull()
    expect(button('Done')).toBeTruthy()
  })

  it.each([
    ['Release changes', false],
    ['Release quietly', true],
  ] as const)('%s sends what changed and stays open, readers up to date', async (name, quiet) => {
    notes.published = 'aleph.example'
    const fake = fakeSharing()
    fake.plan = BEHIND
    await show(shareTrip)
    expect(text()).toContain('Since your last release, 2 nodes changed and 1 is new.')
    expect(text()).toContain('Release quietly and the people who follow you won’t be told.')
    await press(name)
    expect(fake.calls).toEqual([['send', NODE, quiet]])
    expect(text()).toContain('Readers have your latest version.')
  })

  it('says which mention is why, where nothing was edited, and counts edits apart from it (#2223)', async () => {
    notes.published = 'aleph.example'
    fakeSharing().plan = plan({ state: 'changed', changed: 1, byMention: { rows: 1, opened: { count: 1, labels: ['Kimchi'] }, closed: none } })
    await show(shareTrip)
    expect(text()).toContain('Kimchi is public now, so its mention becomes a link when you release.')
    expect(text()).not.toContain('Since your last release')
    cleanup()
    resetSharingWindow()
    fakeSharing().plan = plan({ state: 'changed', changed: 3, byMention: { rows: 1, opened: none, closed: { count: 1, labels: ['Kimchi'] } } })
    await show(shareTrip)
    expect(text()).toContain('Since your last release, 2 nodes changed.')
    expect(text()).toContain('Kimchi is no longer public, so its link leads nowhere until you release.')
  })

  it('takes the page down at Done, having said what that does', async () => {
    notes.published = 'aleph.example'
    const fake = fakeSharing()
    fake.plan = PUBLIC
    await show(shareTrip)
    await choose('people')
    expect(text()).toContain('Press Done and this node and the 3 nodes under it stop being public.')
    await press('Done')
    expect(fake.calls).toEqual([['unpublish', NODE]])
    expect(currentToast()?.text).toBe('“Trip plan” is no longer public')
  })

  it('stays open with the reason and the choice when the instance can’t be reached', async () => {
    const fake = fakeSharing()
    fake.plan = plan()
    fake.sends = { ok: false, reason: 'unreachable', domain: 'aleph.example' }
    await show(shareTrip)
    await choose('everyone')
    await press('Share')
    expect(screen.getByRole('alert').textContent).toBe('Can’t reach aleph.example. Check your connection, then try again. Nothing was released.')
    expect(who().value).toBe('everyone')
    fake.sends = { ok: true, value: { address: ADDRESS, sent: 4, removed: 0 } }
    await press('Share')
    expect(dialog()).toBeNull()
  })

  it('asks for a handle where the instance holds none', async () => {
    const fake = fakeSharing()
    fake.plan = plan()
    fake.sends = { ok: false, reason: 'not-registered', domain: 'aleph.example' }
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((open) => heard.push(open))
    await show(shareTrip)
    await choose('everyone')
    await press('Share')
    stop()
    expect(heard).toEqual([{ blockId: NODE, at: 'share', askHandle: true, domain: 'aleph.example' }])
    expect(dialog()).toBeNull()
  })

  it('goes after the people at one press, and not at all when they were refused', async () => {
    const fake = fakeSharing()
    fake.plan = plan()
    fake.nodes = [node({ members: [...node().members, { person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' }] })]
    fake.refuse = 'unreachable'
    await show(shareTrip)
    fireEvent.change(screen.getByRole('combobox', { name: 'What Bea Sousa can do' }), { target: { value: 'view' } })
    await choose('everyone')
    await press('Share')
    expect(fake.calls.map(([name]) => name)).toEqual(['network'])
    fake.refuse = null
    await press('Share')
    expect(fake.calls.map(([name]) => name)).toEqual(['network', 'network', 'send'])
  })

  it('stands alone for a day of the Calendar, which nobody can be named in', async () => {
    notes.calendar = true
    const fake = fakeSharing()
    await show(shareTrip)
    expect(who('Who can open it').value).toBe('people')
    expect(screen.queryByRole('list', { name: 'People' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy invitation link' })).toBeNull()
    expect(text()).not.toContain('relay')
    expect(fake.asked).toEqual([])
  })

  it('is the owner’s alone', async () => {
    fakeSharing().nodes = [node({ owner: BEA_PERSON, members: [{ person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' }, ...node().members] })]
    await show(shareTrip)
    expect(screen.queryByRole('combobox', { name: 'Everyone else' })).toBeNull()
  })
})
