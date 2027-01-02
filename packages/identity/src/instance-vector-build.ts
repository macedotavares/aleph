import {
  BLOCK_PURPOSE,
  HANDLE_PURPOSE,
  INBOX_DELETE_PURPOSE,
  INBOX_READ_PURPOSE,
  NODE_RELEASE_PURPOSE,
  OPERATOR_CLAIM_PURPOSE,
  OPERATOR_ORDER_PURPOSE,
  RELEASE_PURPOSE,
  UNPUBLISH_PURPOSE,
  type HandleClaimBody,
  type HandleReleaseBody,
  type NodeReleaseBody,
  type TombstoneBody,
} from '@aleph/shared'
import { signInboxDelete, signInboxRead } from './inbox-requests.js'
import { signOperatorClaim, signOperatorOrder } from './operator.js'
import { signHandleClaim, signHandleRelease, signNodeRelease, signTombstone } from './instance-documents.js'
import { signingBytes } from './shapes.js'
import { makePublishGrant } from './statements.js'
import type { InboxRequestVector, InstanceVector, InstanceVectors } from './instance-vector-check.js'
import {
  answerOf,
  asItStands,
  at,
  broken,
  desktop,
  keys,
  laptop,
  parties,
  passed,
  proofOf,
  refused,
  removalOf,
  seeds,
  sha256,
  VOUCHED,
  type PartyName,
} from './vector-parties.js'

// Makes the vectors of the N3 plan's section 4.13, for the test that writes and holds
// packages/shared/fixtures/instance-vectors.json. It is exported from no index. A case's
// number is the plan's. Each verdict is written out as the plan gives it, and each expected
// value of a passing case comes from the parties and `node:crypto`, never from the check under
// test. Every name and text is invented.

const DOMAIN = 'aleph.example'
/** The verdict of every case whose signature covers something else than what it travels with. */
const UNSIGNED = 'bad-signature'
const CLAIMED = at('2026-12-23T10:00:00Z')
const UNPUBLISHED = at('2026-12-23T11:00:00Z')
const PUT_OUT = at('2026-12-23T10:30:00Z')
const AGAIN = at('2026-12-23T10:45:00Z')
const RELEASED = at('2026-12-24T09:00:00Z')
/** The ids of N2's row and of its shared node's block. */
const ROW = '019b4f2a-7c00-7000-8000-000000000001'
const SHELF = '019b4f2a-7c00-7000-8000-000000000005'

const byCai = { seed: seeds['cai-laptop'], proof: proofOf('cai', 'cai-laptop') }
const byBea = { seed: seeds['bea-laptop'], proof: proofOf('bea', 'bea-laptop') }
const beaGrant = makePublishGrant(seeds.bookshops, keys.bea, VOUCHED)
const laptopRemoval = removalOf('ana', 'ana-laptop')

/** A case that passes, with the bytes its signature covers. `person` is whose device signed. */
function passes(name: string, says: string, signed: object, document: { purpose: string; body: object; author: PartyName; person: PartyName }) {
  const { purpose, body, author, person } = document
  return { ...passed(name, says, signed, answerOf(body, author, person)), signing_hex: Buffer.from(signingBytes(purpose, body)).toString('hex') }
}

/** The case every group holds of a signer whose removal the reader knows. */
const removedCase = (group: string, removed: object) =>
  refused(`${group}-removed-device`, 'Signed by a laptop whose removal is known.', removed, 'removed', [laptopRemoval])
/** The case every group holds of a body whose version nobody knows yet. */
const versionCase = (group: string, signed: (over: object) => object) =>
  refused(`${group}-unknown-version`, 'A body of version 2.', signed({ v: 2 }), 'unknown-version')

