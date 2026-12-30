import {
  INBOX_INVITATION_PURPOSE,
  INVITATION_BOX_BYTES,
  INVITATION_DEVICES,
  type DeviceRemoval,
  type InboxInvitation,
  type InboxInvitationBody,
  type InvitationOpenRefusal,
  type InvitationRefusal,
  type InvitationWrap,
  type MemberRole,
  type PublicKeyHex,
  type SignedProfile,
} from '@aleph/shared'
import { BOX_KEY_BYTES, INBOX_INFO, NONCE_BYTES, sealWith, wrapWith } from './box.js'
import { canonicalJson } from './canonical-json.js'
import { makeInboxInvitationWith, type InvitationInput } from './inbox.js'
import { publicKeyOf } from './keys.js'
import { makeProfile, signProfile } from './profile.js'
import { signAs } from './statements.js'
import { at, broken, bytesOfText, desktop, keys, laptop, proofOf, removalOf, seeds, type PartyName } from './vector-parties.js'

// Makes the vectors of an invitation left in an inbox (docs/formats/shared-node.md, An
// invitation in an inbox), which the builder of shared-node-vectors.json puts in the file's
// `invitations`. It is exported from no index. Ana names Bea in the shared node whose key is
// `bookshops`, and her desktop leaves the invitation in Bea's inbox, for Bea's key and for her
// laptop, which holds no key of Bea's own. Every invitation's key, one-time key and nonce is the
// SHA-256 of a fixed text, so the same bytes come out at every run. Every name and text is
// invented.

const ROOM = keys.bookshops
const NODE = '019b4f2a-7c00-7000-8000-000000000005'
const RELAY = 'wss://relay.example/v1/relay'
const SENT = at('2026-12-23T10:15:00Z')

/** One invitation, the inbox it is checked for, and what its check and its opening answer. */
export interface InvitationVector {
  name: string
  says: string
  invitation: object
  /** The party whose inbox it is checked for. */
  inbox: string
  removals: DeviceRemoval[]
  expect: 'ok' | InvitationRefusal
  from?: PublicKeyHex
  handle?: string
  domain?: string
  room?: PublicKeyHex
  /** For a case that passes: the party whose seed opens it, and what opening answers. */
  opener?: string
  opens?: 'ok' | InvitationOpenRefusal
  relay?: string
  node?: string
  role?: MemberRole
  title?: string
  cut?: boolean
  card_name?: string | null
}

const cardBy = (person: PartyName, name: string, by: { seed: Uint8Array; proof: typeof desktop.proof }): SignedProfile =>
  signProfile(makeProfile({ author: keys[person], name, issuedAt: SENT }), by.seed, by.proof)
const ANA_CARD = cardBy('ana', 'Ana Lima', desktop)

const TITLE = 'Bookshops to visit'

const INPUT: InvitationInput = {
  to: keys.bea,
  devices: [keys['bea-laptop']],
  handle: 'ana',
  domain: 'aleph.example',
  room: ROOM,
  relay: RELAY,
  node: NODE,
  role: 'edit',
  title: TITLE,
  card: ANA_CARD,
  at: SENT,
}
/** The bytes an invitation named `text` draws for `what`: the first `length` of a fixed text's SHA-256. */
const drawn =
  (text: string) =>
  (what: string, length: number): Uint8Array =>
    bytesOfText(`aleph test inbox ${text} ${what}`, length)
const made = (text: string, over: Partial<InvitationInput> = {}, by = desktop): InboxInvitation =>
  makeInboxInvitationWith({ ...INPUT, ...over }, by.seed, by.proof, drawn(text))
