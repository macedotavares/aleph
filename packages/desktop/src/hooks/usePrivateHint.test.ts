// What the @ menu says of a node the others in a shared node don't have
// (docs/plans/network.md, rule 11). Every id and name is invented.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import type { BlockWithPlacement, SharedNodeDetails } from '@aleph/shared'
import type { SharedReplica } from './useSharedNode.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { usePrivateHint } from './usePrivateHint.js'

const [YOU, ANA, BEA] = ['person-you', 'person-ana', 'person-bea'] as const
const NAMES = new Map<string, string>([
  [YOU, 'Cai Rocha'],
  [ANA, 'Ana Lima'],
  [BEA, 'Bea Sousa'],
])
const TRIP = 'node-trip'
const HOUSE = 'node-house'

vi.mock('../services/shared-replica.js', () => ({
  windowReplica: (): Pick<SharedReplica, 'watchMarks' | 'people'> => ({ watchMarks: () => () => undefined, people: () => ({ names: NAMES, here: new Set() }) }),
}))

const node = (id: string, others: readonly string[]): SharedNodeDetails => ({
  node: id,
  title: '',
  relay: 'wss://relay.example.com',
  online: true,
  apart: null,
  opened: true,
  owner: YOU,
  role: 'edit',
  members: [YOU, ...others].map((person) => ({ person, role: 'edit' as const })),
  you: YOU,
  keyed: true,
  invitations: [],
  unsent: 0,
})

const found = (sharedNode?: string): BlockWithPlacement =>
  ({ block: { id: 'row', content: '' }, placement: null, ...(sharedNode === undefined ? {} : { sharedNode }) }) as unknown as BlockWithPlacement
const hintIn = (place: string | undefined, hit: BlockWithPlacement | null) => renderHook(() => usePrivateHint(place)).result.current(hit)
const take = (nodes: SharedNodeDetails[]) => {
  windowSharedNodes().take({ nodes, joins: [], requests: [], people: [], ended: [] })
}

afterEach(() => {
  cleanup()
  take([])
})

describe('the hint on a node to mention in a shared node', () => {
  it('names who doesn’t have the node, and says nothing of one they all have', () => {
    take([node(TRIP, [ANA, BEA]), node(HOUSE, [ANA])])
    expect(hintIn(TRIP, found())).toBe('Ana Lima and Bea Sousa see: private node')
    // The house is shared with Ana, so Bea alone has no copy of it.
    expect(hintIn(TRIP, found(HOUSE))).toBe('Bea Sousa sees: private node')
    expect(hintIn(HOUSE, found(TRIP))).toBeUndefined()
    expect(hintIn(TRIP, found(TRIP))).toBeUndefined()
  })

  it('says nothing of a day, in a row of no shared node, and in a node shared with nobody yet', () => {
    take([node(TRIP, [ANA]), node(HOUSE, [])])
    expect(hintIn(TRIP, null)).toBeUndefined()
    expect(hintIn(undefined, found())).toBeUndefined()
    expect(hintIn(HOUSE, found())).toBeUndefined()
  })
})