/** Cases 1 to 8 and 23. */
function tombstoneVectors(): InstanceVector[] {
  const row = signTombstone({ id: ROW, author: keys.ana, unpublishedAt: UNPUBLISHED }, desktop.seed, desktop.proof)
  const shelf = signTombstone({ id: SHELF, author: keys.bookshops, unpublishedAt: UNPUBLISHED }, byBea.seed, byBea.proof, beaGrant)
  const removed = signTombstone({ id: ROW, author: keys.ana, unpublishedAt: UNPUBLISHED }, laptop.seed, laptop.proof)
  const body: TombstoneBody = row.tombstone
  const signed = (over: object, by = desktop): object => asItStands('tombstone', UNPUBLISH_PURPOSE, { ...body, ...over }, by)
  const statement = { ...row.signer.statement, sig: broken(row.signer.statement.sig) }
  const ofRow = { purpose: UNPUBLISH_PURPOSE, body, author: 'ana', person: 'ana' } as const
  const ofShelf = { purpose: UNPUBLISH_PURPOSE, body: shelf.tombstone, author: 'bookshops', person: 'bea' } as const
  return [
    passes('unpublish', 'Ana’s desktop unpublishes a row of hers.', row, ofRow),
    refused('unpublish-tampered', 'The id changed after signing.', { ...row, tombstone: { ...body, id: SHELF } }, UNSIGNED),
    refused('unpublish-as-block', 'The same body signed with the purpose of a block.', asItStands('tombstone', BLOCK_PURPOSE, body), UNSIGNED),
    removedCase('unpublish', removed),
    refused('unpublish-by-stranger', 'Ana’s address, signed by a stranger’s device with no grant.', signed({}, byCai), 'no-grant'),
    passes('unpublish-shared', 'A shared node’s address, unpublished by a member who holds its grant.', shelf, ofShelf),
    refused('unpublish-malformed', 'A time with milliseconds.', signed({ unpublished_at: '2026-12-23T11:00:00.000Z' }), 'malformed'),
    versionCase('unpublish', signed),
    refused(
      'unpublish-bad-statement',
      'One character of the statement’s signature changed.',
      { ...row, signer: { ...row.signer, statement } },
      'bad-statement',
    ),
  ]
}

/** The release record's cases (docs/plans/network-2-links.md, 2a, step 1). */
function nodeReleaseVectors(): InstanceVector[] {
  const of = (id: string, author: PartyName) => ({ id, author: keys[author], number: 1, announcedAt: PUT_OUT, releasedAt: PUT_OUT })
  const first = signNodeRelease(of(ROW, 'ana'), desktop.seed, desktop.proof)
  const quiet = signNodeRelease({ ...of(ROW, 'ana'), number: 2, releasedAt: AGAIN }, desktop.seed, desktop.proof)
  const shelf = signNodeRelease(of(SHELF, 'bookshops'), byBea.seed, byBea.proof, beaGrant)
  const removed = signNodeRelease(of(ROW, 'ana'), laptop.seed, laptop.proof)
  const body: NodeReleaseBody = first.record
  const signed = (over: object, by = desktop): object => asItStands('record', NODE_RELEASE_PURPOSE, { ...body, ...over }, by)
  const ofRow = { purpose: NODE_RELEASE_PURPOSE, body, author: 'ana', person: 'ana' } as const
  const ofShelf = { purpose: NODE_RELEASE_PURPOSE, body: shelf.record, author: 'bookshops', person: 'bea' } as const
  return [
    passes('node-release', 'The first release of a row of Ana’s, announced.', first, ofRow),
    passes('node-release-quiet', 'Its second release, made quietly, which keeps the time of the first’s announcement.', quiet, {
      ...ofRow,
      body: quiet.record,
    }),
    refused(
      'node-release-tampered',
      'A quiet release changed to an announced one after signing.',
      { ...quiet, record: { ...quiet.record, announced_at: quiet.record.released_at } },
      UNSIGNED,
    ),
    refused('node-release-as-block', 'The same body signed with the purpose of a block.', asItStands('record', BLOCK_PURPOSE, body), UNSIGNED),
    removedCase('node-release', removed),
    refused('node-release-by-stranger', 'Ana’s node, signed by a stranger’s device with no grant.', signed({}, byCai), 'no-grant'),
    passes('node-release-shared', 'A shared node’s release, signed by a member who holds its grant.', shelf, ofShelf),
    refused('node-release-number-zero', 'A release numbered 0.', signed({ number: 0 }), 'malformed'),
    refused('node-release-announced-later', 'Announced at a time after its release.', signed({ announced_at: '2026-12-23T10:45:00Z' }), 'malformed'),
    versionCase('node-release', signed),
  ]
}

