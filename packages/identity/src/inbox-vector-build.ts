import {
  INBOX_INVITATION_PURPOSE,
  INVITATION_BOX_BYTES,
  type DeviceRemoval,
  type InboxInvitation,
  type InboxInvitationBody,
  type InvitationOpenRefusal,
  type InvitationRefusal,
  type MemberRole,
  type PublicKeyHex,
  type SignedProfile,
} from '@aleph/shared'
import { INBOX_INFO, wrapWith } from './box.js'
import { canonicalJson } from './canonical-json.js'
import { makeInboxInvitationWith, type InvitationInput } from './inbox.js'
import { makeProfile, signProfile } from './profile.js'
import { signAs } from './statements.js'
import { at, broken, desktop, keys, laptop, nonceOf, oneTimeOf, proofOf, removalOf, seeds, type PartyName } from './vector-parties.js'

// Makes the vectors of an invitation left in an inbox (docs/formats/shared-node.md, An
// invitation in an inbox), which the builder of shared-node-vectors.json puts in the file's
// `invitations`. It is exported from no index. Ana names Bea in the shared node whose key is
// `bookshops`, and her desktop leaves the invitation in Bea's inbox. Every box is made with a
// one-time key and a nonce that are the SHA-256 of a fixed text, so the same bytes come out at
// every run. Every name and text is invented.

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

const INPUT: InvitationInput = {
  to: keys.bea,
  handle: 'ana',
  domain: 'aleph.example',
  room: ROOM,
  relay: RELAY,
  node: NODE,
  role: 'edit',
  title: 'Bookshops to visit',
  card: ANA_CARD,
  at: SENT,
}
const fixed = (text: string) => ({ oneTime: oneTimeOf(`inbox ${text}`), nonce: nonceOf(`inbox ${text}`) })
const made = (text: string, over: Partial<InvitationInput> = {}, by = desktop): InboxInvitation =>
  makeInboxInvitationWith({ ...INPUT, ...over }, by.seed, by.proof, fixed(text))
/** What Ana's Aleph seals, for the cases whose box another program made. */
const CONTENT = { v: 1, relay: RELAY, node: NODE, role: 'edit', title: 'Bookshops to visit', card: ANA_CARD }
/** A box for Bea that holds `content` as canonical JSON, made for `info`. */
const boxOf = (text: string, content: object, info: Uint8Array = INBOX_INFO): string =>
  Buffer.from(wrapWith(keys.bea, Buffer.from(canonicalJson(content), 'utf8'), oneTimeOf(`inbox ${text}`), nonceOf(`inbox ${text}`), info)).toString('base64')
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
const LONG_TITLE = `Bookshops to visit \u202E\nin the spring ${'and after '.repeat(20)}`

export function invitationVectors(): InvitationVector[] {
  const plain = made('plain')
  const beaCard = cardBy('bea', 'Ana Lima', { seed: seeds['bea-laptop'], proof: proofOf('bea', 'bea-laptop') })
  const cleaned = 'Bookshops to visit in the spring and after and after'
  return [
    passes('invitation', 'Ana’s desktop invites Bea to the node, as someone who edits.', plain, { opens: 'ok', title: 'Bookshops to visit', cut: false }),
    passes('invitation-view', 'An invitation to read the node, from Ana’s laptop.', made('view', { role: 'view' }, laptop), {
      opens: 'ok',
      role: 'view',
      title: 'Bookshops to visit',
      cut: false,
    }),
    passes(
      'invitation-long-title',
      'Another program sealed a title of 235 characters over two lines, with a mark that reverses the reading direction between a space and the line break. A reader cleans it to one line of 232, shows its first 200 characters and knows that it cut.',
      signedAsItStands({ sealed: boxOf('long', { ...CONTENT, title: LONG_TITLE }) }),
      { opens: 'ok', title: `${cleaned}${' and after'.repeat(15)}`.slice(0, 200).trimEnd(), cut: true },
    ),
    passes('invitation-other-reader', 'Cai’s seed opens nothing of Bea’s invitation.', plain, { opener: 'cai', opens: 'bad-seal' }),
    passes('invitation-device-reader', 'The box is for Bea’s own key, so the seed of her laptop opens nothing.', plain, {
      opener: 'bea-laptop',
      opens: 'bad-seal',
    }),
    passes(
      'invitation-sealed-as-wrap',
      'A box made for Bea as a wrap of a room’s key is made (aleph-wrap-v1), which doesn’t open as an invitation’s.',
      signedAsItStands({ sealed: boxOf('as wrap', CONTENT, Buffer.from('aleph-wrap-v1', 'utf8')) }),
      { opens: 'bad-seal' },
    ),
    passes(
      'invitation-largest',
      'A sealed member of 4,096 bytes, the most an inbox takes. Its bytes are no box, so the check passes and nothing opens.',
      signedAsItStands({ sealed: bytesOf(INVITATION_BOX_BYTES) }),
      { opens: 'bad-seal' },
    ),
    passes('invitation-bad-content', 'A box that holds a role of its own.', signedAsItStands({ sealed: boxOf('role', { ...CONTENT, role: 'owner' }) }), {
      opens: 'bad-content',
    }),
    passes(
      'invitation-with-secret',
      'A box whose relay’s address carries a query, where a link’s secret would travel.',
      signedAsItStands({ sealed: boxOf('query', { ...CONTENT, relay: `${RELAY}?s=0f1e2d3c` }) }),
      { opens: 'bad-content' },
    ),
    passes(
      'invitation-card-of-another',
      'The card in the box is Bea’s own, signed by her laptop and named as Ana.',
      signedAsItStands({ sealed: boxOf('card', { ...CONTENT, card: beaCard }) }),
      { opens: 'bad-card' },
    ),
    passes(
      'invitation-card-removed-device',
      'The card in the box was signed by Ana’s laptop, which Ana has removed. The invitation is from her desktop.',
      signedAsItStands({ sealed: boxOf('laptop card', { ...CONTENT, card: cardBy('ana', 'Ana Lima', laptop) }) }),
      { opens: 'bad-card', removals: [removalOf('ana', 'ana-laptop')] },
    ),
    refuses('invitation-malformed', 'A handle written with its @.', signedAsItStands({ handle: '@ana' }), 'malformed'),
    refuses(
      'invitation-too-large',
      'A sealed member of 4,097 bytes, one more than an inbox takes.',
      signedAsItStands({ sealed: bytesOf(INVITATION_BOX_BYTES + 1) }),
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
