// The node's private link in the Share window (docs/plans/network-2-links.md, 2b, What step 5 does), over the
// stand-ins for sharing and publishing: what each state says, that a choice waits for the one button, and what each
// press sends. Every name and address here is invented.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import type { NodeMember } from '@aleph/shared'
import { ANA_PERSON } from '../../test-support/identity-bridge.js'
import {
  BEA_PERSON,
  NODE,
  PRIVATE_LINK,
  button,
  dialog,
  fakeSharing,
  node,
  resetSharingWindow,
  settle,
  shareTrip,
  show,
  written,
} from '../../test-support/sharing-window.js'
import { openEnding } from '../lib/sharing-dialogs.js'
import { onPublishOpen, type PublishOpen } from '../lib/publish-open.js'
import { currentToast } from '../lib/toast.js'

/** Whether the notes say the node is public. */
const notes = { published: undefined as string | undefined }
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: () => Promise.resolve() }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => Promise.resolve({ id, content: 'Trip plan', kind: null, published: notes.published }),
    getBlockAncestors: () => Promise.resolve([]),
    isCalendarBlock: () => Promise.resolve(false),
    getNodesInside: () => Promise.resolve([]),
  },
}))
resetSharingWindow()
beforeEach(() => {
  notes.published = undefined
})

const ANA: NodeMember = { person: ANA_PERSON, role: 'edit', name: 'Ana Lima' }
const CAI: NodeMember = { person: 'ca'.repeat(32), role: 'edit', name: 'Cai Reis', byLink: true }
const BEA_VIEWS: NodeMember = { person: BEA_PERSON, role: 'view', name: 'Bea Sousa', raised: true }
const open = (members: NodeMember[] = [ANA]) => node({ link: 'link-edit', members })

const who = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Everyone else' })
const choose = async (to: string) => {
  fireEvent.change(who(), { target: { value: to } })
  await settle()
}
const press = async (name: string) => {
  fireEvent.click(button(name))
  await settle()
}
const text = () => screen.getByRole('alertdialog').textContent
const asked = (fake: ReturnType<typeof fakeSharing>) => fake.calls.flatMap(([name, action]) => (name === 'network' ? [action] : [name]))

describe('opening a node to its link', () => {
  it('offers four choices, and sends nothing until Share', async () => {
    const fake = fakeSharing()
    await show(shareTrip)
    expect([...who().options].map(({ text: label }) => label)).toEqual([
      'No one',
      'Anyone with the link can view',
      'Anyone with the link can edit',
      'Everyone can view',
    ])
    await choose('link-edit')
    expect(text()).toContain('Press Share and anyone with the link can read this node and everything under it, write in it, and pass the link on.')
    expect(fake.calls).toEqual([])
    await press('Share')
    expect(asked(fake)).toEqual([{ do: 'link', node: NODE, to: 'link-edit', keep: [] }])
    expect(dialog()).toBeNull()
    expect(currentToast()?.text).toBe('Anyone with the link can edit “Trip plan” now')
  })

  it('leaves the node as it was when the window is cancelled', async () => {
    const fake = fakeSharing()
    await show(shareTrip)
    await choose('link-view')
    await press('Cancel')
    expect(fake.calls).toEqual([])
  })

  it('makes the choice hold before it copies the link, and stays open', async () => {
    const fake = fakeSharing()
    await show(shareTrip)
    await choose('link-view')
    await press('Copy link')
    expect(asked(fake)).toEqual([
      { do: 'link', node: NODE, to: 'link-view', keep: [] },
      { do: 'copy-link', node: NODE },
    ])
    expect(written).toHaveBeenCalledWith(PRIVATE_LINK)
    expect(currentToast()?.text).toBe('Link copied. Anyone with it can view.')
    expect(dialog()).not.toBeNull()
  })

  it('stays open with the choice and why when the instance can’t be reached', async () => {
    const fake = fakeSharing()
    fake.refuse = 'own-instance-away'
    await show(shareTrip)
    await choose('link-edit')
    await press('Share')
    expect(text()).toContain('Aleph can’t reach your instance, so nothing changed. Try again in a moment.')
    expect(who().value).toBe('link-edit')
  })

  it('can be used again after a call that threw', async () => {
    fakeSharing()
    vi.stubGlobal('aleph', { ...window.aleph, sharingNetwork: () => Promise.reject(new Error('refused')) })
    await show(shareTrip)
    await choose('link-edit')
    await press('Share')
    expect(screen.getByRole('alert').textContent).not.toBe('')
    expect(button('Share').hasAttribute('disabled')).toBe(false)
  })

  it('asks for a handle where the person holds none', async () => {
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((next) => heard.push(next))
    const fake = fakeSharing()
    fake.refuse = 'no-handle'
    await show(shareTrip)
    await choose('link-edit')
    await press('Share')
    stop()
    expect(heard).toMatchObject([{ askHandle: true }])
  })

  it('closes the public page first for a node everyone could view', async () => {
    notes.published = 'aleph.example'
    const fake = fakeSharing()
    await show(shareTrip)
    await choose('link-view')
    expect(text()).toContain('Press Done and this node stops being public.')
    await press('Done')
    expect(asked(fake)).toEqual(['unpublish', { do: 'link', node: NODE, to: 'link-view', keep: [] }])
  })
})

