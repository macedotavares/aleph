import { INVITATION_BOX_BYTES, type InboxInvitation, type InboxInvitationBody, type InvitationContent, type SignedProfile } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { INBOX_INFO, openWrap, wrapFor } from './box.js'
import { canonicalJson } from './canonical-json.js'
import { checkInboxInvitation, makeInboxInvitation, openInboxInvitation, type InvitationInput } from './inbox.js'
import { makeProfile, signProfile } from './profile.js'
import { signAs } from './statements.js'
import { at, desktop, keys, laptop, proofOf, removalOf, seeds } from './vector-parties.js'

// Ana names Bea in her list of bookshops, and her Aleph leaves an invitation in Bea's inbox.
const SENT = at('2026-12-23T10:15:00Z')
const NONE = { removals: [] }
const bea = { seed: seeds['bea-laptop'], proof: proofOf('bea', 'bea-laptop') }
const cardOf = (person: 'ana' | 'bea', name: string, by = desktop): SignedProfile =>
  signProfile(makeProfile({ author: keys[person], name, issuedAt: SENT }), by.seed, by.proof)
const ANA_CARD = cardOf('ana', 'Ana Lima')

const INPUT: InvitationInput = {
  to: keys.bea,
  handle: 'ana',
  domain: 'aleph.example',
  room: keys.bookshops,
  relay: 'wss://relay.example/v1/relay',
  node: '019b4f2a-7c00-7000-8000-000000000005',
  role: 'edit',
  title: 'Bookshops to visit',
  card: ANA_CARD,
  at: SENT,
}
const made = (over: Partial<InvitationInput> = {}): InboxInvitation => makeInboxInvitation({ ...INPUT, ...over }, desktop.seed, desktop.proof)

/** An invitation signed as it stands by Ana's desktop, with `body` over a made one's and, given `content`, a box of its own for Bea. */
function signed(body: Partial<InboxInvitationBody>, content?: unknown, by = desktop): InboxInvitation {
  const sealed =
    content === undefined ? {} : { sealed: Buffer.from(wrapFor(keys.bea, Buffer.from(canonicalJson(content), 'utf8'), INBOX_INFO)).toString('base64') }
  const invitation = { ...made().invitation, ...sealed, ...body }
  return { invitation, sig: signAs('inbox-invitation', invitation, by.seed), signer: by.proof }
}
const contentOf = (doc: InboxInvitation): InvitationContent => {
  const opened = openWrap(seeds.bea, new Uint8Array(Buffer.from(doc.invitation.sealed, 'base64')), INBOX_INFO)
  return JSON.parse(Buffer.from(opened ?? []).toString('utf8')) as InvitationContent
}
const CONTENT = contentOf(made())
/** The content with one member taken out. */
const without = (member: keyof InvitationContent): object => Object.fromEntries(Object.entries(CONTENT).filter(([name]) => name !== member))

describe('an invitation for an inbox', () => {
  it('passes its check with no secret, which answers who sent it, under which handle, for which room', () => {
    const doc = made()
    expect(checkInboxInvitation(doc, keys.bea, NONE)).toEqual({
      ok: true,
      from: keys.ana,
      device: keys['ana-desktop'],
      handle: 'ana',
      domain: 'aleph.example',
      room: keys.bookshops,
    })
    expect(doc.invitation.sent_at).toBe('2026-12-23T10:15:00Z')
  })

  it('shows the instance who it is from and for, and nothing of the node: no title, no name, no relay, no block', () => {
    const text = JSON.stringify(made())
    for (const hidden of ['Bookshops', 'Ana Lima', 'relay.example', INPUT.node, 'edit']) expect(text).not.toContain(hidden)
    expect(Object.keys(made().invitation).sort()).toEqual(['domain', 'from', 'handle', 'room', 'sealed', 'sent_at', 'to', 'v'])
  })

  it('opens for the person it is for, with the title, the role, where the room is and the sender’s card', () => {
    expect(openInboxInvitation(made(), seeds.bea, NONE)).toEqual({
      ok: true,
      relay: 'wss://relay.example/v1/relay',
      node: INPUT.node,
      role: 'edit',
      title: 'Bookshops to visit',
      cut: false,
      card: ANA_CARD,
    })
  })

  it('holds nothing that opens the node: its box has six members and none is a key or a secret', () => {
    expect(Object.keys(CONTENT).sort()).toEqual(['card', 'node', 'relay', 'role', 'title', 'v'])
  })

  it('seals a new box each time, and every one opens the same', () => {
    const [one, two] = [made(), made()]
    expect(one.invitation.sealed).not.toBe(two.invitation.sealed)
    expect(openInboxInvitation(one, seeds.bea, NONE)).toEqual(openInboxInvitation(two, seeds.bea, NONE))
  })
})

