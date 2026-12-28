import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import type { BlockWithPlacement, SharedNodeDetails } from '@aleph/shared'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { usePrivateHint } from './usePrivateHint.js'

// What the @ menu says of a node the others in a shared node don't have
// (docs/plans/network.md, rule 11). Every id and name is invented.

const [YOU, ANA, BEA] = ['a', 'b', 'c'].map((letter) => letter.repeat(64)) as [string, string, string]
const TRIP = 'ab000000-0000-4000-a000-000000000001'
const FERRY = 'ab000000-0000-4000-a000-000000000002'
const HOUSE = 'ab000000-0000-4000-a000-000000000003'
const DIARY = 'ab000000-0000-4000-a000-000000000004'

const node = (id: string, members: SharedNodeDetails['members']): SharedNodeDetails => ({
  node: id,
  title: '',
  placed: true,
  ended: false,
  audience: 'people',
  relay: 'wss://relay.example.com',
  online: true,
  opened: true,
  owner: YOU,
  role: 'edit',
  members: [{ person: YOU, role: 'edit' }, ...members],
  you: YOU,
  keyed: true,
  invitations: [],
  unsent: 0,
})

const found = (id: string, over: string[]): BlockWithPlacement =>
  ({ block: { id, content: '' }, ancestors: over.map((blockId) => ({ blockId, content: '' })) }) as BlockWithPlacement

const hintIn = (place: string | undefined, id: string, over: string[] = []) => renderHook(() => usePrivateHint(place)).result.current(found(id, over))

afterEach(() => {
  cleanup()
  windowSharedNodes().take({ nodes: [], joins: [], requests: [], people: [] })
})

describe('the hint on a node to mention in a shared node', () => {
  it('names who has no copy of it, and says nothing of one they all have', () => {
    const [ana, bea] = [ANA, BEA].map((person, i) => ({ person, role: 'edit' as const, name: ['Ana Lima', 'Bea Sousa'][i] ?? '' })) as [
      SharedNodeDetails['members'][number],
      SharedNodeDetails['members'][number],
    ]
    windowSharedNodes().take({ nodes: [node(TRIP, [ana, bea]), node(HOUSE, [ana])], joins: [], requests: [], people: [] })
    expect(hintIn(TRIP, DIARY)).toBe('Ana Lima and Bea Sousa see: private node')
    expect(hintIn(TRIP, HOUSE)).toBe('Bea Sousa sees: private node')
    expect(hintIn(TRIP, TRIP)).toBeUndefined()
    expect(hintIn(TRIP, FERRY, [TRIP])).toBeUndefined()
    expect(hintIn(HOUSE, FERRY, [TRIP])).toBeUndefined()
    expect(hintIn(undefined, DIARY)).toBeUndefined()
  })
})
