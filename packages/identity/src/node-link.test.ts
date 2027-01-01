import { randomBytes } from 'node:crypto'
import { parseLinkPart, type NodeAudienceDoc, type PublicKeyHex, type Roster } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { publicKeyOf } from './keys.js'
import { linkAnswerOf, linkKeysOf, linkPartOf, linkSecretOf, makeLinkAnswer, makeLinkJoin, nodeLinkOf, openLinkBox, sealForLink } from './node-link.js'
import { nextTurn, rosterOf } from './roster.js'
import {
  checkControl,
  makeEpoch,
  makeMemberAccept,
  makeMemberGrant,
  makeMemberLeave,
  makeMemberRemoval,
  makeNodeAudience,
  makeRoomOpen,
  type AudienceInput,
} from './shared-node.js'
import { makeDeviceStatement } from './statements.js'
import { at, keys, proofOf, removalOf, seeds, type PartyName } from './vector-parties.js'

// A private link's keys, its answer and who comes by it (docs/formats/shared-node.md, The link). Ana owns the node.
// Each test of the roster reads its log in many orders, since the relay's order is the relay's word.

const ROOM = keys.bookshops
const node = seeds.bookshops
const NONE = { removals: [] }
const makeSeed = (): Uint8Array => new Uint8Array(randomBytes(32))
const T = (hour: string): number => at(`2026-12-23T${hour}:00Z`)
const open = makeRoomOpen(node, { owner: keys.ana, node: '019b4f2a-7c00-7000-8000-000000000005', at: T('10:00') })

interface Joiner {
  person: PublicKeyHex
  seed: Uint8Array
  proof: ReturnType<typeof proofOf>
}
const party = (person: PartyName, device: PartyName): Joiner => ({ person: keys[person], seed: seeds[device], proof: proofOf(person, device) })
const bea = party('bea', 'bea-laptop')
const cai = party('cai', 'cai-laptop')
/** Someone new, with a person's key and a computer of their own. */
function stranger(): Joiner {
  const [personSeed, seed] = [makeSeed(), makeSeed()]
  return {
    person: publicKeyOf(personSeed),
    seed,
    proof: { device: publicKeyOf(seed), statement: makeDeviceStatement(personSeed, publicKeyOf(seed), T('09:00')) },
  }
}

const audience = (turn: number, seq: number, opens: AudienceInput, keeps: PublicKeyHex[] = []): NodeAudienceDoc =>
  makeNodeAudience(node, { opens, turn, after: turn - 1, keeps, seq, at: T('11:00') })
const edits = (number: number): AudienceInput => ({ audience: 'link-edit', link: nodeLinkOf(node, number) })
const views = (number: number): AudienceInput => ({ audience: 'link-view', link: nodeLinkOf(node, number) })
const people: AudienceInput = { audience: 'people' }
const join = (who: Joiner, turn: number, number = 1, hour = '12:00') =>
  makeLinkJoin({ room: ROOM, turn, at: T(hour) }, linkKeysOf(linkSecretOf(node, number), ROOM).seed, who.seed, who.proof)
const leave = (who: Joiner, stay: number) => makeMemberLeave({ room: ROOM, grant: stay, at: T('14:00') }, who.seed, who.proof)
const removal = (who: Joiner, seq: number) => makeMemberRemoval(node, { person: who.person, seq, at: T('13:00') })
const grant = (who: Joiner, role: 'edit' | 'view', seq: number, changes?: number) =>
  makeMemberGrant(node, { person: who.person, role, seq, at: T('13:30'), ...(changes === undefined ? {} : { changes }) })

/** The roster of `docs`, which has to be the same with each of them first, last, and in both directions. */
function read(...docs: object[]): Roster {
  const turned = docs.map((_, i) => [...docs.slice(i), ...docs.slice(0, i)])
  const [first, ...others] = turned.flatMap((order) => [order, [...order].reverse()]).map((order) => rosterOf(ROOM, [open, ...order], NONE))
  if (first === undefined || first === null) throw new Error('the log opens no room')
  for (const other of others) expect(other).toEqual(first)
  return first
}
/** What the roster says of `who`: their role, the number of their stay, and how they came. */
function placeOf(roster: Roster, who: Joiner): [string, number, ...string[]] | null {
  const member = roster.members.find(({ person }) => person === who.person)
  if (member === undefined) return null
  return [
    member.role,
    member.seq,
    ...(member.by_link === true ? ['link'] : []),
    ...(member.raised === true ? ['raised'] : []),
    ...(member.accepted ? [] : ['waits']),
  ]
}