/** Cases 9 to 17, 24 and 25. */
function claimVectors(): InstanceVector[] {
  const claimOf = (name: string, author: PartyName) => ({ name, domain: DOMAIN, author: keys[author], claimedAt: CLAIMED })
  const ana = signHandleClaim(claimOf('ana', 'ana'), desktop.seed, desktop.proof)
  const shops = signHandleClaim(claimOf('bookshops', 'bookshops'), byBea.seed, byBea.proof, beaGrant)
  const removed = signHandleClaim(claimOf('ana', 'ana'), laptop.seed, laptop.proof)
  const body: HandleClaimBody = ana.claim
  const signed = (over: object, by = desktop): object => asItStands('claim', HANDLE_PURPOSE, { ...body, ...over }, by)
  const shopsByCai = asItStands('claim', HANDLE_PURPOSE, shops.claim, byCai)
  const otherDevice = { ...ana, signer: { ...ana.signer, device: keys['ana-laptop'] } }
  const ofAna = { purpose: HANDLE_PURPOSE, body, author: 'ana', person: 'ana' } as const
  const ofShops = { purpose: HANDLE_PURPOSE, body: shops.claim, author: 'bookshops', person: 'bea' } as const
  return [
    passes('claim', 'Ana’s desktop claims a name for her.', ana, ofAna),
    refused('claim-tampered', 'The name changed after signing.', { ...ana, claim: { ...body, name: 'bea' } }, UNSIGNED),
    refused('claim-as-release', 'The same body signed with the purpose of leaving.', asItStands('claim', RELEASE_PURPOSE, body), UNSIGNED),
    refused('claim-by-stranger', 'A name for Ana’s key, signed by a stranger’s device with no grant.', signed({}, byCai), 'no-grant'),
    passes('claim-shared', 'A shared node’s name, claimed by a member who holds its grant.', shops, ofShops),
    removedCase('claim', removed),
    refused('claim-malformed-name', 'A name with a capital letter.', signed({ name: 'Ana' }), 'malformed'),
    refused('claim-malformed-domain', 'A domain with a path.', signed({ domain: 'aleph.example/x' }), 'malformed'),
    versionCase('claim', signed),
    refused('claim-wrong-device', 'The proof names another device than its statement does.', otherDevice, 'wrong-device'),
    refused('claim-bad-grant', 'A shared node’s name, claimed by a stranger with another person’s grant.', { ...shopsByCai, grant: beaGrant }, 'bad-grant'),
  ]
}

/** Cases 18 to 22 and 26. */
function releaseVectors(): InstanceVector[] {
  const leaving = { domain: DOMAIN, author: keys.ana, releasedAt: RELEASED, movedTo: 'other.example' }
  const ana = signHandleRelease(leaving, desktop.seed, desktop.proof)
  const removed = signHandleRelease(leaving, laptop.seed, laptop.proof)
  const body: HandleReleaseBody = ana.release
  const signed = (over: object): object => asItStands('release', RELEASE_PURPOSE, { ...body, ...over })
  const shopsByBea = asItStands('release', RELEASE_PURPOSE, { ...body, author: keys.bookshops }, byBea)
  const ofAna = { purpose: RELEASE_PURPOSE, body, author: 'ana', person: 'ana' } as const
  return [
    passes('release', 'Ana’s desktop leaves an instance and says where she went.', ana, ofAna),
    refused('release-tampered', 'The new place changed after signing.', { ...ana, release: { ...body, moved_to: 'third.example' } }, UNSIGNED),
    refused('release-by-member', 'A shared node leaves by a member’s device, with the grant beside it.', { ...shopsByBea, grant: beaGrant }, 'wrong-author'),
    removedCase('release', removed),
    refused('release-malformed', 'A new place with a path.', signed({ moved_to: 'other.example/x' }), 'malformed'),
    versionCase('release', signed),
  ]
}

/** When every request about an inbox was signed, and the invitation a request to delete names. */
const ASKED = at('2026-12-24T11:59:30Z')
const SENT = '2026-12-23T10:15:00Z'
/** A request's nonce: random in an app, and here the SHA-256 of a fixed text. */
const nonceOf = (text: string): string => sha256(`aleph test request ${text}`)

