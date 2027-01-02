// An instance over a database in memory, and the signed documents the service tests send to
// it. Every name and every line of text is invented.

import { createHash } from 'node:crypto'
import {
  makeInboxInvitation,
  makeProfile,
  publishedBlock,
  signAs,
  signBlock,
  signHandleClaim,
  signNodeRelease,
  signProfile,
  signTombstone,
  stampOf,
} from '@aleph/identity'
import {
  INBOX_DELETE_PURPOSE,
  INBOX_READ_PURPOSE,
  OPERATOR_CLAIM_PURPOSE,
  OPERATOR_ORDER_PURPOSE,
  type InboxDeleteBody,
  type InboxDeleteRequest,
  type InboxInvitation,
  type InboxReadBody,
  type InboxReadRequest,
  type InstanceLimits,
  type OperatorClaimBody,
  type OperatorClaimRequest,
  type OperatorOrder,
  type OperatorOrderBody,
  type OperatorOrderRequest,
  type PublicKeyHex,
  type PublishGrant,
  type SignedBlock,
  type SignedHandleClaim,
} from '@aleph/shared'
import { openDatabase } from '../db/open.js'
import { makeStore } from '../db/store.js'
import { makeBlockTree } from '../services/block-tree.js'
import { makeHandles } from '../services/handles.js'
import { makeInbox } from '../services/inbox.js'
import { makeNodeLinks } from '../services/node-links.js'
import { makePublishedBlocks } from '../services/published-blocks.js'
import { makeSigners } from '../services/signers.js'
import { makeTakedowns } from '../services/takedowns.js'
import { AT, day, DOMAIN, settings, type TestSettings } from './instance.js'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop, beasGrant, bookshops, caiLaptop, type Device, type Party } from './parties.js'

/** Every service over one store, with `limits` over the defaults and `over` over the other settings. */
export function newInstance(limits: Partial<InstanceLimits> = {}, store = makeStore(openDatabase(':memory:')), over: TestSettings = {}) {
  const config = settings(over, limits)
  const signers = makeSigners(store, config.limits)
  return {
    store,
    signers,
    names: makeHandles(store, signers, config),
    blocks: makePublishedBlocks(store, signers, config),
    tree: makeBlockTree(store, signers),
    takedowns: makeTakedowns(store),
    inbox: makeInbox(store, signers, config),
    links: makeNodeLinks(store, signers, config),
  }
}

interface Signing {
  author?: Party
  by?: Device
  /** When it was signed, in milliseconds. */
  at?: number
  grant?: PublishGrant
}

export function claimOf(name: string, { author = ana, by = anaDesktop, at = day(10), grant }: Signing = {}): SignedHandleClaim {
  return signHandleClaim({ name, domain: DOMAIN, author: author.key, claimedAt: at }, by.seed, by.proof, grant)
}

/** Gives Ana, Bea and the shared node their names, the node's claimed by Bea. */
export function claimNames({ names }: ReturnType<typeof newInstance>): void {
  const claims = [claimOf('ana'), claimOf('bea', { author: bea, by: beaLaptop }), claimOf('bookshops', { author: bookshops, by: beaLaptop, grant: beasGrant })]
  for (const signed of claims) {
    const answer = names.claim(signed.claim.name, signed, AT)
    if (!answer.ok) throw new Error(`no name ${signed.claim.name}: ${answer.error.code}`)
  }
}

export function blockOf(
  id: string,
  {
    author = ana,
    by = anaDesktop,
    at = day(12),
    grant,
    content = 'A list of bookshops',
    children = [] as string[],
  }: Signing & { content?: string; children?: string[] } = {},
): SignedBlock {
  const block = publishedBlock({ id, author: author.key, content, children, createdAt: day(1), updatedAt: day(1), publishedAt: at })
  return signBlock(block, by.seed, by.proof, grant)
}

/** The body of `blockOf`'s block signed by `by` without a check, for a signature a reader would refuse. */
export function forcedBlockOf(id: string, { author = ana, by = anaDesktop, at = day(12), grant }: Signing = {}) {
  const block = publishedBlock({ id, author: author.key, content: 'A list of bookshops', createdAt: day(1), updatedAt: day(1), publishedAt: at })
  return { block, sig: signAs('block', block, by.seed), signer: by.proof, ...(grant === undefined ? {} : { grant }) }
}

export function tombstoneOf(id: string, { author = ana, by = anaDesktop, at = day(12), grant }: Signing = {}) {
  return signTombstone({ id, author: author.key, unpublishedAt: at }, by.seed, by.proof, grant)
}

