import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { IdentityView, PublishAccount, PublishedView } from '@aleph/shared'
import { ANA_PERSON, NONE_VIEW, READY_VIEW, SHEET_WORDS } from '../../test-support/identity-bridge.js'
import { closeSharingDialog, openShare, useSharingDialog } from '../lib/sharing-dialogs.js'
import { followSharing } from '../services/shared-nodes.js'
import { PublishHost } from './PublishHost.js'

// The set-up a first Share… takes (docs/plans/network.md, rule 26): the
// identity, its sheet's check, a handle at an instance, each only while it is
// missing, then the Share window. Every name and address is invented.

const NODE = 'ab000000-0000-4000-a000-000000000001'
const DOMAIN = 'aleph.example'
const ACCOUNT: PublishAccount = { domain: DOMAIN, handle: 'ana', author: ANA_PERSON, registration: 'open' }
const LIMITS = { max_request_bytes: 1, max_items_per_write: 1, max_blocks_per_person: 1, max_devices: 1, max_removals: 1 }

interface Stand {
  identity?: IdentityView
  accounts?: PublishAccount[]
  /** The handle the instance says is held there; null for none. */
  held?: string | null
  /** The instance can't be reached. */
  away?: boolean
  /** The instance gives handles only to the people its operator listed, and Ana isn't one. */
  closed?: boolean
  shared?: Array<{ node: string; owner: string; you: string }>
}

/** The three services' bridges, with the state each test sets; answers the calls the window made. */
function stand({ identity = READY_VIEW, accounts = [], held = null, away = false, closed = false, shared = [] }: Stand): string[] {
  const calls: string[] = []
  let view = identity
  let holds = accounts
  const published = (): PublishedView => ({
    on: true,
    defaultInstance: DOMAIN,
    accounts: holds,
    name: 'Ana Lima',
    changed: [],
    left: 0,
    progress: null,
    operates: [],
  })
  const nothing = () => () => undefined
  vi.stubGlobal('aleph', {
    identity: true,
    identityState: () => Promise.resolve(view),
    onIdentityChanged: nothing,
    identityCreate: () => {
      calls.push('create')
      view = { ...READY_VIEW, sheetConfirmed: false, canShare: false }
      return Promise.resolve({ ok: true, words: SHEET_WORDS })
    },
    identityUnlock: () => {
      calls.push('unlock')
      view = READY_VIEW
      return Promise.resolve({ ok: true })
    },
    onSharingChanged: (callback: (state: unknown) => void) => {
      callback({ nodes: shared, joins: [], requests: [], people: [], ended: [] })
      return () => undefined
    },
    publishedState: () => Promise.resolve(published()),
    onPublishedChanged: nothing,
    onPublishedLeft: nothing,
    publishedLook: () => {
      calls.push('look')
      return Promise.resolve(away ? { ok: false, reason: 'unreachable', domain: DOMAIN } : { ok: true, value: { domain: DOMAIN, held, limits: LIMITS } })
    },
    identitySetName: (name: string) => {
      calls.push(`name ${name}`)
      return Promise.resolve({ ok: true })
    },
    publishedClaim: (_: string, handle: string) => {
      calls.push(`claim ${handle}`)
      if (closed) return Promise.resolve({ ok: false, reason: 'registration-closed', domain: DOMAIN })
      holds = [{ ...ACCOUNT, handle }]
      return Promise.resolve({ ok: true, value: holds[0] })
    },
  })
  followSharing()
  return calls
}

function Window() {
  const open = useSharingDialog()
  return <output>{open?.kind === 'share' ? open.node : 'none'}</output>
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))
const shareNode = async () => {
  render(
    <>
      <PublishHost />
      <Window />
    </>,
  )
  act(() => {
    openShare(NODE)
  })
  await settle()
}
const shown = () => screen.getByRole('status').textContent
const step = () => screen.queryByRole('alertdialog')?.textContent ?? null
const press = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
  await settle()
}

