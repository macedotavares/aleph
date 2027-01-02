import { describe, expect, it } from 'vitest'
import { linkKeysOf, linkSecretOf, makeLinkJoin, nodeLinkOf } from './node-link.js'
import { PassedChecks } from './passed-checks.js'
import { rosterOf } from './roster.js'
import { makeMemberGrant, makeMemberLeave, makeNodeAudience, makeRoomOpen, makeWrap } from './shared-node.js'
import { at, keys, proofOf, removalOf, seeds } from './vector-parties.js'

// A room's log read again as it grows: each signature is checked once, and what is remembered lets nothing else pass.

/** The memory with a count of the checks it ran. */
class Counted extends PassedChecks {
  ran = 0
  override passes(read: readonly string[], check: () => boolean): boolean {
    return super.passes(read, () => {
      this.ran += 1
      return check()
    })
  }
}

const ROOM = keys.bookshops
const node = seeds.bookshops
const T = (hour: string): number => at(`2026-12-23T${hour}:00Z`)
const open = makeRoomOpen(node, { owner: keys.ana, node: '019b4f2a-7c00-7000-8000-000000000005', at: T('10:00') })
const audience = makeNodeAudience(node, { opens: { audience: 'link-edit', link: nodeLinkOf(node, 1) }, turn: 1, after: 0, keeps: [], seq: 1, at: T('11:00') })
const link = linkKeysOf(linkSecretOf(node, 1), ROOM).seed
const join = makeLinkJoin({ room: ROOM, turn: 1, at: T('12:00') }, link, seeds['cai-laptop'], proofOf('cai', 'cai-laptop'))
const grant = makeMemberGrant(node, { person: keys.bea, role: 'edit', seq: 2, at: T('12:00') })
const leave = makeMemberLeave({ room: ROOM, grant: 2, at: T('13:00') }, seeds['bea-laptop'], proofOf('bea', 'bea-laptop'))
const members = (docs: object[], passed: PassedChecks, removals: Parameters<typeof rosterOf>[2]['removals'] = []) =>
  rosterOf(ROOM, docs, { removals }, passed)?.members.map((member) => member.person)

describe('the checks that passed', () => {
  it('leave a log read again the newest document alone to check, and give the same roster', () => {
    const passed = new Counted()
    expect(members([open, audience, join], passed)).toEqual([keys.ana, keys.cai])
    // The audience, the join by its person's computer, and the join by the link's key.
    expect(passed.ran).toBe(3)
    expect(members([open, audience, join, grant], passed)).toEqual([keys.ana, keys.cai, keys.bea])
    expect(passed.ran).toBe(4)
  })

  it('pass no document that carries the signature of another', () => {
    const passed = new PassedChecks()
    expect(members([open, audience, join, grant], passed)).toHaveLength(3)
    const turned = { ...join, join: { ...join.join, person: keys.bea } }
    const raised = { ...grant, subject: keys.cai }
    expect(members([open, audience, turned, raised], passed)).toEqual([keys.ana])
    // The same join, by a signature of another link's key.
    const other = makeLinkJoin(
      { room: ROOM, turn: 1, at: T('12:00') },
      linkKeysOf(linkSecretOf(node, 2), ROOM).seed,
      seeds['cai-laptop'],
      proofOf('cai', 'cai-laptop'),
    )
    expect(members([open, audience, { ...join, link_sig: other.link_sig }], passed)).toEqual([keys.ana])
  })

  it('judge a document anew once the computer that signed it is removed', () => {
    const passed = new PassedChecks()
    const log = [open, grant, leave]
    expect(members(log, passed)).toEqual([keys.ana])
    expect(members(log, passed, [removalOf('bea', 'bea-laptop')])).toEqual([keys.ana, keys.bea])
    expect(members(log, passed)).toEqual([keys.ana])
  })

  it('leave out the keys wrapped for each person, which say nothing of who is a member', () => {
    const passed = new Counted()
    const wrap = makeWrap(
      { room: ROOM, to: keys.cai, kind: 'person', epoch: 1, epochKey: new Uint8Array(32).fill(7) },
      seeds['ana-desktop'],
      proofOf('ana', 'ana-desktop'),
    )
    expect(members([open, audience, join, wrap], passed)).toEqual([keys.ana, keys.cai])
    expect(passed.ran).toBe(3)
  })

  it('keep no check that failed, and start afresh past their size', () => {
    const passed = new Counted(2)
    expect(passed.passes(['a'], () => false)).toBe(false)
    expect(passed.passes(['a'], () => true)).toBe(true)
    expect(passed.passes(['b'], () => true)).toBe(true)
    expect(passed.passes(['a'], () => false)).toBe(true)
    expect(passed.passes(['c'], () => true)).toBe(true)
    expect(passed.passes(['a'], () => false)).toBe(false)
  })

  it('tell apart two lists of parts that run together alike', () => {
    const passed = new PassedChecks()
    expect(passed.passes(['ab', 'c'], () => true)).toBe(true)
    expect(passed.passes(['a', 'bc'], () => false)).toBe(false)
  })
})