/** What Ana's Aleph seals, for the cases whose box another program made. */
const CONTENT = { v: 1, relay: RELAY, node: NODE, role: 'edit', title: TITLE, card: ANA_CARD }
/** A wrap named for `to` that holds the bytes `key`, in a box made for the key `boxFor` and for `info`. */
function wrapOf(text: string, to: PublicKeyHex, key: Uint8Array, info: Uint8Array = INBOX_INFO, boxFor: PublicKeyHex = to): InvitationWrap {
  const draw = drawn(text)
  return { to, box: Buffer.from(wrapWith(boxFor, key, draw(`one-time ${to}`, BOX_KEY_BYTES), draw(`nonce ${to}`, NONCE_BYTES), info)).toString('base64') }
}
/**
 * The wraps and the box of an invitation another program made: `content` as canonical JSON,
 * sealed under a key that is wrapped for Bea's key and for her laptop. `info` is what the wraps
 * are made for, and `boxFor` the key Bea's own wrap is made for.
 */
function boxed(text: string, content: object, info: Uint8Array = INBOX_INFO, boxFor: PublicKeyHex = keys.bea): Pick<InboxInvitationBody, 'wraps' | 'sealed'> {
  const key = drawn(text)('key', BOX_KEY_BYTES)
  return {
    wraps: [wrapOf(text, keys.bea, key, info, boxFor), wrapOf(text, keys['bea-laptop'], key, info)],
    sealed: Buffer.from(sealWith(key, drawn(text)('nonce', NONCE_BYTES), Buffer.from(canonicalJson(content), 'utf8'))).toString('base64'),
  }
}
/** The key of a computer of Bea's that no case opens with, so the file holds nothing its seed is made from. */
const otherDevice = (n: number): PublicKeyHex => publicKeyOf(bytesOfText(`aleph test inbox device ${n}`))
/** Ana's invitation with `body` over it, signed as it stands by her desktop, so that a check refuses it for what it says alone. */
function signedAsItStands(body: Partial<InboxInvitationBody>): InboxInvitation {
  const invitation = { ...made('plain').invitation, ...body }
  return { invitation, sig: signAs(INBOX_INVITATION_PURPOSE, invitation, desktop.seed), signer: desktop.proof }
}
/** Bytes that are no box: a count from 0, so the file holds no run of one character. */
const bytesOf = (length: number): string => Buffer.from(Uint8Array.from({ length }, (_, i) => i % 251)).toString('base64')

/** What a case that passes its check answers, as Ana's invitation for the room states it. */
const FROM_ANA = { from: keys.ana, handle: 'ana', domain: 'aleph.example', room: ROOM }

/** A case whose check passes and which then opens, or doesn't, with the seed of `opener`. */
function passes(
  name: string,
  says: string,
  invitation: object,
  opened: { opener?: PartyName; removals?: DeviceRemoval[] } & (
    | { opens: InvitationOpenRefusal }
    | { opens: 'ok'; role?: MemberRole; title: string; cut: boolean; card_name?: string }
  ),
): InvitationVector {
  const { opener = 'bea', removals = [], ...answer } = opened
  const read = answer.opens === 'ok' ? { relay: RELAY, node: NODE, role: 'edit' as MemberRole, card_name: 'Ana Lima', ...answer } : answer
  return { name, says, invitation, inbox: 'bea', removals, expect: 'ok', ...FROM_ANA, opener, ...read }
}

/** A case the check refuses for `expect`, in Bea's inbox with no removal unless `where` says otherwise. */
function refuses(
  name: string,
  says: string,
  invitation: object,
  expect: InvitationRefusal,
  where: { inbox?: PartyName; removals?: DeviceRemoval[] } = {},
): InvitationVector {
  return { name, says, invitation, inbox: where.inbox ?? 'bea', removals: where.removals ?? [], expect }
}

/**
 * A title over two lines, with a mark that reverses the reading direction between a space and
 * the line break: more than an invitation shows. A reader that made one space of the white
 * space before it took the mark out would leave two spaces there.
 */
const LONG_TITLE = `${TITLE} \u202E\nin the spring ${'and after '.repeat(20)}`

/** What opening answers for an invitation that says what Ana's Aleph sealed. */
const AS_SEALED = { opens: 'ok', title: TITLE, cut: false } as const

