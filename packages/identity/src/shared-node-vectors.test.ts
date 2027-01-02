import { createHash, createPrivateKey, createPublicKey } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseLinkPart } from '@aleph/shared'
import type {
  ControlRefusal,
  HelloRefusal,
  InboxInvitation,
  InvitationOpenRefusal,
  InvitationRefusal,
  JoinAnswerRefusal,
  JoinRefusal,
  OwnerWrapRefusal,
  RecordRefusal,
} from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { boxKeyOf, boxSeedOf } from './box.js'
import { openLinkRelease } from './link-release.js'
import { checkInboxInvitation, openInboxInvitation } from './inbox.js'
import { openChange } from './sealed-change.js'
import { checkControl, checkJoinAnswer, checkJoinRequest, checkOwnerWrap, checkRelayHello, joinAnswerCard, openKeyWrap, openOwnerWrap } from './shared-node.js'
import { isRoomOf, linkAnswerOf, linkKeysOf, linkPartOf, nodeLinkOf, openLinkBox } from './node-link.js'
import { rosterOf } from './roster.js'
import { buildSharedNodeVectors, type SharedNodeVectors } from './shared-node-vector-build.js'

const FIXTURE = resolve(import.meta.dirname, '../../shared/fixtures/shared-node-vectors.json')

// The one run that writes the file. Every other run holds the committed file to the builder, and each case to the code.
if (process.env['ALEPH_WRITE_FIXTURES'] === '1') writeFileSync(FIXTURE, `${JSON.stringify(buildSharedNodeVectors(), null, 2)}\n`)

const text = existsSync(FIXTURE) ? readFileSync(FIXTURE, 'utf8') : '{}'
const committed = JSON.parse(text) as SharedNodeVectors

/** The 32 bytes a fixed text stands for: its SHA-256, as every seed, content key and secret of the file is. */
const bytesOf = (seedText: string): Uint8Array => new Uint8Array(createHash('sha256').update(seedText, 'utf8').digest())
const hexOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex')
const fromHex = (hex: string): Uint8Array => new Uint8Array(Buffer.from(hex, 'hex'))
const seedOf = (party: string): Uint8Array => bytesOf(committed.parties[party]?.seed_text ?? '')
const verdict = (answer: { ok: boolean; reason?: string }): string => (answer.ok ? 'ok' : String(answer.reason))

/** The X25519 public key of a scalar, worked out by OpenSSL alone, as a check of the conversion that needs no BigInt. */
function x25519PublicOf(scalar: Uint8Array): string {
  const der = Buffer.concat([Buffer.from('302e020100300506032b656e04220420', 'hex'), scalar])
  return createPublicKey(createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }))
    .export({ format: 'der', type: 'spki' })
    .subarray(12)
    .toString('hex')
}

