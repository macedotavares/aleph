import { describe, expect, it } from 'vitest'
import { inboxInvitationProblems, invitationContentProblems, invitationFits, invitationTitle } from './inbox-format.js'
import type { DeviceStatement } from './types/identity.js'
import {
  INVITATION_BOX_BYTES,
  INVITATION_TITLE_CHARS,
  INVITATION_WRAPS,
  type InboxInvitation,
  type InvitationContent,
  type InvitationWrap,
} from './types/inbox.js'
import type { SignedProfile } from './types/published.js'

// Ana shares her list of bookshops with Bea. Every key and signature is invented: these are shapes, and nothing here verifies.
const ANA = 'a1'.repeat(32)
const ANA_DESKTOP = 'a2'.repeat(32)
const BEA = 'b1'.repeat(32)
const BEA_LAPTOP = 'b2'.repeat(32)
const ROOM = 'c1'.repeat(32)
const SIG = 'f0'.repeat(64)
const AT = '2026-12-23T10:15:00Z'
const STATEMENT: DeviceStatement = { v: 1, purpose: 'device', issuer: ANA, subject: ANA_DESKTOP, issued_at: AT, sig: SIG }
const SIGNER = { device: ANA_DESKTOP, statement: STATEMENT }
/** A wrap's box is 92 bytes, whatever they are here. */
const BOX = Buffer.alloc(92, 7).toString('base64')
const WRAPS: InvitationWrap[] = [
  { to: BEA, box: BOX },
  { to: BEA_LAPTOP, box: BOX },
]
const INVITATION: InboxInvitation = {
  invitation: { v: 1, to: BEA, from: ANA, handle: 'ana', domain: 'aleph.example', room: ROOM, wraps: WRAPS, sealed: 'AAECAw==', sent_at: AT },
  sig: SIG,
  signer: SIGNER,
}
const CARD: SignedProfile = { profile: { v: 1, author: ANA, name: 'Ana Lima', issued_at: AT }, sig: SIG, signer: SIGNER }
const CONTENT: InvitationContent = {
  v: 1,
  relay: 'wss://relay.example/v1/relay',
  node: '019b4f2a-7c00-7000-8000-000000000005',
  role: 'edit',
  title: 'Bookshops to visit',
  card: CARD,
}

/** `value` with the member at `path` set to `to`, or taken out when `to` is undefined. */
function changed(value: object, path: string, to: unknown): unknown {
  const copy = structuredClone(value) as Record<string, unknown>
  const names = path.split('.')
  let at = copy
  for (const name of names.slice(0, -1)) at = at[name] as Record<string, unknown>
  const last = names.at(-1) ?? ''
  if (to === undefined) Reflect.deleteProperty(at, last)
  else at[last] = to
  return copy
}

