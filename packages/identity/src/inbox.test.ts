import { randomBytes } from 'node:crypto'
import {
  INVITATION_BOX_BYTES,
  INVITATION_DEVICES,
  INVITATION_WRAPS,
  MAX_INVITATION_BYTES,
  type InboxInvitation,
  type InboxInvitationBody,
  type InvitationContent,
  type InvitationWrap,
  type PublicKeyHex,
  type SignedProfile,
} from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { INBOX_INFO, openWith, openWrap, sealWith, wrapFor } from './box.js'
import { canonicalJson } from './canonical-json.js'
import {
  checkInboxInvitation,
  invitationDevices,
  makeInboxInvitation,
  openInboxInvitation,
  openPassedInvitation,
  passInvitationKey,
  type InvitationInput,
} from './inbox.js'
import { newSeed, publicKeyOf } from './keys.js'
import { makeProfile, signProfile } from './profile.js'
import { makeDeviceStatement, makeRemoval, signAs } from './statements.js'
import { at, broken, desktop, keys, laptop, proofOf, removalOf, seeds } from './vector-parties.js'

// Ana names Bea in her list of bookshops, and her Aleph leaves an invitation in Bea's inbox. Bea's laptop
// was approved with the code words, so it holds its own key and none of Bea's.
const SENT = at('2026-12-23T10:15:00Z')
const NONE = { removals: [] }
const bea = { seed: seeds['bea-laptop'], proof: proofOf('bea', 'bea-laptop') }
const cardOf = (person: 'ana' | 'bea', name: string, by = desktop): SignedProfile =>
  signProfile(makeProfile({ author: keys[person], name, issuedAt: SENT }), by.seed, by.proof)
const ANA_CARD = cardOf('ana', 'Ana Lima')

const BEA_LAPTOP = keys['bea-laptop']
/** The keys of `count` computers nobody here opens with. */
const computers = (count: number): PublicKeyHex[] => Array.from({ length: count }, () => publicKeyOf(newSeed()))

const INPUT: InvitationInput = {
  to: keys.bea,
  devices: [BEA_LAPTOP],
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

const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64')
const bytesIn = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'base64'))
/** `key` wrapped for Bea's own key and for her laptop, for `info`. */
const wrapsOf = (key: Uint8Array, info: Uint8Array = INBOX_INFO): InvitationWrap[] =>
  [keys.bea, BEA_LAPTOP].map((to) => ({ to, box: base64(wrapFor(to, key, info)) }))
