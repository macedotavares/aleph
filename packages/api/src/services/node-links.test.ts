// What a node's private link opens, as the instance keeps it (docs/formats/instance-api.md, The links):
// which answer stands, what stays of a link that closed, whose room an address takes, and what goes
// when its owner leaves or the operator takes the node down. Every name is invented.

import { signHandleRelease } from '@aleph/identity'
import type { LinkAnswer } from '@aleph/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { claimNames, claimOf, newInstance } from '../test-support/documents.js'
import { AT, day, DOMAIN, MINUTE } from '../test-support/instance.js'
import { answerOf, freshKey, keepOf, linkPath, NODE_ID, sealedRows } from '../test-support/links.js'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop, cai, removalOf } from '../test-support/parties.js'
import { applyHere } from './operator.js'

let on = newInstance()
const live = (saying: Parameters<typeof answerOf>[1] = {}) => answerOf({ live: freshKey() }, saying)
const closed = (saying: Parameters<typeof answerOf>[1] = {}) => answerOf('nothing', saying)
const keep = (answer: LinkAnswer, how: Parameters<typeof keepOf>[1] = {}) => {
  const said = on.links.keep(linkPath, keepOf(answer, how), AT)
  return said.ok ? said.value.result : said.error.code
}
/** The answer the address gives: its document, or the code it refuses with. */
const served = () => {
  const found = on.links.read(linkPath)
  return found.ok ? (JSON.parse(new TextDecoder().decode(found.value)) as { answer: LinkAnswer }).answer : found.error.code
}
const bytesHeld = () => on.store.countHeld(ana.key).bytes

beforeEach(() => {
  on = newInstance()
  claimNames(on)
})

describe('the answer that stands', () => {
  it('is served as it was signed, and is unchanged when it comes again', () => {
    const answer = live()
    expect(keep(answer)).toBe('stored')
    expect(served()).toEqual(answer)
    expect(keep(answer, { by: anaLaptop })).toBe('unchanged')
  })

  it('gives way to a higher number in its turn, and to a higher turn whatever its number', () => {
    keep(live({ turn: 2, seq: 20 }))
    const later = live({ turn: 2, seq: 21 })
    expect(keep(later)).toBe('stored')
    const reset = live({ turn: 3, seq: 5, number: 2 })
    expect(keep(reset)).toBe('stored')
    expect(served()).toEqual(reset)
  })

  it('refuses an older one and says where the room stands', () => {
    const now = live({ turn: 2, seq: 20 })
    keep(now)
    for (const old of [live({ turn: 1, seq: 30 }), live({ turn: 2, seq: 19 })]) {
      expect(on.links.keep(linkPath, keepOf(old), AT)).toEqual({ ok: false, error: { code: 'stale', link: { turn: 2, seq: 20, audience: now.audience } } })
    }
    expect(served()).toEqual(now)
  })

  it('refuses one for another audience of the turn it holds', () => {
    keep(live({ turn: 1, seq: 10 }))
    expect(keep(closed({ turn: 1, seq: 99 }))).toBe('stale')
  })

  it('is, of two with one number, the same whichever arrives first', () => {
    const pair = [live(), live()]
    const [lower, higher] = pair.sort((a, b) => (a.sig < b.sig ? -1 : 1)) as [LinkAnswer, LinkAnswer]
    expect([keep(higher), keep(lower)]).toEqual(['stored', 'stored'])
    expect(keep(higher)).toBe('stale')
    expect(served()).toEqual(lower)
  })
})

describe('a link that closed', () => {
  it('answers as an address that never had one, and takes no older answer back', () => {
    const never = served()
    const open = live({ turn: 1 })
    keep(open)
    expect(keep(closed({ turn: 2 }))).toBe('stored')
    expect(served()).toBe(never)
    expect(never).toBe('not-found')
    expect(on.links.read({ person: cai.key, node: 'nothing-here' })).toEqual(on.links.read(linkPath))
    expect(on.links.readRelease(linkPath)).toEqual(on.links.read(linkPath))
    expect(keep(open)).toBe('stale')
    expect(served()).toBe('not-found')
  })

  it('keeps its turn and number alone', () => {
    const key = freshKey()
    const release = sealedRows(key, 200, 'Row')
    const before = bytesHeld()
    keep(answerOf({ release, key }), { sealed: release })
    expect(bytesHeld() - before).toBeGreaterThan(release.length)
    keep(closed({ turn: 2 }))
    expect(bytesHeld() - before).toBe(512)
  })

  it('can be closed here though it never opened here, so an answer still on its way opens nothing', () => {
    expect(keep(closed({ turn: 2 }))).toBe('stored')
    expect(keep(closed({ turn: 2 }))).toBe('unchanged')
    expect(keep(live({ turn: 1 }))).toBe('stale')
  })

  it('opens again at a later turn', () => {
    keep(live({ turn: 1 }))
    keep(closed({ turn: 2 }))
    expect(keep(live({ turn: 3 }))).toBe('stored')
    expect(served()).toMatchObject({ opens: 'live', turn: 3 })
  })
})