afterEach(() => {
  act(closeSharingDialog)
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

// Backlog #2347: the toast for a published node moved to the Trash offers Unpublish…, so it is heard only where publishing is offered.
describe('a published node moved to the Trash', () => {
  it.each([false, true])('is listened for only where publishing is offered: %s', async (publishing) => {
    stand({})
    const heard = vi.fn(() => () => undefined)
    Object.assign(window.aleph, { publishing, onPublishedLeft: heard })
    render(<PublishHost />)
    await settle()
    expect(heard.mock.calls.length > 0).toBe(publishing)
  })
})

describe('a first Share…', () => {
  it('opens the window at once for someone with a handle, and asks nothing', async () => {
    const calls = stand({ accounts: [ACCOUNT] })
    await shareNode()
    expect(shown()).toBe(NODE)
    expect(step()).toBeNull()
    expect(calls).toEqual([])
  })

  it('asks where the handle is and what it is, in words about sharing, then opens the window', async () => {
    const calls = stand({})
    await shareNode()
    expect(step()).toContain('Where do you want your handle?')
    expect(step()).not.toContain('publish')
    await press('Continue')
    expect(step()).toContain('it’s what people type to share with you')
    expect(step()).not.toContain('publish')
    expect(shown()).toBe('none')
    fireEvent.change(screen.getByLabelText('Handle'), { target: { value: 'ana' } })
    await press('Claim handle')
    // The name is sent once the account it goes to exists, so whoever types the handle reads it.
    expect(calls).toEqual(['look', 'look', 'claim ana', 'name Ana Lima'])
    expect(step()).toBeNull()
    expect(shown()).toBe(NODE)
  })

  it('skips the handle another computer of theirs claimed', async () => {
    stand({ held: 'ana' })
    await shareNode()
    expect(shown()).toBe(NODE)
  })

  it('opens no window while the instance is out of reach, and says so', async () => {
    stand({ away: true })
    await shareNode()
    expect(step()).toContain('Where do you want your handle?')
    await press('Continue')
    expect(step()).toContain('Can’t reach aleph.example. Check your connection, then try again.')
    expect(step()).not.toContain('published')
    expect(shown()).toBe('none')
  })

  it('shares nothing for someone the instance’s operator hasn’t added: it shows the key to send, and the next Share… asks again', async () => {
    stand({ closed: true })
    await shareNode()
    await press('Continue')
    fireEvent.change(screen.getByLabelText('Handle'), { target: { value: 'ana' } })
    await press('Claim handle')
    expect(step()).toContain('aleph.example needs to add you first')
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Copy key', 'Close', 'Try again'])
    await press('Close')
    expect(step()).toBeNull()
    expect(shown()).toBe('none')
    act(() => {
      openShare(NODE)
    })
    await settle()
    expect(step()).toContain('Where do you want your handle?')
    expect(shown()).toBe('none')
  })

  it('makes the identity and shows its sheet for someone with nothing set up', async () => {
    const calls = stand({ identity: NONE_VIEW })
    await shareNode()
    expect(calls).toEqual(['create'])
    expect(step()).toContain('Your recovery sheet')
    expect(shown()).toBe('none')
  })

  it('asks for the sheet’s check of someone who only joined so far, and shares nothing if they say not now', async () => {
    stand({ identity: { ...READY_VIEW, sheetConfirmed: false, canShare: false } })
    await shareNode()
    expect(step()).toContain('Check your recovery sheet before you share?')
    await press('Not now')
    expect(step()).toBeNull()
    expect(shown()).toBe('none')
  })

  it('unlocks a locked key first, and goes on', async () => {
    const calls = stand({ identity: { ...READY_VIEW, keyStore: 'passphrase', locked: true }, accounts: [ACCOUNT] })
    await shareNode()
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'a long passphrase' } })
    await press('Unlock')
    expect(calls).toEqual(['unlock'])
    expect(shown()).toBe(NODE)
  })

  it('shows who is in someone else’s node with no set-up', async () => {
    const calls = stand({
      identity: { ...READY_VIEW, sheetConfirmed: false, canShare: false },
      shared: [{ node: NODE, owner: 'be'.repeat(32), you: ANA_PERSON }],
    })
    await shareNode()
    expect(step()).toBeNull()
    expect(shown()).toBe(NODE)
    expect(calls).toEqual([])
  })
})