/** The record of a node's first release, announced, unless said otherwise. */
export function nodeReleaseOf(
  id: string,
  { author = ana, by = anaDesktop, at = day(12), grant, number = 1, announcedAt = at }: Signing & { number?: number; announcedAt?: number | null } = {},
) {
  return signNodeRelease({ id, author: author.key, number, announcedAt, releasedAt: at }, by.seed, by.proof, grant)
}

export function cardOf(name: string, { author = ana, by = anaDesktop, at = day(12), grant }: Signing = {}) {
  return signProfile(makeProfile({ author: author.key, name, issuedAt: at }), by.seed, by.proof, grant)
}

interface Inviting {
  to?: Party
  by?: Device
  /** The node's key. */
  room?: string
  at?: number
  title?: string
  /** The computers of `to` the invitation is wrapped for beside the person's own key: every one the tests know, unless said otherwise. */
  devices?: PublicKeyHex[]
}

/** The keys of the computers the tests know of `person`. */
const computersOf = (person: Party): PublicKeyHex[] =>
  [anaDesktop, anaLaptop, beaLaptop, caiLaptop].filter((device) => device.owner === person).map((device) => device.key)

/**
 * The invitation Bea's laptop leaves for Ana to the shared node, signed on the 12th and wrapped for Ana's key and her two
 * computers, unless said otherwise. Its box is sealed anew each time.
 */
export function invitationOf({
  to = ana,
  by = beaLaptop,
  room = bookshops.key,
  at = day(12),
  title = 'Bookshops to visit',
  devices = computersOf(to),
}: Inviting = {}): InboxInvitation {
  const card = signProfile(makeProfile({ author: by.owner.key, name: 'Bea Sousa', issuedAt: day(1) }), by.seed, by.proof)
  const where = { handle: 'bea', domain: 'other.example', relay: 'wss://relay.example/v1/relay', node: '019b4f2a-7c00-7000-8000-000000000005' }
  return makeInboxInvitation({ to: to.key, devices, room, role: 'edit', title, card, at, ...where }, by.seed, by.proof)
}

/** Where an invitation is left, and where it is deleted from. */
export const addressOf = ({ invitation }: InboxInvitation) => ({ person: invitation.to, from: invitation.from, room: invitation.room })

let asked = 0
/** A nonce no other request of the run has. */
const nonce = (): string => createHash('sha256').update(`aleph test request ${asked++}`).digest('hex')

interface Asking {
  /** Whose inbox it is. */
  person?: Party
  by?: Device
  /** When it was signed, in milliseconds: the instance's clock unless said. */
  at?: number
  domain?: string
  /** Members that replace the body's own. */
  over?: object
}

/**
 * A request to read an inbox, Ana's by her desktop unless said. It is signed as it stands, with
 * no check, so a test can make one an instance has to refuse.
 */
export function readOf({ person = ana, by = anaDesktop, at = AT, domain = DOMAIN, over = {} }: Asking = {}): InboxReadRequest {
  const read: InboxReadBody = { v: 1, domain, person: person.key, asked_at: stampOf(at), nonce: nonce(), ...over }
  return { read, sig: signAs(INBOX_READ_PURPOSE, read, by.seed), signer: by.proof }
}

/** A request to delete `invitation` from the inbox it is in, by Ana's desktop unless said, signed as it stands. */
export function deleteOf(
  { invitation }: InboxInvitation,
  { by = anaDesktop, at = AT, domain = DOMAIN, over = {} }: Omit<Asking, 'person'> = {},
): InboxDeleteRequest {
  const { to: person, from, room, sent_at } = invitation
  const body: InboxDeleteBody = { v: 1, domain, person, from, room, sent_at, asked_at: stampOf(at), nonce: nonce(), ...over }
  return { delete: body, sig: signAs(INBOX_DELETE_PURPOSE, body, by.seed), signer: by.proof }
}

/** A claim of the instance with the code it printed, for Ana by her desktop unless said, signed as it stands. */
export function operatorClaimOf(code: string, { person = ana, by = anaDesktop, at = AT, domain = DOMAIN, over = {} }: Asking = {}): OperatorClaimRequest {
  const body: OperatorClaimBody = { v: 1, domain, person: person.key, code, asked_at: stampOf(at), nonce: nonce(), ...over }
  return { operator_claim: body, sig: signAs(OPERATOR_CLAIM_PURPOSE, body, by.seed), signer: by.proof }
}

/** An order to the instance, Ana's by her desktop unless said, signed as it stands. */
export function orderOf(order: OperatorOrder, { person = ana, by = anaDesktop, at = AT, domain = DOMAIN, over = {} }: Asking = {}): OperatorOrderRequest {
  const body: OperatorOrderBody = { v: 1, domain, person: person.key, order, asked_at: stampOf(at), nonce: nonce(), ...over }
  return { operator_order: body, sig: signAs(OPERATOR_ORDER_PURPOSE, body, by.seed), signer: by.proof }
}