/** The requests to read an inbox: Ana's desktop asks `aleph.example` for hers. */
function inboxReadVectors(): InboxRequestVector[] {
  const asked = { domain: DOMAIN, person: keys.ana, askedAt: ASKED, nonce: nonceOf('read') }
  const read = signInboxRead(asked, desktop.seed, desktop.proof)
  const removed = signInboxRead(asked, laptop.seed, laptop.proof)
  const body = read.read
  const signed = (over: object, by = desktop): object => asItStands('read', INBOX_READ_PURPOSE, { ...body, ...over }, by)
  const statement = { ...read.signer.statement, sig: broken(read.signer.statement.sig) }
  return [
    passes('read', 'Ana’s desktop asks for her inbox.', read, { purpose: INBOX_READ_PURPOSE, body, author: 'ana', person: 'ana' }),
    refused('read-tampered', 'The inbox changed after signing.', { ...read, read: { ...body, person: keys.bea } }, UNSIGNED),
    refused('read-as-delete', 'The same body signed with the purpose of a delete.', asItStands('read', INBOX_DELETE_PURPOSE, body), UNSIGNED),
    refused('read-by-stranger', 'Ana’s inbox, asked for by a stranger’s device.', signed({}, byCai), 'wrong-person'),
    removedCase('read', removed),
    refused('read-malformed', 'A nonce of 32 characters.', signed({ nonce: nonceOf('read').slice(0, 32) }), 'malformed'),
    versionCase('read', signed),
    refused('read-bad-statement', 'One character of the statement’s signature changed.', { ...read, signer: { ...read.signer, statement } }, 'bad-statement'),
    refused(
      'read-wrong-device',
      'The proof names another device than its statement does.',
      { ...read, signer: { ...read.signer, device: keys['ana-laptop'] } },
      'wrong-device',
    ),
  ]
}

/** The requests to delete an invitation: the one Bea left in Ana's inbox for the shared node. */
function inboxDeleteVectors(): InboxRequestVector[] {
  const named = { domain: DOMAIN, person: keys.ana, from: keys.bea, room: keys.bookshops, sentAt: SENT, askedAt: ASKED }
  const mine = signInboxDelete({ ...named, nonce: nonceOf('delete') }, desktop.seed, desktop.proof)
  const takenBack = signInboxDelete({ ...named, nonce: nonceOf('take back') }, byBea.seed, byBea.proof)
  const removed = signInboxDelete({ ...named, nonce: nonceOf('delete') }, laptop.seed, laptop.proof)
  const body = mine.delete
  const signed = (over: object, by = desktop): object => asItStands('delete', INBOX_DELETE_PURPOSE, { ...body, ...over }, by)
  return [
    passes('delete', 'Ana’s desktop deletes an invitation from her inbox.', mine, { purpose: INBOX_DELETE_PURPOSE, body, author: 'ana', person: 'ana' }),
    passes('delete-by-sender', 'Bea’s laptop takes back the invitation she left.', takenBack, {
      purpose: INBOX_DELETE_PURPOSE,
      body: takenBack.delete,
      author: 'ana',
      person: 'bea',
    }),
    refused('delete-by-stranger', 'Signed by a device of neither the inbox’s person nor the sender.', signed({}, byCai), 'wrong-person'),
    refused('delete-tampered', 'The room changed after signing.', { ...mine, delete: { ...body, room: keys.cai } }, UNSIGNED),
    refused('delete-as-read', 'The same body signed with the purpose of a read.', asItStands('delete', INBOX_READ_PURPOSE, body), UNSIGNED),
    removedCase('delete', removed),
    refused('delete-malformed', 'An invitation’s time with milliseconds.', signed({ sent_at: '2026-12-23T10:15:00.000Z' }), 'malformed'),
    versionCase('delete', signed),
  ]
}

/** The code the instance of these cases printed. */
const CODE = nonceOf('code').slice(0, 32)