describe('the shape of an invitation for an inbox', () => {
  it('passes one as a sender’s Aleph writes it, and lets a field it does not know through', () => {
    expect(inboxInvitationProblems(INVITATION)).toEqual([])
    expect(inboxInvitationProblems({ ...INVITATION, later: 1, invitation: { ...INVITATION.invitation, later: 'x' } })).toEqual([])
  })

  it.each<[string, string, unknown, string]>([
    ['another version', 'invitation.v', 2, 'invitation.v is not 1'],
    ['no recipient', 'invitation.to', undefined, 'invitation.to is not 64 lowercase hex characters'],
    ['a sender that is no key', 'invitation.from', 'ana', 'invitation.from is not 64 lowercase hex characters'],
    ['a room that is no key', 'invitation.room', 'bookshops', 'invitation.room is not 64 lowercase hex characters'],
    ['a handle written with its @', 'invitation.handle', '@ana', 'invitation.handle is not 3 to 32 lowercase letters, digits and single hyphens between them'],
    ['a handle in capitals', 'invitation.handle', 'Ana', 'invitation.handle is not 3 to 32 lowercase letters, digits and single hyphens between them'],
    ['no handle', 'invitation.handle', undefined, 'invitation.handle is not 3 to 32 lowercase letters, digits and single hyphens between them'],
    ['a domain with a path', 'invitation.domain', 'aleph.example/ana', 'invitation.domain is not a domain such as aleph.example'],
    ['a box that is no base64', 'invitation.sealed', 'not base64!', 'invitation.sealed is not base64 with its padding'],
    ['an empty box', 'invitation.sealed', '', 'invitation.sealed is not base64 with its padding'],
    ['a box that is a number', 'invitation.sealed', 7, 'invitation.sealed is not base64 with its padding'],
    ['no wraps', 'invitation.wraps', undefined, 'invitation.wraps is not a list of at least one wrap'],
    ['an empty list of wraps', 'invitation.wraps', [], 'invitation.wraps is not a list of at least one wrap'],
    ['wraps keyed by their key', 'invitation.wraps', { [BEA]: BOX }, 'invitation.wraps is not a list of at least one wrap'],
    ['a wrap that is its box alone', 'invitation.wraps', [WRAPS[0], BOX], 'invitation.wraps[1].to is not 64 lowercase hex characters'],
    ['a wrap for no key', 'invitation.wraps', [WRAPS[0], { to: 'laptop', box: BOX }], 'invitation.wraps[1].to is not 64 lowercase hex characters'],
    ['two wraps for one key', 'invitation.wraps', [...WRAPS, WRAPS[1]], 'invitation.wraps[2].to is the key of an earlier wrap'],
    ['two wraps for the person’s key', 'invitation.wraps', [WRAPS[0], WRAPS[0]], 'invitation.wraps[1].to is the key of an earlier wrap'],
    ['no wrap for the person’s key', 'invitation.wraps', [WRAPS[1]], 'invitation.wraps holds no wrap for invitation.to'],
    ['a wrap with no box', 'invitation.wraps', [WRAPS[0], { to: BEA_LAPTOP }], 'invitation.wraps[1].box is not base64 of 92 bytes'],
    [
      'a wrap whose box is a byte short',
      'invitation.wraps',
      [{ to: BEA, box: Buffer.alloc(91, 7).toString('base64') }],
      'invitation.wraps[0].box is not base64 of 92 bytes',
    ],
    [
      'a wrap whose box is a byte long',
      'invitation.wraps',
      [{ to: BEA, box: Buffer.alloc(93, 7).toString('base64') }],
      'invitation.wraps[0].box is not base64 of 92 bytes',
    ],
    ['no time', 'invitation.sent_at', 'today', 'invitation.sent_at is not a time such as 2026-12-23T10:15:00Z'],
    ['a short signature', 'sig', 'f0', 'sig is not 128 lowercase hex characters'],
    ['no proof', 'signer', undefined, 'signer is not an object'],
    ['no body', 'invitation', undefined, 'invitation is not an object'],
  ])('names %s', (_name, path, to, sentence) => {
    expect(inboxInvitationProblems(changed(INVITATION, path, to))).toContain(sentence)
  })

  it('refuses what is no object, and a title or a name put in clear changes nothing it reads', () => {
    expect(inboxInvitationProblems('invitation')).toEqual(['the invitation is not an object'])
    expect(inboxInvitationProblems(null)).toEqual(['the invitation is not an object'])
  })

  it('passes one wrapped for the person’s key alone, and one with a wrap it holds a field of that it does not know', () => {
    expect(inboxInvitationProblems(changed(INVITATION, 'invitation.wraps', [WRAPS[0]]))).toEqual([])
    expect(inboxInvitationProblems(changed(INVITATION, 'invitation.wraps', [{ ...WRAPS[0], later: 1 }]))).toEqual([])
  })

  it('takes a box of 4,096 bytes and no larger, whatever its padding', () => {
    const fits = (bytes: number): boolean => invitationFits({ sealed: Buffer.alloc(bytes, 7).toString('base64'), wraps: WRAPS })
    expect([INVITATION_BOX_BYTES - 2, INVITATION_BOX_BYTES - 1, INVITATION_BOX_BYTES].map(fits)).toEqual([true, true, true])
    expect([INVITATION_BOX_BYTES + 1, INVITATION_BOX_BYTES + 2, INVITATION_BOX_BYTES + 3].map(fits)).toEqual([false, false, false])
  })

  it('takes 17 wraps and no more: the person’s key and sixteen computers', () => {
    const wraps = (count: number): InvitationWrap[] => Array.from({ length: count }, (_, at) => ({ to: at.toString(16).padStart(64, '0'), box: BOX }))
    expect(INVITATION_WRAPS).toBe(17)
    expect([1, 16, 17, 18, 400].map((count) => invitationFits({ sealed: 'AAECAw==', wraps: wraps(count) }))).toEqual([true, true, true, false, false])
    // The shape holds a list of any length, so that an instance answers a longer one as too large.
    expect(inboxInvitationProblems(changed(INVITATION, 'invitation.wraps', [...WRAPS, ...wraps(40)]))).toEqual([])
  })
})