/** The wraps and the box of `bytes`, sealed under a key of its own that is wrapped for Bea's key and for her laptop. */
function boxed(bytes: Uint8Array): Pick<InboxInvitationBody, 'wraps' | 'sealed'> {
  const key = new Uint8Array(randomBytes(32))
  return { wraps: wrapsOf(key), sealed: base64(sealWith(key, new Uint8Array(randomBytes(12)), bytes)) }
}
/** An invitation signed as it stands by Ana's desktop, with `body` over a made one's and, given `content`, a box of its own for Bea. */
function signed(body: Partial<InboxInvitationBody>, content?: unknown, by = desktop): InboxInvitation {
  const sealed = content === undefined ? {} : boxed(Buffer.from(canonicalJson(content), 'utf8'))
  const invitation = { ...made().invitation, ...sealed, ...body }
  return { invitation, sig: signAs('inbox-invitation', invitation, by.seed), signer: by.proof }
}
/** The key an invitation's box is sealed under, as Bea's own seed opens it. */
const keyOf = (doc: InboxInvitation): Uint8Array => openWrap(seeds.bea, bytesIn(doc.invitation.wraps[0]?.box ?? ''), INBOX_INFO) ?? new Uint8Array()
const contentOf = (doc: InboxInvitation): InvitationContent => {
  const opened = openWith(keyOf(doc), bytesIn(doc.invitation.sealed))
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
    expect(Object.keys(made().invitation).sort()).toEqual(['domain', 'from', 'handle', 'room', 'sealed', 'sent_at', 'to', 'v', 'wraps'])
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

  it('opens the same on a computer that holds its own key and none of the person’s', () => {
    const doc = made()
    expect(openInboxInvitation(doc, seeds['bea-laptop'], NONE)).toEqual(openInboxInvitation(doc, seeds.bea, NONE))
    expect(openInboxInvitation(doc, seeds['bea-laptop'], NONE)).toMatchObject({ ok: true, title: 'Bookshops to visit' })
  })

  it('wraps one key for the person’s key, then for each computer in the order given, in boxes of 92 bytes', () => {
    const others = computers(3)
    const { wraps, sealed } = made({ devices: [...others, BEA_LAPTOP] }).invitation
    expect(wraps.map((wrap) => wrap.to)).toEqual([keys.bea, ...others, BEA_LAPTOP])
    expect(wraps.map((wrap) => bytesIn(wrap.box).length)).toEqual([92, 92, 92, 92, 92])
    const own = openWrap(seeds.bea, bytesIn(wraps[0]?.box ?? ''), INBOX_INFO)
    const laptops = openWrap(seeds['bea-laptop'], bytesIn(wraps[4]?.box ?? ''), INBOX_INFO)
    expect(own).toHaveLength(32)
    expect(laptops).toEqual(own)
    // The box is the seal alone: a nonce, the content and a tag, under that key.
    expect(openWith(own ?? new Uint8Array(), bytesIn(sealed))).not.toBeNull()
  })

  it('takes a person with no computer but the one that holds their key', () => {
    const doc = made({ devices: [] })
    expect(doc.invitation.wraps.map((wrap) => wrap.to)).toEqual([keys.bea])
    expect(openInboxInvitation(doc, seeds.bea, NONE).ok).toBe(true)
  })

  it('holds nothing that opens the node: its box has six members and none is a key or a secret', () => {
    expect(Object.keys(CONTENT).sort()).toEqual(['card', 'node', 'relay', 'role', 'title', 'v'])
  })

  it('draws a new key and seals a new box each time, and every one opens the same', () => {
    const [one, two] = [made(), made()]
    expect(one.invitation.sealed).not.toBe(two.invitation.sealed)
    expect(keyOf(one)).not.toEqual(keyOf(two))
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
    expect(checkInboxInvitation({ ...signed({ sealed }), sig: broken(made().sig) }, keys.bea, NONE)).toEqual({ ok: false, reason: 'too-large' })
    expect(checkInboxInvitation(signed({ sealed: Buffer.alloc(INVITATION_BOX_BYTES, 7).toString('base64') }), keys.bea, NONE).ok).toBe(true)
  })

  it('takes 17 wraps and answers too-large for 18, before any signature is read', () => {
    const most = made({ devices: [BEA_LAPTOP, ...computers(INVITATION_DEVICES - 1)] })
    expect(most.invitation.wraps).toHaveLength(INVITATION_WRAPS)
    expect(checkInboxInvitation(most, keys.bea, NONE).ok).toBe(true)
    expect(openInboxInvitation(most, seeds['bea-laptop'], NONE).ok).toBe(true)
    const wraps = [...most.invitation.wraps, { to: publicKeyOf(newSeed()), box: most.invitation.wraps[1]?.box ?? '' }]
    expect(checkInboxInvitation(signed({ wraps }), keys.bea, NONE)).toEqual({ ok: false, reason: 'too-large' })
    expect(checkInboxInvitation({ ...signed({ wraps }), sig: broken(most.sig) }, keys.bea, NONE)).toEqual({ ok: false, reason: 'too-large' })
  })

  it('refuses to make one with more than 16 computers, with a computer named twice or with the person’s key among them', () => {
    expect(() => made({ devices: computers(INVITATION_DEVICES + 1) })).toThrow('a reader would refuse the invitation (too-large)')
    expect(() => made({ devices: [BEA_LAPTOP, BEA_LAPTOP] })).toThrow('a reader would refuse the invitation (malformed)')
    expect(() => made({ devices: [keys.bea] })).toThrow('a reader would refuse the invitation (malformed)')
  })

  it('fits the longest title and the longest name in a box under the size an inbox takes', () => {
    // 200 characters of four bytes each, a name of 64 such, and a relay's address of 255.
    const card = cardOf('ana', '\u{1F4DA}'.repeat(64))
    const doc = made({ title: '\u{1F4DA}'.repeat(200), card, relay: `wss://relay.example/${'r'.repeat(235)}` })
    expect(Buffer.from(doc.invitation.sealed, 'base64').length).toBeLessThanOrEqual(INVITATION_BOX_BYTES)
    expect(checkInboxInvitation(doc, keys.bea, NONE).ok).toBe(true)
  })

  it('fits the fullest invitation in the bytes an instance takes unless its operator sets another number', () => {
    // 17 wraps, a box of 4,096 bytes, a handle of 32 characters and a domain of 253.
    const domain = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`
    const fullest = signed({
      wraps: made({ devices: computers(INVITATION_DEVICES) }).invitation.wraps,
      sealed: Buffer.alloc(INVITATION_BOX_BYTES, 7).toString('base64'),
      handle: 'a'.repeat(32),
      domain,
    })
    expect(checkInboxInvitation(fullest, keys.bea, NONE).ok).toBe(true)
    expect(Buffer.byteLength(canonicalJson(fullest))).toBe(10_177)
    expect(MAX_INVITATION_BYTES).toBe(12_288)
  })
})

describe('the computers an invitation is wrapped for', () => {
  const VOUCHED = at('2026-12-01T09:00:00Z')
  const vouch = (device: PublicKeyHex, day = 1) => makeDeviceStatement(seeds.bea, device, VOUCHED + day * 86_400_000)

  it('are those the person vouched for, the latest statement first', () => {
    const [first, second, third] = computers(3) as [PublicKeyHex, PublicKeyHex, PublicKeyHex]
    expect(invitationDevices(keys.bea, [vouch(first, 1), vouch(third, 3), vouch(second, 2)], [])).toEqual([third, second, first])
    expect(invitationDevices(keys.bea, [], [])).toEqual([])
  })

  it('leave out a computer the person removed, and keep one whose removal fails or is by someone else', () => {
    const [kept, removed] = computers(2) as [PublicKeyHex, PublicKeyHex]
    const statements = [vouch(kept, 2), vouch(removed, 1)]
    const removal = makeRemoval(seeds.bea, removed, SENT)
    expect(invitationDevices(keys.bea, statements, [removal])).toEqual([kept])
    expect(invitationDevices(keys.bea, statements, [{ ...removal, sig: broken(removal.sig) }, makeRemoval(seeds.cai, removed, SENT)])).toEqual([kept, removed])
  })

  it('count for nothing a key the instance added: a statement by another person, one whose signature fails, and what is no statement', () => {
    const [own, added] = computers(2) as [PublicKeyHex, PublicKeyHex]
    const forged = { ...vouch(added), sig: broken(vouch(added).sig) }
    const byCai = makeDeviceStatement(seeds.cai, added, VOUCHED)
    const renamed = { ...byCai, issuer: keys.bea }
    const removal = makeRemoval(seeds.bea, added, SENT)
    expect(invitationDevices(keys.bea, [vouch(own), forged, byCai, renamed, removal, null, 'laptop', { subject: added }], [])).toEqual([own])
  })

  it('leave out a key the person vouched for that no wrap can be made for, so it stops no invitation', () => {
    const [own] = computers(1) as [PublicKeyHex]
    // 64 characters that are no point of the curve.
    const noKey = 'f'.repeat(64)
    expect(() => made({ devices: [noKey] })).toThrow('This public key is no point of ed25519.')
    expect(invitationDevices(keys.bea, [vouch(noKey, 2), vouch(own, 1)], [])).toEqual([own])
  })

  it('name a computer once, and keep the 16 with the latest statements of more', () => {
    const many = computers(INVITATION_DEVICES + 4)
    const statements = many.map((device, day) => vouch(device, day))
    const listed = invitationDevices(keys.bea, [...statements, ...statements], [])
    expect(listed).toEqual(many.slice(4).reverse())
    expect(() => made({ devices: listed })).not.toThrow()
  })
})

describe('what the check of an invitation refuses', () => {
  it.each<[string, () => unknown, string]>([
    ['what is no invitation', () => ({ invitation: 'bookshops' }), 'malformed'],
    ['a handle that is no handle', () => signed({ handle: '@Ana' }), 'malformed'],
    ['two wraps for one key', () => signed({ wraps: [...made().invitation.wraps, ...made().invitation.wraps.slice(1)] }), 'malformed'],
    ['no wrap for the person’s own key', () => signed({ wraps: made().invitation.wraps.slice(1) }), 'malformed'],
    ['no wrap at all', () => signed({ wraps: [] }), 'malformed'],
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
  it('answers no-wrap to a stranger, and to a computer of the person’s that the invitation holds no wrap for', () => {
    expect(openInboxInvitation(made(), seeds.cai, NONE)).toEqual({ ok: false, reason: 'no-wrap' })
    // Bea approved her laptop after Ana made this one.
    const before = made({ devices: [] })
    expect(openInboxInvitation(before, seeds['bea-laptop'], NONE)).toEqual({ ok: false, reason: 'no-wrap' })
    expect(openInboxInvitation(before, seeds.bea, NONE).ok).toBe(true)
  })

  it('answers bad-seal for a box with a byte changed, and for a wrap with one', () => {
    const doc = made()
    const bytes = Buffer.from(doc.invitation.sealed, 'base64')
    bytes[40] = (bytes[40] ?? 0) ^ 1
    expect(openInboxInvitation(signed({ sealed: bytes.toString('base64') }), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-seal' })
    const [own, laptops] = doc.invitation.wraps as [InvitationWrap, InvitationWrap]
    const box = Buffer.from(own.box, 'base64')
    box[60] = (box[60] ?? 0) ^ 1
    const changed = signed({ wraps: [{ to: own.to, box: box.toString('base64') }, laptops], sealed: doc.invitation.sealed })
    expect(openInboxInvitation(changed, seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-seal' })
    // Each computer opens its own wrap, so the laptop's still opens.
    expect(openInboxInvitation(changed, seeds['bea-laptop'], NONE).ok).toBe(true)
  })

  it('answers bad-seal for a wrap made for another key than the one it names', () => {
    const doc = made()
    const [own, laptops] = doc.invitation.wraps as [InvitationWrap, InvitationWrap]
    const swapped = signed({
      wraps: [
        { to: own.to, box: laptops.box },
        { to: laptops.to, box: own.box },
      ],
      sealed: doc.invitation.sealed,
    })
    expect(checkInboxInvitation(swapped, keys.bea, NONE).ok).toBe(true)
    expect(openInboxInvitation(swapped, seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-seal' })
  })

  it('answers bad-seal for wraps made as a wrap of a room’s key is, so one never opens as the other', () => {
    const key = new Uint8Array(randomBytes(32))
    const sealed = base64(sealWith(key, new Uint8Array(randomBytes(12)), Buffer.from(canonicalJson(CONTENT), 'utf8')))
    expect(openInboxInvitation(signed({ wraps: wrapsOf(key), sealed }), seeds.bea, NONE).ok).toBe(true)
    expect(openInboxInvitation(signed({ wraps: wrapsOf(key, Buffer.from('aleph-wrap-v1', 'utf8')), sealed }), seeds.bea, NONE)).toEqual({
      ok: false,
      reason: 'bad-seal',
    })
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
    expect(openInboxInvitation(signed(boxed(new Uint8Array([0xff, 0xfe, 0x00]))), seeds.bea, NONE)).toEqual({ ok: false, reason: 'bad-content' })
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

describe('an invitation’s key passed between a person’s computers', () => {
  // Bea approved her laptop after Ana made this one, so its key is wrapped for Bea's own key alone.
  const before = made({ devices: [] })
  /** The one box `passInvitationKey` made, or an empty text, which opens nothing. */
  const boxOf = (passed: InvitationWrap[]): string => passed[0]?.box ?? ''
  /** A key that is not the invitation's, wrapped for the laptop as the invitation's would be. */
  const falseBox = (): string => base64(wrapFor(BEA_LAPTOP, new Uint8Array(randomBytes(32)), INBOX_INFO))

  it('opens the invitation on a computer it holds no wrap for, with what every other computer reads', () => {
    const passed = passInvitationKey(before, seeds.bea, [BEA_LAPTOP])
    expect(passed.map((wrap) => wrap.to)).toEqual([BEA_LAPTOP])
    expect(bytesIn(boxOf(passed))).toHaveLength(92)
    expect(openPassedInvitation(before, boxOf(passed), seeds['bea-laptop'], NONE)).toEqual(openInboxInvitation(before, seeds.bea, NONE))
    expect(openPassedInvitation(before, boxOf(passed), seeds['bea-laptop'], NONE)).toMatchObject({ ok: true, title: 'Bookshops to visit' })
  })

  it('is wrapped for each computer named, and a box opens with the seed it was made for alone', () => {
    const other = newSeed()
    const passed = passInvitationKey(before, seeds.bea, [BEA_LAPTOP, publicKeyOf(other)])
    expect(passed.map((wrap) => wrap.to)).toEqual([BEA_LAPTOP, publicKeyOf(other)])
    expect(openPassedInvitation(before, passed[1]?.box ?? '', other, NONE).ok).toBe(true)
    expect(openPassedInvitation(before, boxOf(passed), other, NONE)).toEqual({ ok: false, reason: 'bad-seal' })
    expect(passInvitationKey(before, seeds.bea, [])).toEqual([])
  })

  it('is passed on by a computer that was itself passed it', () => {
    const own = boxOf(passInvitationKey(before, seeds.bea, [BEA_LAPTOP]))
    const third = newSeed()
    const passed = passInvitationKey(before, seeds['bea-laptop'], [publicKeyOf(third)], own)
    expect(openPassedInvitation(before, boxOf(passed), third, NONE).ok).toBe(true)
  })

  it('answers bad-seal when it is false, and a false one is never passed on', () => {
    expect(openPassedInvitation(before, falseBox(), seeds['bea-laptop'], NONE)).toEqual({ ok: false, reason: 'bad-seal' })
    expect(openPassedInvitation(before, 'no box', seeds['bea-laptop'], NONE)).toEqual({ ok: false, reason: 'bad-seal' })
    expect(passInvitationKey(before, seeds['bea-laptop'], [keys.cai], falseBox())).toEqual([])
    // A sender can wrap a false key too: it opens nothing, and goes no further.
    const wraps = wrapsOf(new Uint8Array(randomBytes(32)))
    expect(passInvitationKey(signed({ wraps }), seeds.bea, [BEA_LAPTOP])).toEqual([])
  })

  it('opens no other invitation, a second one to the same node among them', () => {
    const box = boxOf(passInvitationKey(before, seeds.bea, [BEA_LAPTOP]))
    expect(openPassedInvitation(made({ devices: [] }), box, seeds['bea-laptop'], NONE)).toEqual({ ok: false, reason: 'bad-seal' })
  })

  it('is not there to pass on a computer with no wrap and no box', () => {
    expect(passInvitationKey(before, seeds['bea-laptop'], [keys.cai])).toEqual([])
  })

  it('opens what the sender sealed under the same rules: its content and its card are checked', () => {
    const noTitle = signed({}, without('title'))
    const anothersCard = signed({}, { ...CONTENT, card: cardOf('bea', 'Bea Sousa', bea) })
    const opened = (doc: InboxInvitation) => openPassedInvitation(doc, boxOf(passInvitationKey(doc, seeds.bea, [BEA_LAPTOP])), seeds['bea-laptop'], NONE)
    expect(opened(noTitle)).toEqual({ ok: false, reason: 'bad-content' })
    expect(opened(anothersCard)).toEqual({ ok: false, reason: 'bad-card' })
  })

  it('leaves out a computer no wrap can be made for, so it stops no other', () => {
    expect(passInvitationKey(before, seeds.bea, ['f'.repeat(64), BEA_LAPTOP]).map((wrap) => wrap.to)).toEqual([BEA_LAPTOP])
  })
})