describe('the caps of an invitation', () => {
  it('seals a long title cut to 200 characters and cleaned to one line', () => {
    const doc = made({ title: `  Bookshops\nto \u202Evisit ${'x'.repeat(300)}` })
    expect(contentOf(doc).title).toBe(`Bookshops to visit ${'x'.repeat(181)}`)
    expect(openInboxInvitation(doc, seeds.bea, NONE)).toMatchObject({ ok: true, title: `Bookshops to visit ${'x'.repeat(181)}`, cut: false })
  })

  it('cuts and cleans what another program sealed, and says that it cut', () => {
    const doc = signed({}, { ...CONTENT, title: `Bookshops\u2028to visit\u202E ${'y'.repeat(300)}` })
    expect(checkInboxInvitation(doc, keys.bea, NONE).ok).toBe(true)
    expect(openInboxInvitation(doc, seeds.bea, NONE)).toMatchObject({ ok: true, title: `Bookshops to visit ${'y'.repeat(181)}`, cut: true })
  })

  it('refuses to make one whose card a reader would refuse, and answers bad-card for a name past 64 characters', () => {
    const long = { ...ANA_CARD, profile: { ...ANA_CARD.profile, name: 'n'.repeat(65) } }
    expect(() => made({ card: long })).toThrow('the card is not a card of the sender')
    expect(() => made({ card: cardOf('bea', 'Bea Sousa', bea) })).toThrow('the card is not a card of the sender')
    expect(openInboxInvitation(signed({}, { ...CONTENT, card: long }), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-card' })
  })

  it('answers too-large for a box past 4,096 bytes, before any signature is read', () => {
    const sealed = Buffer.alloc(INVITATION_BOX_BYTES + 1, 7).toString('base64')
    expect(checkInboxInvitation(signed({ sealed }), keys.bea, NONE)).toEqual({ ok: false, reason: 'too-large' })
    expect(checkInboxInvitation(signed({ sealed: Buffer.alloc(INVITATION_BOX_BYTES, 7).toString('base64') }), keys.bea, NONE).ok).toBe(true)
  })

  it('fits the longest title and the longest name in a box under the size an inbox takes', () => {
    // 200 characters of four bytes each, a name of 64 such, and a relay's address of 255.
    const card = cardOf('ana', '\u{1F4DA}'.repeat(64))
    const doc = made({ title: '\u{1F4DA}'.repeat(200), card, relay: `wss://relay.example/${'r'.repeat(235)}` })
    expect(Buffer.from(doc.invitation.sealed, 'base64').length).toBeLessThanOrEqual(INVITATION_BOX_BYTES)
    expect(checkInboxInvitation(doc, keys.bea, NONE).ok).toBe(true)
  })
})

describe('what the check of an invitation refuses', () => {
  it.each<[string, () => unknown, string]>([
    ['what is no invitation', () => ({ invitation: 'bookshops' }), 'malformed'],
    ['a handle that is no handle', () => signed({ handle: '@Ana' }), 'malformed'],
    ['one for another inbox', () => made({ to: keys.cai }), 'wrong-inbox'],
    ['a body changed after it was signed', () => ({ ...made(), invitation: { ...made().invitation, handle: 'bea' } }), 'bad-signature'],
    ['a signature under another purpose', () => ({ ...made(), sig: signAs('member-accept', made().invitation, desktop.seed) }), 'bad-signature'],
    ['a sender the device does not sign for', () => signed({ from: keys.cai }), 'wrong-person'],
    ['a proof for another device', () => ({ ...made(), signer: { ...desktop.proof, device: keys['ana-laptop'] } }), 'wrong-device'],
    ['a proof that is no device statement', () => ({ ...made(), signer: { ...desktop.proof, statement: removalOf('ana', 'ana-desktop') } }), 'bad-statement'],
  ])('refuses %s', (_name, doc, reason) => {
    expect(checkInboxInvitation(doc(), keys.bea, NONE)).toEqual({ ok: false, reason })
  })

  it('refuses one from a device its person removed, and takes one from their other computer', () => {
    const removals = [removalOf('ana', 'ana-desktop')]
    expect(checkInboxInvitation(made(), keys.bea, { removals })).toEqual({ ok: false, reason: 'removed' })
    const fromLaptop = makeInboxInvitation(INPUT, laptop.seed, laptop.proof)
    expect(checkInboxInvitation(fromLaptop, keys.bea, { removals })).toMatchObject({ ok: true, device: keys['ana-laptop'] })
  })

  it('never throws for what arrives from anyone', () => {
    for (const value of [null, undefined, 7, 'invitation', [], {}, { invitation: null, sig: 1, signer: [] }]) {
      expect(checkInboxInvitation(value, keys.bea, NONE)).toEqual({ ok: false, reason: 'malformed' })
    }
  })
})

describe('what opening an invitation refuses', () => {
  it('answers bad-seal to anyone but the person it is for, and for a box with a byte changed', () => {
    const doc = made()
    expect(openInboxInvitation(doc, seeds.cai, NONE)).toEqual({ ok: false, reason: 'bad-seal' })
    // The person's key opens it, and none of their devices' does.
    expect(openInboxInvitation(doc, seeds['bea-laptop'], NONE)).toEqual({ ok: false, reason: 'bad-seal' })
    const bytes = Buffer.from(doc.invitation.sealed, 'base64')
    bytes[40] = (bytes[40] ?? 0) ^ 1
    expect(openInboxInvitation(signed({ sealed: bytes.toString('base64') }), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-seal' })
  })

  it('answers bad-seal for a box sealed as a wrap of a room’s key is, so one never opens as the other', () => {
    const asWrap = Buffer.from(wrapFor(keys.bea, Buffer.from(canonicalJson(CONTENT), 'utf8'))).toString('base64')
    expect(openInboxInvitation(signed({ sealed: asWrap }), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-seal' })
  })

  it.each<[string, unknown]>([
    ['text that is no JSON', 'Bookshops to visit'],
    ['a relay the app would not connect to', { ...CONTENT, relay: 'http://relay.example' }],
    ['a role of its own', { ...CONTENT, role: 'owner' }],
    ['no title', without('title')],
    ['no card', without('card')],
  ])('answers bad-content for %s', (_name, content) => {
    expect(openInboxInvitation(signed({}, content), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-content' })
  })

  it('answers bad-content for bytes that are no text', () => {
    const sealed = Buffer.from(wrapFor(keys.bea, new Uint8Array([0xff, 0xfe, 0x00]), INBOX_INFO)).toString('base64')
    expect(openInboxInvitation(signed({ sealed }), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-content' })
  })

  it('answers bad-card for a card of someone else, one whose signature fails and one from a removed device', () => {
    const beas = signProfile(makeProfile({ author: keys.bea, name: 'Ana Lima', issuedAt: SENT }), bea.seed, bea.proof)
    expect(openInboxInvitation(signed({}, { ...CONTENT, card: beas }), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-card' })
    const renamed = { ...ANA_CARD, profile: { ...ANA_CARD.profile, name: 'Bea Reis' } }
    expect(openInboxInvitation(signed({}, { ...CONTENT, card: renamed }), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-card' })
    // The card was signed by Ana's laptop, which she removed; the invitation came from her desktop.
    const fromLaptop = signed({}, { ...CONTENT, card: cardOf('ana', 'Ana Lima', laptop) })
    expect(openInboxInvitation(fromLaptop, seeds.bea, NONE).ok).toBe(true)
    expect(openInboxInvitation(fromLaptop, seeds.bea, { removals: [removalOf('ana', 'ana-laptop')] })).toEqual({ ok: false, reason: 'bad-card' })
  })
})