/** The claims of an instance: Ana's desktop makes her the operator of `aleph.example`. */
function operatorClaimVectors(): InboxRequestVector[] {
  const asked = { domain: DOMAIN, person: keys.ana, askedAt: ASKED, nonce: nonceOf('operator claim'), code: CODE }
  const claim = signOperatorClaim(asked, desktop.seed, desktop.proof)
  const body = claim.operator_claim
  const signed = (over: object, by = desktop): object => asItStands('operator_claim', OPERATOR_CLAIM_PURPOSE, { ...body, ...over }, by)
  return [
    passes('operator-claim', 'Ana’s desktop claims the instance with its code.', claim, {
      purpose: OPERATOR_CLAIM_PURPOSE,
      body,
      author: 'ana',
      person: 'ana',
    }),
    refused('operator-claim-tampered', 'The person changed after signing.', { ...claim, operator_claim: { ...body, person: keys.cai } }, UNSIGNED),
    refused(
      'operator-claim-as-order',
      'The same body signed with the purpose of an order.',
      asItStands('operator_claim', OPERATOR_ORDER_PURPOSE, body),
      UNSIGNED,
    ),
    refused('operator-claim-for-another', 'A claim for Ana, signed by a stranger’s device.', signed({}, byCai), 'wrong-person'),
    removedCase('operator-claim', signOperatorClaim(asked, laptop.seed, laptop.proof)),
    refused('operator-claim-malformed', 'A code in capitals.', signed({ code: 'A'.repeat(32) }), 'malformed'),
    versionCase('operator-claim', signed),
  ]
}

/** The orders to an instance: Ana, its operator, lists Bea's key among those who may take a handle. */
function operatorOrderVectors(): InboxRequestVector[] {
  const asked = { domain: DOMAIN, person: keys.ana, askedAt: ASKED, nonce: nonceOf('operator order') }
  const order = signOperatorOrder({ ...asked, order: { do: 'list', list: 'handles', subject: keys.bea } }, desktop.seed, desktop.proof)
  const body = order.operator_order
  const signed = (over: object, by = desktop): object => asItStands('operator_order', OPERATOR_ORDER_PURPOSE, { ...body, ...over }, by)
  const malformed: Array<[string, string, object]> = [
    ['order-unknown', 'An order no version has.', { do: 'sell' }],
    ['order-rule-unknown', 'A rule no version has.', { do: 'set', rule: 'colour', value: 'open' }],
    ['order-rule-of-another-kind', 'A number where a rule takes listed or open.', { do: 'set', rule: 'handles', value: 1 }],
    ['order-limit-of-nothing', 'A limit of 0.', { do: 'set', rule: 'bytes_per_author', value: 0 }],
    ['order-list-unknown', 'A list no version has.', { do: 'list', list: 'friends', subject: keys.bea }],
    ['order-name-malformed', 'A handle in capitals.', { do: 'free-name', name: 'Bea' }],
  ]
  return [
    passes('order', 'Ana’s desktop lists Bea’s key.', order, { purpose: OPERATOR_ORDER_PURPOSE, body, author: 'ana', person: 'ana' }),
    refused(
      'order-tampered',
      'The key changed after signing.',
      { ...order, operator_order: { ...body, order: { do: 'list', list: 'handles', subject: keys.cai } } },
      UNSIGNED,
    ),
    refused('order-as-claim', 'The same body signed with the purpose of a claim.', asItStands('operator_order', OPERATOR_CLAIM_PURPOSE, body), UNSIGNED),
    refused('order-by-stranger', 'An order in Ana’s name, signed by a stranger’s device.', signed({}, byCai), 'wrong-person'),
    removedCase('order', signOperatorOrder({ ...asked, order: { do: 'read' } }, laptop.seed, laptop.proof)),
    ...malformed.map(([name, says, wrong]) => refused(name, says, signed({ order: wrong }), 'malformed')),
    versionCase('order', signed),
  ]
}

export function buildInstanceVectors(): InstanceVectors {
  return {
    v: 1,
    parties: parties(),
    tombstones: tombstoneVectors(),
    node_releases: nodeReleaseVectors(),
    claims: claimVectors(),
    releases: releaseVectors(),
    inbox_reads: inboxReadVectors(),
    inbox_deletes: inboxDeleteVectors(),
    operator_claims: operatorClaimVectors(),
    operator_orders: operatorOrderVectors(),
  }
}