describe('a link’s keys', () => {
  it('differ by the link’s number, by the node, and among themselves', () => {
    const made = [linkSecretOf(node, 1), linkSecretOf(node, 2), linkSecretOf(node, 256), linkSecretOf(seeds.cai, 1)]
    const all = [
      ...made,
      ...(Object.values(linkKeysOf(linkSecretOf(node, 1), ROOM)) as Uint8Array[]),
      ...(Object.values(linkKeysOf(linkSecretOf(node, 1), keys.cai)) as Uint8Array[]),
    ]
    expect(new Set(all.map((bytes) => Buffer.from(bytes).toString('hex'))).size).toBe(all.length)
  })

  it('refuse a number that is no link’s', () => {
    for (const number of [0, -1, 1.5, 2 ** 32]) expect(() => linkSecretOf(node, number)).toThrow(/numbered from 1/u)
  })

  it('come from the text after the link’s #, which reads in one way alone', () => {
    const part = linkPartOf(node, 1)
    expect(part).toHaveLength(66)
    expect(Buffer.from(parseLinkPart(part)?.secret ?? []).equals(Buffer.from(linkSecretOf(node, 1)))).toBe(true)
    for (const wrong of ['', part.slice(1), `${part}A`, `B${part.slice(1)}`, `${part.slice(0, 65)}B`, ` ${part.slice(1)}`])
      expect(parseLinkPart(wrong)).toBeNull()
  })

  it('seal a key that no other key of the link opens, and no change of the box passes', () => {
    const { live, release } = linkKeysOf(linkSecretOf(node, 1), ROOM)
    const key = makeSeed()
    const box = sealForLink(live, key)
    expect(openLinkBox(live, box)).toEqual(key)
    expect(openLinkBox(release, box)).toBeNull()
    expect(openLinkBox(live, `${box.startsWith('A') ? 'B' : 'A'}${box.slice(1)}`)).toBeNull()
    expect(openLinkBox(live, 7)).toBeNull()
  })
})