describe('the committed shared-node vectors', () => {
  it('are what the builder makes', () => {
    expect(committed).toEqual(buildSharedNodeVectors())
  })

  it('hold 8 conversion, 40 document, 41 roster, 2 link, 6 link answer, 12 link release, 21 link reading, 5 wrap, 9 join, 6 answer, 12 record, 5 hello, 10 owner wrap and 25 invitation cases, each with a name of its own', () => {
    const groups = [
      committed.documents,
      committed.rosters,
      committed.links,
      committed.link_answers,
      committed.link_releases,
      committed.link_readings,
      committed.wraps,
      committed.joins,
      committed.answers,
      committed.records,
      committed.hellos,
      committed.owner_wraps,
      committed.invitations,
    ]
    expect([committed.conversions.length, ...groups.map((group) => group.length)]).toEqual([8, 40, 41, 2, 6, 12, 21, 5, 9, 6, 12, 5, 10, 25])
    const names = groups.flat().map((vector) => vector.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('refuse a document, a request, a record and a hello for every reason each has', () => {
    // Records, so that a reason added to a type and to no case fails the typecheck or this test.
    const control: Record<ControlRefusal, true> = {
      malformed: true,
      'wrong-room': true,
      'bad-statement': true,
      'wrong-device': true,
      'bad-signature': true,
      removed: true,
      'wrong-person': true,
    }
    const join: Record<JoinRefusal, true> = {
      malformed: true,
      'wrong-room': true,
      'wrong-invite': true,
      'bad-statement': true,
      'wrong-device': true,
      'bad-signature': true,
      removed: true,
      'wrong-person': true,
      'bad-proof': true,
      'bad-card': true,
    }
    // The change check's own reasons are N2's vectors'; a record's adds these and repeats the two a record most often meets.
    const record: Partial<Record<RecordRefusal, true>> = {
      malformed: true,
      removed: true,
      'bad-digest': true,
      'wrong-room': true,
      'not-member': true,
      'not-editor': true,
      'stale-epoch': true,
      'unknown-epoch': true,
      'bad-seal': true,
    }
    const hello: Partial<Record<HelloRefusal, true>> = { malformed: true, 'bad-hello': true, removed: true }
    const answer: Record<JoinAnswerRefusal, true> = { malformed: true, 'wrong-room': true, 'bad-signature': true }
    const ownerWrap: Record<OwnerWrapRefusal, true> = { malformed: true, 'wrong-room': true, 'bad-signature': true }
    const reasons = (group: Array<{ expect: unknown }>): string[] => [...new Set(group.map((vector) => String(vector.expect)))].sort()
    expect(reasons(committed.documents)).toEqual([...Object.keys(control), 'ok'].sort())
    // A join's bad-statement and wrong-device are N1's checks, shared with the documents' cases above.
    expect(reasons(committed.joins)).toEqual([...Object.keys(join).filter((reason) => reason !== 'bad-statement' && reason !== 'wrong-device'), 'ok'].sort())
    expect(reasons(committed.answers)).toEqual([...Object.keys(answer), 'ok'].sort())
    expect(reasons(committed.records)).toEqual([...Object.keys(record), 'ok'].sort())
    expect(reasons(committed.hellos)).toEqual([...Object.keys(hello), 'ok'].sort())
    expect(reasons(committed.owner_wraps)).toEqual([...Object.keys(ownerWrap), 'ok'].sort())
    const invitation: Record<InvitationRefusal, true> = {
      malformed: true,
      'too-large': true,
      'wrong-inbox': true,
      'bad-statement': true,
      'wrong-device': true,
      'bad-signature': true,
      removed: true,
      'wrong-person': true,
    }
    const opening: Record<InvitationOpenRefusal, true> = { 'no-wrap': true, 'bad-seal': true, 'bad-content': true, 'bad-card': true }
    expect(reasons(committed.invitations)).toEqual([...Object.keys(invitation), 'ok'].sort())
    const opened = committed.invitations.flatMap((vector) => (vector.opens === undefined ? [] : [vector.opens]))
    expect([...new Set(opened)].sort()).toEqual([...Object.keys(opening), 'ok'].sort())
  })

  it('name no member a key, a secret or a token, and hold no party’s seed and no secret a text stands for', () => {
    expect(text).not.toMatch(/"[^"]*(key|secret|token)[^"]*"\s*:/i)
    const texts = [...Object.values(committed.parties).map((party) => party.seed_text), ...Object.values(committed.texts)]
    for (const seedText of texts) expect(text).not.toContain(hexOf(bytesOf(seedText)))
  })
})

describe('each case, against this code', () => {
  it.each(committed.conversions.map((vector) => [vector.party, vector] as const))('converts %s’s keys', (party, vector) => {
    expect(hexOf(boxKeyOf(committed.parties[party]?.public ?? ''))).toBe(vector.x25519_public)
    expect(hexOf(boxSeedOf(seedOf(party)))).toBe(vector.x25519_scalar)
    expect(x25519PublicOf(fromHex(vector.x25519_scalar))).toBe(vector.x25519_public)
  })

  it.each(committed.documents.map((vector) => [vector.name, vector] as const))('checks the document %s', (_name, vector) => {
    const answer = checkControl(vector.doc, vector.room, { removals: vector.removals })
    const named = answer.ok ? { purpose: answer.purpose, person: answer.person } : {}
    expect({ verdict: verdict(answer), ...named }).toEqual(
      vector.expect === 'ok' ? { verdict: 'ok', purpose: vector.purpose, person: vector.person } : { verdict: vector.expect },
    )
  })

  it.each(committed.rosters.map((vector) => [vector.name, vector] as const))('reads the roster %s', (_name, vector) => {
    expect(rosterOf(vector.room, vector.controls, { removals: vector.removals })).toEqual(vector.expect)
  })

  it.each(committed.links.map((vector) => [vector.name, vector] as const))('works out and reads %s', (_name, { number, part, public: key }) => {
    const room = committed.parties['bookshops']?.public ?? ''
    expect([linkPartOf(seedOf('bookshops'), number), nodeLinkOf(seedOf('bookshops'), number)]).toEqual([part, { number, public: key }])
    const read = parseLinkPart(part)
    expect(read !== null && isRoomOf(read, room) && !isRoomOf(read, committed.parties['ana']?.public ?? '')).toBe(true)
  })

  it.each(committed.link_answers.map((vector) => [vector.name, vector] as const))('reads what a link opens, %s', (_name, vector) => {
    const roster = rosterOf(committed.parties['bookshops']?.public ?? '', vector.controls, { removals: [] })
    const answer = roster === null ? null : linkAnswerOf(roster, vector.controls)
    expect(answer?.seq ?? null).toBe(vector.expect)
    if (vector.box_text === undefined || answer === null || answer.opens === 'nothing') return
    const part = parseLinkPart(committed.links[0]?.part ?? '')
    const keys = part === null ? null : linkKeysOf(part.secret, answer.issuer)
    expect(hexOf(openLinkBox((keys ?? { live: bytesOf(''), release: bytesOf('') })[answer.opens], answer.box) ?? new Uint8Array())).toBe(
      hexOf(bytesOf(vector.box_text)),
    )
    // A box of one kind opens under no other key of the link's.
    expect(openLinkBox((keys ?? { live: bytesOf(''), release: bytesOf('') })[answer.opens === 'live' ? 'release' : 'live'], answer.box)).toBeNull()
  })

  it.each(committed.link_releases.map((vector) => [vector.name, vector] as const))('opens the release of a link, %s', async (_name, vector) => {
    const { open, answer, sealed } = vector
    const part = parseLinkPart(committed.links[0]?.part ?? '')
    const under = part === null ? bytesOf('') : linkKeysOf(part.secret, open.issuer).release
    const check = await openLinkRelease({ open, answer, sealed: new Uint8Array(Buffer.from(sealed, 'base64')), under })
    expect(verdict(check)).toBe(vector.expect)
    expect(check.ok ? check.release.blocks.map(({ content }) => content) : undefined).toEqual(vector.blocks)
  })

  it.each(committed.wraps.map((vector) => [vector.name, vector] as const))('opens the wrap %s', (_name, vector) => {
    const opened = openKeyWrap(vector.wrap, seedOf(vector.opener))
    expect(opened === null ? null : hexOf(opened)).toBe(vector.expect_text === null ? null : hexOf(bytesOf(vector.expect_text)))
  })

  it.each(committed.joins.map((vector) => [vector.name, vector] as const))('checks the request %s', (_name, vector) => {
    const { node, invite, invitation_text: invitationText } = vector.invitation
    const answer = checkJoinRequest(vector.request, { node, invite, secret: hexOf(bytesOf(invitationText)) }, { removals: vector.removals })
    const named = answer.ok ? { person: answer.person, name: answer.card.profile.name } : {}
    expect({ verdict: verdict(answer), ...named }).toEqual(
      vector.expect === 'ok' ? { verdict: 'ok', person: vector.person, name: vector.card_name } : { verdict: vector.expect },
    )
  })

  it.each(committed.answers.map((vector) => [vector.name, vector] as const))('checks the answer %s', (_name, vector) => {
    const answer = checkJoinAnswer(vector.answer, vector.room)
    const named = answer.ok
      ? { person: answer.person, reason: answer.answer, card_name: joinAnswerCard(vector.answer, seedOf(vector.opener))?.profile.name ?? null }
      : {}
    expect({ verdict: verdict(answer), ...named }).toEqual(
      vector.expect === 'ok' ? { verdict: 'ok', person: vector.person, reason: vector.reason, card_name: vector.card_name } : { verdict: vector.expect },
    )
  })

  it.each(committed.records.map((vector) => [vector.name, vector] as const))('opens the record %s', (_name, vector) => {
    const answer = openChange(vector.signed, fromHex(vector.sealed_hex), bytesOf(vector.content_text), { removals: vector.removals, roster: vector.roster })
    const opened = answer.ok ? { bytes: hexOf(answer.bytes) } : {}
    expect({ verdict: verdict(answer), ...opened }).toEqual(vector.expect === 'ok' ? { verdict: 'ok', bytes: vector.bytes_hex } : { verdict: vector.expect })
  })

  it.each(committed.hellos.map((vector) => [vector.name, vector] as const))('checks the hello %s', (_name, vector) => {
    const answer = checkRelayHello(vector.hello, { challenge: vector.challenge, relay: vector.relay }, { removals: vector.removals })
    const named = answer.ok ? { person: answer.person } : {}
    expect({ verdict: verdict(answer), ...named }).toEqual(vector.expect === 'ok' ? { verdict: 'ok', person: vector.person } : { verdict: vector.expect })
  })

  it.each(committed.owner_wraps.map((vector) => [vector.name, vector] as const))('checks and opens the owner wrap %s', (_name, vector) => {
    const answer = checkOwnerWrap(vector.wrap, vector.room)
    const named = answer.ok ? { to: answer.to } : {}
    expect({ verdict: verdict(answer), ...named }).toEqual(vector.expect === 'ok' ? { verdict: 'ok', to: vector.to } : { verdict: vector.expect })
    // What opens is the seed of the room's own key, which is the party `bookshops`'s, and nothing else ever is.
    const opened = openOwnerWrap(vector.wrap, seedOf(vector.opener), committed.parties['bookshops']?.public ?? '')
    expect(opened === null ? null : hexOf(opened)).toBe(vector.opens ? hexOf(seedOf('bookshops')) : null)
  })

  it.each(committed.invitations.map((vector) => [vector.name, vector] as const))('checks and opens the invitation %s', (_name, vector) => {
    const known = { removals: vector.removals }
    const answer = checkInboxInvitation(vector.invitation, committed.parties[vector.inbox]?.public ?? '', known)
    const { from, handle, domain, room } = vector
    const named = answer.ok ? { from: answer.from, handle: answer.handle, domain: answer.domain, room: answer.room } : {}
    expect({ verdict: verdict(answer), ...named }).toEqual(vector.expect === 'ok' ? { verdict: 'ok', from, handle, domain, room } : { verdict: vector.expect })
    // Only an invitation that passed its check is opened, so a case the check refuses names no opener and no answer.
    const opened = answer.ok ? openInboxInvitation(vector.invitation as InboxInvitation, seedOf(vector.opener ?? ''), known) : null
    const { relay, node, role, title, cut } = vector
    const read = opened?.ok
      ? { relay: opened.relay, node: opened.node, role: opened.role, title: opened.title, cut: opened.cut, card_name: opened.card.profile.name ?? null }
      : {}
    expect({ verdict: opened === null ? undefined : verdict(opened), ...read }).toEqual(
      vector.opens === 'ok' ? { verdict: 'ok', relay, node, role, title, cut, card_name: vector.card_name } : { verdict: vector.opens },
    )
  })
})
