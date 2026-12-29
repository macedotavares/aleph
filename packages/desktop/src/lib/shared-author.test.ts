// Whose node a node is, by the name a page's path and Network show
// (docs/plans/network.md): the name, or the handle with no @, and nothing for
// a node of this person's own.

import { afterEach, describe, expect, it } from 'vitest'
import { remoteRowId, type RemoteReference, type SharedNodeDetails } from '@aleph/shared'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { holdHead, putHead } from './remote-nodes.js'
import { sharedAuthor } from './shared-author.js'

const [ANA, YOU] = ['a'.repeat(64), 'b'.repeat(64)]
const NODE = '019b0000-0000-7000-8000-000000000001'

function share(owner: string, said: { name?: string; handle?: string }): void {
  const node: SharedNodeDetails = {
    node: NODE,
    title: '',
    placed: true,
    ended: false,
    audience: 'people',
    relay: 'wss://relay.example.com',
    online: true,
    opened: true,
    owner,
    role: 'edit',
    members: [{ person: owner, role: 'edit', ...said }],
    you: YOU,
    keyed: false,
    invitations: [],
    unsent: 0,
  }
  windowSharedNodes().take({ nodes: [node], joins: [], requests: [], people: [] })
}

afterEach(() => {
  windowSharedNodes().take({ nodes: [], joins: [], requests: [], people: [] })
})

describe('whose node it is', () => {
  it('is whoever shared it, by name, or by handle with no @', () => {
    share(ANA, { name: 'Ana Lima', handle: 'ana' })
    expect(sharedAuthor(NODE)).toBe('Ana Lima')
    share(ANA, { handle: 'ana' })
    expect(sharedAuthor(NODE)).toBe('ana')
  })

  it('is no one for a node of your own, and for one nobody shares', () => {
    expect(sharedAuthor(NODE)).toBeNull()
    share(YOU, { name: 'Ana Lima' })
    expect(sharedAuthor(NODE)).toBeNull()
    expect(sharedAuthor(undefined)).toBeNull()
  })

  it('is whoever made a public node, once the window has read it', () => {
    const reference: RemoteReference = { domain: 'instance.test', author: ANA, id: NODE }
    const release = holdHead(reference)
    expect(sharedAuthor(remoteRowId(reference))).toBeNull()
    putHead({ reference, state: 'shown', row: null, name: 'Walks', author: { handle: 'ana', name: null, domain: 'instance.test' }, readAt: 1 })
    expect(sharedAuthor(remoteRowId(reference))).toBe('ana')
    release()
  })
})
