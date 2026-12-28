import { describe, expect, it } from 'vitest'
import { makeProfile, signProfile } from '@aleph/identity'
import type { SharedNodeDetails, SignedProfile } from '@aleph/shared'
import { ana, anaDesktop, bea } from '../../../relay/src/test-support/parties.js'
import { withNames } from './sharing-names'

// A member's name comes from the card they signed, and only from that
// (docs/plans/shared-node.md, D30). Every name here is invented.

const card = signProfile(makeProfile({ author: ana.key, name: 'Ana Lima', issuedAt: Date.parse('2026-12-20T09:00:00Z') }), anaDesktop.seed, anaDesktop.proof)

const details: SharedNodeDetails[] = [
  {
    title: 'Trip plan',
    placed: true,
    ended: false,
    audience: 'people',
    node: 'ab000000-0000-4000-a000-000000000001',
    relay: 'wss://relay.example',
    online: true,
    opened: true,
    owner: ana.key,
    role: 'edit',
    members: [
      { person: ana.key, role: 'edit' },
      { person: bea.key, role: 'edit' },
    ],
    you: ana.key,
    keyed: true,
    invitations: [],
    unsent: 0,
  },
]

/** The names read from a node whose document holds `cards`, or from none. */
function names(cards: Array<[string, SignedProfile]> | null) {
  const held = cards === null ? null : { document: { members: () => new Map(cards) } }
  return withNames({ peek: () => held }, details)[0]?.members.map((member) => member.name)
}

describe('the names of a shared node’s members', () => {
  it('reads each from the card its person signed', () => {
    expect(names([[ana.key, card]])).toEqual(['Ana Lima', undefined])
  })

  it('leaves out a card that was changed, one under another person’s key, and anything else', () => {
    expect(names([[ana.key, { ...card, profile: { ...card.profile, name: 'Someone else' } }]])).toEqual([undefined, undefined])
    expect(names([[bea.key, card]])).toEqual([undefined, undefined])
    expect(names([[ana.key, JSON.parse('"not a card"') as SignedProfile]])).toEqual([undefined, undefined])
    expect(names(null)).toEqual([undefined, undefined])
  })
})