describe('an open link', () => {
  it('says who came by it to everyone in the node, and offers only its owner to change that', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ link: 'link-edit', you: BEA_PERSON, members: [ANA, { ...BEA_VIEWS, role: 'edit' }, CAI] })]
    await show(shareTrip)
    expect(text()).toContain('Cai Reis · Came by the link')
    expect(screen.queryByRole('combobox', { name: 'Everyone else' })).toBeNull()
  })

  it('says what it gives, who came by it, and who can edit because of it', async () => {
    const fake = fakeSharing()
    fake.nodes = [open([ANA, CAI, BEA_VIEWS])]
    await show(shareTrip)
    expect(who().value).toBe('link-edit')
    expect(text()).toContain('Whoever has the link can read this node and everything under it, write in it, and pass the link on.')
    expect(text()).toContain('Cai Reis · Came by the link')
    expect(text()).toContain('While anyone with the link can edit, Bea Sousa can edit too.')
    expect(screen.queryByRole('combobox', { name: 'What Cai Reis can do' })).toBeNull()
    expect(button('Remove Cai Reis')).toBeTruthy()
    expect(button('Done')).toBeTruthy()
  })

  it('keeps whoever came by it unless the owner says otherwise, once it stops letting people edit', async () => {
    const fake = fakeSharing()
    fake.nodes = [open([ANA, CAI])]
    await show(shareTrip)
    await choose('people')
    expect(text()).toContain('Press Done and the link stops opening this node.')
    const keep = screen.getByRole('switch', { name: 'Keep Cai Reis' })
    expect(keep.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(keep)
    await press('Done')
    expect(asked(fake)).toEqual([{ do: 'link', node: NODE, to: 'people', keep: [] }])
    expect(currentToast()?.text).toBe('The link no longer opens “Trip plan”')
  })

  it('says what a closing still waits for, in the toast and in the window after it', async () => {
    const fake = fakeSharing()
    fake.nodes = [open([ANA, CAI])]
    fake.linkWaits = 'instance'
    await show(shareTrip)
    await choose('people')
    await press('Done')
    const line = 'The link still opens this node. It stops once Aleph can reach your instance.'
    expect(asked(fake)).toEqual([{ do: 'link', node: NODE, to: 'people', keep: [CAI.person] }])
    expect(currentToast()?.text).toBe(line)
    act(shareTrip)
    await settle()
    expect(text()).toContain(line)
  })

  it('resets the link at Done, and not before', async () => {
    const fake = fakeSharing()
    fake.nodes = [open([ANA, CAI])]
    await show(shareTrip)
    await press('Reset link')
    expect(text()).toContain('Press Done and the link you’ve sent stops working. Copy the new one for whoever still needs it.')
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
    await press('Keep this link')
    expect(fake.calls).toEqual([])
    await press('Reset link')
    await press('Done')
    expect(asked(fake)).toEqual([{ do: 'link', node: NODE, to: 'link-edit', keep: [CAI.person], reset: true }])
    expect(currentToast()?.text).toBe('“Trip plan” has a new link')
  })

  it('names whoever left and may still have the link when it is turned on again, and resets it on request', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ linkLeft: [{ person: CAI.person, name: 'Cai Reis' }] })]
    await show(shareTrip)
    expect(text()).not.toContain('Cai Reis')
    await choose('link-edit')
    expect(text()).toContain('Cai Reis isn’t in this node any more, and may still have the link. Reset it to keep them out.')
    await press('Reset link')
    await press('Share')
    expect(asked(fake)).toEqual([{ do: 'link', node: NODE, to: 'link-edit', keep: [], reset: true }])
  })

  it('goes with someone who is removed, unless the owner leaves it', async () => {
    const fake = fakeSharing()
    fake.nodes = [open([ANA, CAI])]
    await show()
    const ask = async () => {
      act(() => {
        openEnding({ how: 'remove', node: NODE, person: CAI.person, name: 'Cai Reis' })
      })
      await settle()
    }
    await ask()
    expect(text()).toContain('Cai Reis may still have the link, which would let them back in.')
    await press('Remove')
    await ask()
    fireEvent.click(screen.getByRole('switch', { name: 'Reset the link too' }))
    await press('Remove')
    const remove = { do: 'remove', node: NODE, person: CAI.person }
    expect(asked(fake)).toEqual([{ ...remove, reset: true }, remove])
  })

  it('tells someone in the node who isn’t its owner, with no link and no choice', async () => {
    const fake = fakeSharing()
    fake.nodes = [node({ owner: BEA_PERSON, link: 'link-edit', members: [{ person: BEA_PERSON, role: 'edit', name: 'Bea Sousa' }, ANA] })]
    await show(shareTrip)
    expect(text()).toContain('Anyone with its link can read this node and write in it.')
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
  })
})