describe('the shape of what an invitation’s box holds', () => {
  it('passes what a sender’s Aleph seals, with a title of any length', () => {
    expect(invitationContentProblems(CONTENT)).toEqual([])
    expect(invitationContentProblems({ ...CONTENT, title: 'x'.repeat(5000) })).toEqual([])
    expect(invitationContentProblems({ ...CONTENT, role: 'view', later: true })).toEqual([])
  })

  it.each<[string, string, unknown, string]>([
    ['another version', 'v', 2, 'v is not 1'],
    [
      'a relay the app would not connect to',
      'relay',
      'ws://relay.example/v1/relay',
      "relay is not a relay's address the app connects to, of at most 255 characters",
    ],
    [
      'a relay’s address past 255 characters',
      'relay',
      `wss://relay.example/${'r'.repeat(240)}`,
      "relay is not a relay's address the app connects to, of at most 255 characters",
    ],
    ['a node that is no block', 'node', '../home', "node is not a block's id"],
    ['a role of its own', 'role', 'owner', 'role is not one of edit, view'],
    ['a title that is a list', 'title', ['Bookshops'], 'title is not a string'],
    ['no card', 'card', undefined, 'card is not an object'],
    ['a card that is text', 'card', 'Ana Lima', 'card is not an object'],
    ['a title with half a surrogate pair', 'title', 'Book\uD83Dshops', 'title is not well-formed text'],
  ])('names %s', (_name, path, to, sentence) => {
    expect(invitationContentProblems(changed(CONTENT, path, to))).toContain(sentence)
  })

  it('refuses what is no object', () => {
    expect(invitationContentProblems([CONTENT])).toEqual(['the invitation’s content is not an object'])
  })
})

describe('a title as an invitation shows it', () => {
  it('leaves a plain title of one line as it is', () => {
    expect(invitationTitle('Bookshops to visit')).toEqual({ title: 'Bookshops to visit', cut: false })
    expect(invitationTitle('')).toEqual({ title: '', cut: false })
  })

  it('makes one space of each run of white space, line breaks and separators among them, and drops it at the ends', () => {
    expect(invitationTitle('  Bookshops\n\nto \t visit\r\n')).toEqual({ title: 'Bookshops to visit', cut: false })
    expect(invitationTitle('Bookshops\u2028to\u2029visit\u00A0soon')).toEqual({ title: 'Bookshops to visit soon', cut: false })
  })

  it('takes out the marks that reverse the reading direction, and every other control and format character', () => {
    // A title that would read "Bookshops gpj.exe" backwards, a zero-width space, a byte-order mark and a bell.
    expect(invitationTitle('Bookshops \u202Eexe.jpg\u202C')).toEqual({ title: 'Bookshops exe.jpg', cut: false })
    expect(invitationTitle('Book\u200Bshops\uFEFF\u0007 \u2066to\u2069 visit')).toEqual({ title: 'Bookshops to visit', cut: false })
    // What a removed character stood between is one run of white space.
    expect(invitationTitle('Bookshops \u200B to visit')).toEqual({ title: 'Bookshops to visit', cut: false })
  })

  it('keeps the two joiners, which an emoji and some scripts need', () => {
    const family = '\u{1F469}\u200D\u{1F469}\u200D\u{1F467}'
    expect(invitationTitle(`Trip ${family}`)).toEqual({ title: `Trip ${family}`, cut: false })
    expect(invitationTitle('\u0646\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645')).toEqual({
      title: '\u0646\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645',
      cut: false,
    })
  })

  it('keeps the first 200 characters of a longer one, counted in code points, and says that it cut', () => {
    expect(invitationTitle('b'.repeat(INVITATION_TITLE_CHARS))).toEqual({ title: 'b'.repeat(200), cut: false })
    expect(invitationTitle('b'.repeat(INVITATION_TITLE_CHARS + 1))).toEqual({ title: 'b'.repeat(200), cut: true })
    // A book counts once, though it is two UTF-16 units.
    const books = '\u{1F4DA}'.repeat(201)
    expect(invitationTitle(books)).toEqual({ title: '\u{1F4DA}'.repeat(200), cut: true })
    expect(invitationTitle(`${'b'.repeat(199)} and more`)).toEqual({ title: 'b'.repeat(199), cut: true })
  })

  it('counts what is left after the cleaning, and answers the same for a title cleaned already', () => {
    const padded = `${'\n'.repeat(300)}${'b'.repeat(200)}\u202E`
    expect(invitationTitle(padded)).toEqual({ title: 'b'.repeat(200), cut: false })
    const once = invitationTitle(`  A \u202Elong\n title ${'x'.repeat(300)}`)
    expect(invitationTitle(once.title)).toEqual({ title: once.title, cut: false })
  })
})