/** The invitations Ana's Aleph made, and who opens each: Bea's own key, her laptop's, a computer approved later, and a stranger's. */
function madeByAna(plain: InboxInvitation, most: InboxInvitation): InvitationVector[] {
  const forBeaAlone = made('view', { role: 'view', devices: [] }, laptop)
  return [
    passes(
      'invitation',
      'Ana’s desktop invites Bea to the node, as someone who edits. Its key is wrapped for Bea’s own key and for her laptop, and Bea’s seed opens it.',
      plain,
      AS_SEALED,
    ),
    passes('invitation-device-reader', 'Bea’s laptop holds no key of Bea’s own. Its seed opens the wrap made for it, and so the same invitation.', plain, {
      opener: 'bea-laptop',
      ...AS_SEALED,
    }),
    passes('invitation-view', 'An invitation to read the node, from Ana’s laptop, wrapped for Bea’s own key alone.', forBeaAlone, {
      role: 'view',
      ...AS_SEALED,
    }),
    passes('invitation-later-device', 'The same invitation was made before Bea approved her laptop, so it holds no wrap for the laptop’s key.', forBeaAlone, {
      opener: 'bea-laptop',
      opens: 'no-wrap',
    }),
    passes(
      'invitation-most-wraps',
      'An invitation with 17 wraps, the most one holds: Bea’s own key and sixteen computers, her laptop the last of them. The laptop finds its wrap by its key.',
      most,
      { opener: 'bea-laptop', ...AS_SEALED },
    ),
    passes('invitation-other-reader', 'Cai’s key has no wrap in Bea’s invitation, so Cai’s seed opens nothing.', plain, { opener: 'cai', opens: 'no-wrap' }),
  ]
}

/** The invitations whose wraps or box another program made, which pass the check and open as what they hold, or as nothing. */
function madeByAnother(): InvitationVector[] {
  const beaCard = cardBy('bea', 'Ana Lima', { seed: seeds['bea-laptop'], proof: proofOf('bea', 'bea-laptop') })
  const cleaned = `${TITLE} in the spring and after and after`
  return [
    passes(
      'invitation-long-title',
      'Another program sealed a title of 235 characters over two lines, with a mark that reverses the reading direction between a space and the line break. A reader cleans it to one line of 232, shows its first 200 characters and knows that it cut.',
      signedAsItStands(boxed('long', { ...CONTENT, title: LONG_TITLE })),
      { opens: 'ok', title: `${cleaned}${' and after'.repeat(15)}`.slice(0, 200).trimEnd(), cut: true },
    ),
    passes(
      'invitation-sealed-as-wrap',
      'Wraps made for Bea as a wrap of a room’s key is made (aleph-wrap-v1), which don’t open as an invitation’s.',
      signedAsItStands(boxed('as wrap', CONTENT, Buffer.from('aleph-wrap-v1', 'utf8'))),
      { opens: 'bad-seal' },
    ),
    passes(
      'invitation-wrap-of-another',
      'The wrap that names Bea’s key holds a box made for Cai’s, which Bea’s seed doesn’t open.',
      signedAsItStands(boxed('of another', CONTENT, INBOX_INFO, keys.cai)),
      { opens: 'bad-seal' },
    ),
    passes(
      'invitation-largest',
      'A sealed member of 4,096 bytes, the most an inbox takes. Its bytes are no box, so the check passes, Bea’s wrap opens and the box doesn’t.',
      signedAsItStands({ sealed: bytesOf(INVITATION_BOX_BYTES) }),
      { opens: 'bad-seal' },
    ),
    passes('invitation-bad-content', 'A box that holds a role of its own.', signedAsItStands(boxed('role', { ...CONTENT, role: 'owner' })), {
      opens: 'bad-content',
    }),
    passes(
      'invitation-with-secret',
      'A box whose relay’s address carries a query, where a link’s secret would travel.',
      signedAsItStands(boxed('query', { ...CONTENT, relay: `${RELAY}?s=0f1e2d3c` })),
      { opens: 'bad-content' },
    ),
    passes(
      'invitation-card-of-another',
      'The card in the box is Bea’s own, signed by her laptop and named as Ana.',
      signedAsItStands(boxed('card', { ...CONTENT, card: beaCard })),
      { opens: 'bad-card' },
    ),
    passes(
      'invitation-card-removed-device',
      'The card in the box was signed by Ana’s laptop, which Ana has removed. The invitation is from her desktop.',
      signedAsItStands(boxed('laptop card', { ...CONTENT, card: cardBy('ana', 'Ana Lima', laptop) })),
      { opens: 'bad-card', removals: [removalOf('ana', 'ana-laptop')] },
    ),
  ]
}