describe('a release', () => {
  const key = freshKey()
  const release = sealedRows(key, 3, 'Row')
  const sealedServed = () => {
    const found = on.links.readRelease(linkPath)
    return found.ok ? new Uint8Array(Buffer.from(found.value.sealed, 'base64')) : found.error.code
  }

  it('comes with its sealed bytes, or is refused', () => {
    expect(keep(answerOf({ release, key }))).toBe('malformed')
    expect(served()).toBe('not-found')
    expect(keep(answerOf({ release, key }), { sealed: release })).toBe('stored')
    expect(sealedServed()).toEqual(release)
  })

  it('needs them no more once they are held, for a new answer about the same bytes', () => {
    keep(answerOf({ release, key }), { sealed: release })
    expect(keep(answerOf({ release, key }, { seq: 11 }))).toBe('stored')
    expect(sealedServed()).toEqual(release)
    expect(keep(answerOf({ release: sealedRows(key, 3, 'Other'), key }, { seq: 12 }))).toBe('malformed')
  })

  it('goes when the link opens the live node in its place', () => {
    keep(answerOf({ release, key }), { sealed: release })
    keep(live({ turn: 2 }))
    expect(sealedServed()).toBe('not-found')
  })

  it('counts toward its owner, and closing is taken whatever they hold', () => {
    on = newInstance({ bytes_per_author: 6000 })
    claimNames(on)
    const big = sealedRows(key, 200, 'Row')
    expect(keep(answerOf({ release: big, key }), { sealed: big })).toBe('over-quota')
    expect(served()).toBe('not-found')
    expect(keep(live())).toBe('stored')
    const tight = newInstance({ bytes_per_author: 1 }, on.store)
    expect(tight.links.keep(linkPath, keepOf(closed({ turn: 2 })), AT)).toEqual({ ok: true, value: { result: 'stored' } })
  })
})

describe('whose link an address has', () => {
  it('takes no room a stranger made in the owner’s name', () => {
    keep(live())
    const held = served()
    // Cai makes a room that names Ana as its owner and Ana's node as its own, and sends it from Bea's computer, or from no computer of Ana's.
    const fake = live({ room: cai, turn: 9 })
    expect(keep(fake, { room: cai, by: beaLaptop, over: {} })).toBe('wrong-person')
    expect(keep(fake, { room: cai, by: beaLaptop, over: { person: bea.key } })).toBe('address-mismatch')
    expect(served()).toEqual(held)
  })

  it('is the last room the owner kept there, and the other keeps where it stood', () => {
    const first = live()
    const second = live({ room: cai })
    keep(first)
    expect(keep(second, { room: cai })).toBe('stored')
    expect(served()).toEqual(second)
    expect(on.store.linkOfRoom(first.issuer)).toMatchObject({ turn: 1, live: 0 })
    expect(keep(closed({ turn: 2 }))).toBe('stored')
    expect(served()).toEqual(second)
  })

  it('refuses a write by a computer that was removed, for another instance, or signed ahead of the clock', () => {
    const answer = live()
    expect(keep(answer, { domain: 'other.example' })).toBe('wrong-domain')
    expect(keep(live({ at: AT + 10 * MINUTE }))).toBe('ahead-of-clock')
    on.signers.storeRemoval({ person: ana.key, device: anaLaptop.key }, removalOf(anaLaptop, day(13)), AT)
    expect(keep(answer, { by: anaLaptop })).toBe('removed')
    expect(keep(answer)).toBe('stored')
  })
})

describe('the owner and the operator', () => {
  it('leaving drops what the links open and keeps where they stand', () => {
    const answer = live({ turn: 2 })
    keep(answer)
    const release = signHandleRelease({ domain: DOMAIN, author: ana.key, releasedAt: day(20) }, anaDesktop.seed, anaDesktop.proof)
    expect(on.names.leave(ana.key, release, AT).ok).toBe(true)
    expect(served()).toBe('not-found')
    expect(keep(answer)).toBe('not-registered')
    on.names.claim('ana', claimOf('ana', { at: day(21) }), AT)
    expect(keep(live({ turn: 1 }))).toBe('stale')
    // Back on the instance, the answer that stood is taken again.
    expect(keep(answer)).toBe('stored')
    expect(served()).toEqual(answer)
  })

  it('a node with a link and no public page can be taken down, and its link closed while it is', () => {
    keep(live())
    const at = { author: ana.key, id: NODE_ID }
    expect(on.takedowns.takeDown(at, { reason: 'It lists where people live.', note: null }, AT)).toEqual({ ok: true, value: { nodes: 1 } })
    expect([served(), keep(live({ turn: 2 }))]).toEqual(['taken-down', 'taken-down'])
    expect(keep(closed({ turn: 2 }))).toBe('stored')
    on.takedowns.letBack(at)
    expect(served()).toBe('not-found')
  })
})

it('keeps its person’s handle from being freed until it closes', () => {
  const free = () => applyHere(on.store, { do: 'free-name', name: 'ana' }, AT).ok
  keep(live())
  expect(free()).toBe(false)
  keep(closed({ turn: 2 }))
  expect(free()).toBe(true)
})