describe('releasing changes to those who read by the link', () => {
  const viewed = (over: Parameters<typeof node>[0] = {}) => node({ link: 'link-view', members: [ANA], ...over })

  it('says what changed since the last release, and that they have it once it is released', async () => {
    const fake = fakeSharing()
    fake.nodes = [viewed({ linkBehind: { changed: 2, fresh: 1, gone: 1 } })]
    await show(shareTrip)
    expect(text()).toContain('Since your last release, 2 nodes changed, 1 is new and 1 is no longer under it, so readers stop seeing it.')
    await press('Release changes')
    expect(asked(fake)).toEqual([{ do: 'release', node: NODE }])
    expect(text()).toContain('Readers have your latest version.')
    expect(screen.queryByRole('button', { name: 'Release changes' })).toBeNull()
  })

  it('holds the window while the release goes out', async () => {
    const fake = fakeSharing()
    fake.nodes = [viewed({ linkBehind: { changed: 1, fresh: 0, gone: 0 } })]
    await show(shareTrip)
    fireEvent.click(button('Release changes'))
    expect(screen.getByRole('status').textContent).toBe('Releasing changes…')
    expect(who().disabled).toBe(true)
    await settle()
    expect(who().disabled).toBe(false)
  })

  it('offers no release while this computer can’t tell what they have', async () => {
    fakeSharing().nodes = [viewed()]
    await show(shareTrip)
    expect(text()).toContain('Aleph can’t tell yet whether readers have your latest version.')
    expect(screen.queryByRole('button', { name: 'Release changes' })).toBeNull()
  })

  it('says that a version is too long, and offers the release again for a shorter one', async () => {
    fakeSharing().nodes = [viewed({ linkWaits: 'too-long' })]
    await show(shareTrip)
    expect(text()).toContain('This version is too long for your instance to keep, so readers don’t have it. Make the node shorter, then release it again.')
    expect(button('Release changes')).toBeTruthy()
  })

  it('says why a release didn’t go out, with what they don’t have as it was', async () => {
    const fake = fakeSharing()
    fake.nodes = [viewed({ linkBehind: { changed: 1, fresh: 0, gone: 0 } })]
    fake.refuse = 'own-instance-away'
    await show(shareTrip)
    await press('Release changes')
    expect(text()).toContain('Aleph can’t reach your instance, so nothing changed.')
    expect(text()).toContain('Since your last release, 1 node changed.')
  })

  it('offers nothing to release for a link that lets people edit', async () => {
    fakeSharing().nodes = [open()]
    await show(shareTrip)
    expect(text()).not.toContain('latest version')
    expect(screen.queryByRole('button', { name: 'Release changes' })).toBeNull()
  })
})