describe('someone who comes by the link', () => {
  it('may edit, at the number of the audience they came by, and needs no accept', () => {
    expect(placeOf(read(audience(1, 1, edits(1)), join(cai, 1)), cai)).toEqual(['edit', 1, 'link'])
  })

  it('comes in only by a link that lets them edit, with that link, and at its own turn', () => {
    expect(placeOf(read(audience(1, 1, views(1)), join(cai, 1)), cai)).toBeNull()
    expect(placeOf(read(audience(1, 1, edits(1)), join(cai, 1, 2)), cai)).toBeNull()
    expect(placeOf(read(audience(1, 1, edits(1)), join(cai, 2)), cai)).toBeNull()
  })

  it('has no place by a join that arrives after the link closed, however early its time', () => {
    expect(placeOf(read(audience(1, 1, edits(1)), audience(2, 2, people), join(cai, 1, 1, '10:30')), cai)).toBeNull()
  })

  it('stays through each audience that keeps them, and goes at the first that doesn’t', () => {
    const log = [audience(1, 1, edits(1)), join(cai, 1), audience(2, 2, people, [cai.person])]
    expect(placeOf(read(...log), cai)).toEqual(['edit', 1, 'link'])
    expect(placeOf(read(...log, audience(3, 3, views(2), [cai.person])), cai)).toEqual(['edit', 1, 'link'])
    expect(placeOf(read(...log, audience(3, 3, views(2)), audience(4, 4, edits(2), [cai.person])), cai)).toBeNull()
  })

  it('has the later stay when dropped, back by a later opening, and kept', () => {
    const log = [
      audience(1, 1, edits(1)),
      join(cai, 1),
      audience(2, 2, people),
      audience(3, 3, edits(2)),
      join(cai, 3, 2),
      audience(4, 4, people, [cai.person]),
    ]
    expect(placeOf(read(...log), cai)).toEqual(['edit', 3, 'link'])
  })

  it('has the earlier of two stays that both count, and the earlier time of two computers’ joins', () => {
    const log = [audience(1, 1, edits(1)), join(cai, 1, 1, '12:30'), join(cai, 1, 1, '12:00'), audience(2, 2, edits(2), [cai.person]), join(cai, 2, 2)]
    const roster = read(...log)
    expect(placeOf(roster, cai)).toEqual(['edit', 1, 'link'])
    expect(roster.members.at(-1)?.since).toBe('2026-12-23T12:00:00Z')
  })

  it('goes by a removal above their number or a leave that names it, and never back by the same opening', () => {
    const log = [audience(1, 2, edits(1)), join(cai, 1)]
    expect(placeOf(read(...log, removal(cai, 3)), cai)).toBeNull()
    expect(placeOf(read(...log, leave(cai, 2)), cai)).toBeNull()
    expect(placeOf(read(...log, removal(cai, 3), join(cai, 1, 1, '15:00')), cai)).toBeNull()
    expect(placeOf(read(...log, removal(cai, 1)), cai)).toEqual(['edit', 2, 'link'])
    expect(placeOf(read(...log, removal(cai, 3), audience(2, 4, edits(2)), join(cai, 2, 2)), cai)).toEqual(['edit', 4, 'link'])
  })

  it('keeps the node when the computer they joined on is removed, and no new join of that computer passes its check', () => {
    const removals = { removals: [removalOf('cai', 'cai-laptop')] }
    const roster = rosterOf(ROOM, [open, audience(1, 1, edits(1)), join(cai, 1)], removals)
    expect(roster === null ? null : placeOf(roster, cai)).toEqual(['edit', 1, 'link'])
    expect(checkControl(join(cai, 1), ROOM, removals)).toEqual({ ok: false, reason: 'removed' })
  })

  it('is kept with 149 others by a reset, and someone removed comes back by neither the old link nor their key', () => {
    const crowd = Array.from({ length: 149 }, stranger)
    const joins = [...crowd, cai, bea].map((who) => join(who, 1))
    const reset = audience(
      2,
      3,
      edits(2),
      [...crowd, cai].map(({ person }) => person),
    )
    const roster = rosterOf(ROOM, [open, audience(1, 1, edits(1)), ...joins, removal(bea, 2), reset, join(bea, 1, 1, '15:00')], NONE)
    expect(roster?.members.filter((member) => member.by_link === true && member.seq === 1)).toHaveLength(150)
    expect(roster === null ? null : placeOf(roster, bea)).toBeNull()
  })
})

describe('someone the owner named', () => {
  it('may edit while whoever has the link may, at their own number, and views again after', () => {
    const log = [grant(bea, 'view', 1), makeMemberAccept({ room: ROOM, grant: 1, at: T('10:30') }, bea.seed, bea.proof)]
    expect(placeOf(read(...log), bea)).toEqual(['view', 1])
    expect(placeOf(read(...log, audience(1, 2, edits(1))), bea)).toEqual(['edit', 1, 'raised'])
    expect(placeOf(read(...log, audience(1, 2, views(1))), bea)).toEqual(['view', 1])
    expect(placeOf(read(...log, audience(1, 2, edits(1)), audience(2, 3, people)), bea)).toEqual(['view', 1])
    expect(placeOf(read(...log, audience(1, 2, edits(1)), leave(bea, 1)), bea)).toBeNull()
  })

  it('gets nothing from a join while a grant of theirs stands', () => {
    expect(placeOf(read(grant(bea, 'view', 1), audience(1, 2, edits(1)), join(bea, 1), audience(2, 3, people, [bea.person])), bea)).toEqual([
      'view',
      1,
      'waits',
    ])
  })

  it('goes on with the stay they came by the link for, with no accept, also once that opening ended', () => {
    const log = [audience(1, 1, edits(1)), join(cai, 1)]
    expect(placeOf(read(...log, grant(cai, 'view', 2, 1), audience(2, 3, people)), cai)).toEqual(['view', 2])
    expect(placeOf(read(...log, audience(2, 2, people), grant(cai, 'edit', 3, 1)), cai)).toEqual(['edit', 3])
    // Their leave of the stay they came by reaches every grant that changes it.
    expect(placeOf(read(...log, grant(cai, 'view', 2, 1), grant(cai, 'edit', 3, 2), leave(cai, 1)), cai)).toBeNull()
  })

  it('is asked again by a grant that adds them, after the stay by the link ended', () => {
    const log = [audience(1, 1, edits(1)), join(cai, 1), audience(2, 2, people)]
    expect(placeOf(read(...log, grant(cai, 'view', 3)), cai)).toEqual(['view', 3, 'waits'])
  })
})