/** The invitations the check refuses, one for each of its reasons and for each rule of the wraps. */
function refusedByTheCheck(plain: InboxInvitation, most: InboxInvitation): InvitationVector[] {
  const { wraps } = plain.invitation
  const oneMore = wrapOf('one more', otherDevice(INVITATION_DEVICES), bytesOfText('aleph test inbox one more'))
  return [
    refuses('invitation-malformed', 'A handle written with its @.', signedAsItStands({ handle: '@ana' }), 'malformed'),
    refuses('invitation-wrap-twice', 'Two wraps for the key of Bea’s laptop.', signedAsItStands({ wraps: [...wraps, ...wraps.slice(1)] }), 'malformed'),
    refuses('invitation-no-person-wrap', 'A wrap for Bea’s laptop and none for Bea’s own key.', signedAsItStands({ wraps: wraps.slice(1) }), 'malformed'),
    refuses(
      'invitation-too-large',
      'A sealed member of 4,097 bytes, one more than an inbox takes.',
      signedAsItStands({ sealed: bytesOf(INVITATION_BOX_BYTES + 1) }),
      'too-large',
    ),
    refuses(
      'invitation-too-many-wraps',
      'An invitation with 18 wraps, one more than an inbox takes.',
      signedAsItStands({ wraps: [...most.invitation.wraps, oneMore] }),
      'too-large',
    ),
    refuses('invitation-wrong-inbox', 'Bea’s invitation, left in Cai’s inbox.', plain, 'wrong-inbox', { inbox: 'cai' }),
    refuses(
      'invitation-bad-statement',
      'One character of the statement’s signature changed.',
      { ...plain, signer: { ...desktop.proof, statement: { ...desktop.proof.statement, sig: broken(desktop.proof.statement.sig) } } },
      'bad-statement',
    ),
    refuses(
      'invitation-wrong-device',
      'An invitation whose proof names Ana’s laptop.',
      { ...plain, signer: { ...desktop.proof, device: keys['ana-laptop'] } },
      'wrong-device',
    ),
    refuses(
      'invitation-tampered',
      'The handle changed to another after signing.',
      { ...plain, invitation: { ...plain.invitation, handle: 'cai' } },
      'bad-signature',
    ),
    refuses('invitation-removed', 'An invitation by Ana’s desktop, which Ana has removed.', plain, 'removed', { removals: [removalOf('ana', 'ana-desktop')] }),
    refuses('invitation-for-another', 'Ana’s desktop signs an invitation that says it is from Cai.', signedAsItStands({ from: keys.cai }), 'wrong-person'),
  ]
}

export function invitationVectors(): InvitationVector[] {
  const plain = made('plain')
  // Bea's laptop and fifteen more computers: with her own key, the most wraps an invitation holds.
  const most = made('most', { devices: [...Array.from({ length: INVITATION_DEVICES - 1 }, (_, n) => otherDevice(n + 1)), keys['bea-laptop']] })
  return [...madeByAna(plain, most), ...madeByAnother(), ...refusedByTheCheck(plain, most)]
}
