// Copy link (backlog #2186): which link it is, and who the toast says it opens for.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { referenceAddress, type SharedNodeDetails } from '@aleph/shared'

const details = new Map<string, SharedNodeDetails>()
const told: string[] = []
vi.mock('../services/shared-nodes.js', () => ({ windowSharedNodes: () => ({ detailsOf: (id: string) => details.get(id) }) }))
vi.mock('../lib/toast.js', () => ({ showToast: (text: string) => told.push(text) }))
vi.mock('../lib/shared-ipc.js', () => ({ shareIpc: { network: () => Promise.resolve({ ok: true, link: 'https://garden.example/@alice/n#link' }) } }))
vi.mock('../services/public-node-page.js', () => ({ pageOf: (id: string) => Promise.resolve(id === 'placed' ? `remote:garden.example/${CARLA}/n` : id) }))
vi.mock('./usePublished.js', () => ({ publishedCalls: { publicLink: () => Promise.resolve('https://garden.example/@alice/n') } }))
vi.mock('./useShareState.js', () => ({ insideSharedNode: (id: string) => id === 'inside' }))

const { copyLink, copyPrivateLink, hasPublicLink } = await import('./copy-link.js')

const ALICE = 'a'.repeat(64)
const BOB = 'b'.repeat(64)
const CARLA = 'c'.repeat(64)

function share(audience: SharedNodeDetails['audience'], others: SharedNodeDetails['members'], owner = ALICE): void {
  const members = [{ person: owner, role: 'edit' as const }, ...others]
  const node = {
    node: 'n',
    title: 'Notes',
    relay: 'relay.garden.example',
    online: true,
    opened: true,
    placed: true,
    ended: false,
    keyed: true,
    invitations: [],
    unsent: 0,
  }
  details.set('n', { ...node, owner, you: ALICE, role: 'edit', audience, members })
}

let copied = ''
/** Copies `id`'s link and answers it with what the toast said. */
async function copy(id: string, published?: string): Promise<[string, string | undefined]> {
  await copyLink(id, published)
  return [copied, told.at(-1)]
}

describe('Copy link', () => {
  beforeEach(() => {
    details.clear()
    told.length = 0
    vi.stubGlobal('navigator', { clipboard: { writeText: (text: string) => Promise.resolve(void (copied = text)) } })
  })

  it('is this person’s own link for a node nobody else is in', async () => {
    expect(await copy('n')).toEqual(['aleph://id/n', 'Link copied. It opens only in your Aleph.'])
    share('people', [])
    expect(await copy('n')).toEqual(['aleph://id/n', 'Link copied. It opens only in your Aleph.'])
  })

  it('is the link others open once the node is shared, and names who it opens for', async () => {
    const bob = { person: BOB, role: 'edit' as const, name: 'Bob Tan' }
    share('people', [bob])
    expect(await copy('n')).toEqual(['https://garden.example/@alice/n#link', 'Link copied. It opens for Bob Tan.'])
    share('people', [bob, { person: CARLA, role: 'view' }])
    expect((await copy('n'))[1]).toBe('Link copied. It opens for the 2 people you shared with.')
    share('link-edit', [])
    expect(await copy('n')).toEqual(['https://garden.example/@alice/n#link', 'Link copied. Anyone with it can edit.'])
    share('link-view', [bob])
    expect((await copy('n'))[1]).toBe('Link copied. Anyone with it can view.')
  })

  it('is the public address of a node that only has readers', async () => {
    expect(await copy('n', 'garden.example')).toEqual(['https://garden.example/@alice/n', 'Link copied. Anyone with it can view.'])
  })

  it('leaves the aleph:// link to be had of a node that has the other one, and says who has the node', async () => {
    expect(hasPublicLink('n', undefined)).toBe(false)
    expect(hasPublicLink('n', 'garden.example')).toBe(true)
    await copyPrivateLink('n')
    expect([copied, told.at(-1)]).toEqual(['aleph://id/n', 'Link copied. It opens only in your Aleph.'])
    share('people', [{ person: BOB, role: 'edit', name: 'Bob Tan' }])
    expect(hasPublicLink('n', undefined)).toBe(true)
    await copyPrivateLink('n')
    expect([copied, told.at(-1)]).toEqual(['aleph://id/n', 'Link copied. It opens for the people who have this node.'])
    // Someone else's: Copy link gives this one already, or the node's public address.
    share('link-edit', [{ person: ALICE, role: 'edit' }], BOB)
    expect(hasPublicLink('n', undefined)).toBe(false)
    expect(hasPublicLink(`remote:garden.example/${CARLA}/n`, 'garden.example')).toBe(false)
  })

  it('is the node’s address for a row that is someone’s public node', async () => {
    const [link, told] = await copy('placed')
    expect(link).toBe(referenceAddress({ domain: 'garden.example', author: CARLA, id: 'n' }))
    expect(told).toBe('Link copied. Anyone with it can view.')
  })

  it('opens for whoever has the node, in one that is somebody else’s or a row of a shared one', async () => {
    share('link-edit', [{ person: ALICE, role: 'edit' }], BOB)
    expect(await copy('n')).toEqual(['aleph://id/n', 'Link copied. It opens for the people who have this node.'])
    expect((await copy('inside'))[1]).toBe('Link copied. It opens for the people who have this node.')
  })
})
