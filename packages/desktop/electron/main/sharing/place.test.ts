// Where a member's computer stands in a shared node against the stay it holds (docs/plans/accepted-stay.md, rule R2):
// every line of the rule's table, and a change of role read from a log (case 6). Ana shares "Trip plan" with Bea.

import { describe, expect, it } from 'vitest'
import { makeMemberGrant, makeMemberRemoval, makeRoomOpen } from '@aleph/identity'
import type { RoomControl } from '@aleph/shared'
import { ana, bea, tripPlan } from '../../../../relay/src/test-support/parties.js'
import { lastStay } from './kept-copy-id.js'
import type { HeardControl } from './node-store.js'
import { placeOf } from './place.js'

const AT = Date.parse('2027-01-01T10:00:00Z')
const open = makeRoomOpen(tripPlan.seed, { owner: ana.key, node: '019b5a10-0000-7000-8000-00000000d001', at: AT })
const grant = (seq: number, role: 'edit' | 'view' = 'edit', changes?: number) =>
  makeMemberGrant(tripPlan.seed, { person: bea.key, role, seq, at: AT + seq, ...(changes === undefined ? {} : { changes }) })
const removal = (seq: number) => makeMemberRemoval(tripPlan.seed, { person: bea.key, seq, at: AT + seq })
const log = (...controls: RoomControl[]): HeardControl[] => [open, ...controls].map((control, at) => ({ n: at + 1, records: 0, control }))

describe('where a computer of Bea’s stands against the stay it holds', () => {
  it('holds when the log’s last stay of hers is the one it holds, still standing', () => {
    expect(placeOf(1, { stay: 1, ended: false }, false)).toBe('holds')
    expect(placeOf(1, { stay: 1, ended: false }, true)).toBe('holds')
  })

  it('ends when that stay ended', () => {
    expect(placeOf(1, { stay: 1, ended: true }, true)).toBe('ended')
  })

  it('moves to a later stay that stands and that an accept of hers names', () => {
    expect(placeOf(1, { stay: 3, ended: false }, true)).toBe('moved')
  })

  it('ends the stay it holds at a later stay she never accepted, or one that ended too', () => {
    expect(placeOf(1, { stay: 3, ended: false }, false)).toBe('ended')
    expect(placeOf(1, { stay: 3, ended: true }, true)).toBe('ended')
    expect(placeOf(1, { stay: 3, ended: true }, false)).toBe('ended')
  })

  it('waits behind a log that names an earlier stay, or none of hers', () => {
    expect(placeOf(3, { stay: 1, ended: true }, false)).toBe('behind')
    expect(placeOf(3, { stay: 1, ended: false }, true)).toBe('behind')
    expect(placeOf(3, { stay: null, ended: false }, false)).toBe('behind')
    expect(placeOf(null, { stay: null, ended: false }, false)).toBe('behind')
  })

  it('holds a join by her word that hasn’t landed while the log’s stay runs, and ends it when it doesn’t', () => {
    expect(placeOf(null, { stay: 3, ended: false }, false)).toBe('holds')
    expect(placeOf(null, { stay: 3, ended: true }, false)).toBe('ended')
  })

  // Case 6: a change of role while a computer was away keeps the stay, so it holds, and asks for no new accept.
  it('holds through a change of role read from the log, in whatever order the relay stored it', () => {
    for (const controls of [log(grant(1), grant(3, 'view', 1)), log(grant(3, 'view', 1), grant(1)), log(grant(1), grant(2, 'view'))]) {
      const now = lastStay(controls, bea.key, () => true)
      expect(now).toEqual({ stay: 1, ended: false })
      expect(placeOf(1, now, true)).toBe('holds')
    }
  })

  it('ends the first stay after a removal and a new share she never accepted, read from the log', () => {
    const now = lastStay(log(grant(1), removal(2), grant(3)), bea.key, () => true)
    expect(now).toEqual({ stay: 3, ended: false })
    expect(placeOf(1, now, false)).toBe('ended')
  })
})