describe('the audience that holds', () => {
  const held = (...docs: object[]) => {
    const { audience: one } = read(...docs)
    return [one?.audience, one?.turn, one?.link?.number ?? null, one?.last_link]
  }

  it('is the highest turn’s, whatever the numbers, and the next one comes after it', () => {
    expect(held(audience(2, 3, people), audience(1, 9, edits(1)))).toEqual(['people', 2, null, 1])
    expect(nextTurn(read(audience(1, 9, edits(1)), audience(2, 3, people)))).toEqual({ turn: 3, after: 2 })
    expect(nextTurn(rosterOf(ROOM, [open], NONE))).toEqual({ turn: 1, after: 0 })
  })

  it('is at one turn the narrower, then the later link’s, then the lower signature’s', () => {
    expect(held(audience(1, 1, edits(1)), audience(1, 2, views(1)))).toEqual(['link-view', 1, 1, 1])
    expect(held(audience(1, 1, edits(1)), audience(1, 2, edits(2)))).toEqual(['link-edit', 1, 2, 2])
    const two = [audience(1, 1, edits(1)), audience(1, 2, edits(1))]
    expect(read(...two).audience?.seq).toBe([...two].sort((a, b) => (a.sig < b.sig ? -1 : 1))[0]?.seq)
  })

  it('opens nothing by a link that a reset ended, also where the reset doesn’t hold at its own turn', () => {
    expect(held(audience(1, 1, edits(2)), audience(2, 2, edits(1)))).toEqual(['people', 2, null, 2])
    expect(held(audience(1, 1, edits(2)), audience(1, 2, people), audience(2, 3, edits(1)))).toEqual(['people', 2, null, 2])
  })

  it('leaves the people a reset keeps the opening they came by', () => {
    expect(placeOf(read(audience(1, 1, edits(1)), join(cai, 1), audience(2, 2, edits(2), [cai.person])), cai)).toEqual(['edit', 1, 'link'])
  })
})

describe('the link’s answer that holds', () => {
  const box = sealForLink(linkKeysOf(linkSecretOf(node, 1), ROOM).live, makeSeed())
  const live = (to: Roster, seq: number, epoch = 0, number = 1) => {
    if (to.audience === undefined) throw new Error('no audience to answer for')
    return makeLinkAnswer(node, {
      to: to.audience,
      opens: { opens: 'live', link: nodeLinkOf(node, number), relay: 'wss://relay.example', epoch, box },
      seq,
      at: T('11:30'),
    })
  }
  const answered = (docs: object[], ...answers: object[]) =>
    [[...docs, ...answers], [...answers].reverse()].map((order) => linkAnswerOf(read(...docs), order)?.seq ?? null)

  it('is the highest number’s, for the audience that holds, under the room’s key and by its link', () => {
    const docs = [audience(1, 1, edits(1))]
    const roster = read(...docs)
    expect(answered(docs, live(roster, 2), live(roster, 3))).toEqual([3, 3])
    expect(answered([...docs, makeEpoch(node, { epoch: 1, seq: 4, at: T('12:00') })], live(roster, 2))).toEqual([null, null])
    expect(answered([...docs, audience(2, 4, edits(1))], live(roster, 5))).toEqual([null, null])
    expect(answered(docs, live(roster, 2, 0, 2))).toEqual([null, null])
    // A link that only views opens no live node, whatever the answer says.
    const viewed = [audience(1, 1, views(1))]
    expect(answered(viewed, live(read(...viewed), 2))).toEqual([null, null])
  })

  it('is no answer that the link’s own key signed, and lets nobody in', () => {
    const roster = read(audience(1, 1, edits(1)))
    const forged = { ...live(roster, 2), sig: 'f'.repeat(128) }
    expect(linkAnswerOf(roster, [forged])).toBeNull()
    expect(read(live(roster, 2)).audience).toBeUndefined()
    // An answer names an epoch, and starts none.
    expect(read(live(roster, 2, 7)).epoch).toBe(0)
  })
})
