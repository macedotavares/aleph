// The contract: the committed document, the instance and the typed client, held to one
// another. Each case's request is built from the document and sent to a real instance, the
// answer is checked with Ajv (a second validator, independent of Zod) against the document,
// and the client is then given the same answer: it must build the same request and read it
// the same way. A route, a code or a shape that drifts in any of the three fails here.

import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkSignedBlock, makePublishGrant, signAs, signHandleClaim, signHandleRelease } from '@aleph/identity'
import {
  HANDLE_PURPOSE,
  INBOX_INVITATION_PURPOSE,
  RELEASE_PURPOSE,
  type InboxInvitation,
  type InstanceErrorCode,
  type OperatorClaimRequest,
  type OperatorOrderRequest,
  type SignedHandleClaim,
  type SignedHandleRelease,
} from '@aleph/shared'
import { COMMON_ERRORS, INSTANCE_ROUTES, instanceClient, type InstanceClient, type RouteName, type RouteSpec } from '@aleph/shared/instance-api'
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { makeRequestHandler } from './http/adapter.js'
import type { Handlers } from './routers/index.js'
import {
  addressOf,
  blockOf,
  cardOf,
  claimOf,
  deleteOf,
  forcedBlockOf,
  invitationOf,
  nodeReleaseOf,
  operatorClaimOf,
  orderOf,
  readOf,
  tombstoneOf,
} from './test-support/documents.js'
import { AT, day, DOMAIN, MINUTE, startTestInstance, type Orders } from './test-support/instance.js'
import { answerOf, freshKey, keepOf, linkPath, NODE_ID, sealedRows } from './test-support/links.js'
import {
  ana,
  anaDesktop,
  anaLaptop,
  beaLaptop,
  beasGrant,
  bea,
  bookshops,
  cai,
  caiLaptop,
  removalOf,
  VOUCHED,
  type Device,
  type Party,
} from './test-support/parties.js'

interface Content {
  content: { 'application/json': { schema: object } }
}
interface Operation {
  operationId: string
  requestBody?: Content
  responses: Record<string, Content & { description: string }>
}
interface ApiDocument {
  paths: Record<string, Record<string, Operation>>
  components: object
}

const DOCUMENT_FILE = resolve(import.meta.dirname, '../../../docs/formats/instance-api.json')
const document = JSON.parse(readFileSync(DOCUMENT_FILE, 'utf8')) as ApiDocument

const ajv = new Ajv2020({ strict: true })
// The document's `components`, which a `$ref` of a response or a request points into.
ajv.addKeyword('components')
const validators = new Map<object, ValidateFunction>()

/** Whether `value` fits `schema` of the document, and what Ajv says against it when it doesn't. */
function fits(schema: object, value: unknown): void {
  const validate = validators.get(schema) ?? ajv.compile({ ...schema, components: document.components })
  validators.set(schema, validate)
  expect(validate(value) ? [] : validate.errors, JSON.stringify(value)).toEqual([])
}

/** The path, method and operation the document has under this route's name. */
function operationOf(name: RouteName): { path: string; method: string; operation: Operation } {
  for (const [path, methods] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (operation.operationId === name) return { path, method: method.toUpperCase(), operation }
    }
  }
  throw new Error(`The document has no operation ${name}.`)
}

/** The status the document gives each code the operation refuses with, read from its descriptions. */
function statusesOf(operation: Operation): Map<string, string> {
  return new Map(
    Object.entries(operation.responses)
      .filter(([status]) => status !== '200')
      .flatMap(([status, { description }]) => [...description.matchAll(/`([a-z-]+)`/g)].map((found) => [found[1] ?? '', status] as const)),
  )
}

interface Request {
  params?: Record<string, string>
  query?: Record<string, string>
  body?: unknown
}

interface ContractCase extends Request {
  /** The code the instance refuses with, or none for a success. */
  code?: InstanceErrorCode
  /** Variables of the instance, for a case that needs a limit of its own. */
  env?: Record<string, string>
  /** The body, for one signed with the code the instance printed. */
  coded?: (code: string) => unknown
  /** What its operator ordered before. */
  orders?: Orders
  /** Brings a new instance to where the request is answered so. */
  prepare?: Step
  /** The operator's order given after `prepare`, on an instance whose database is a file. */
  order?: string[]
  /** A request the client has no way to make, sent as it stands and not given back to it. */
  raw?: { method?: string; type?: string; body?: string }
}

type TestInstance = Awaited<ReturnType<typeof startTestInstance>>
type Step = (client: InstanceClient, instance: TestInstance) => Promise<void>

async function done(call: Promise<{ ok: boolean; code?: string }>): Promise<void> {
  const result = await call
  if (!result.ok) throw new Error(`The instance could not be prepared: ${result.code ?? ''}`)
}

const after =
  (...steps: Step[]): Step =>
  async (client, instance) => {
    for (const step of steps) await step(client, instance)
  }

/** Ana's claim of `name`, at the 10th unless said. */
const claimAs =
  (name = 'ana', at = day(10)): Step =>
  (client) =>
    done(client.claimHandle({ params: { name }, body: claimOf(name, { at }) }))
const write =
  (body: Parameters<InstanceClient['writeBlocks']>[0]['body']): Step =>
  (client) =>
    done(client.writeBlocks({ body }))
const publish = (...signed: Array<ReturnType<typeof blockOf>>): Step => write({ publish: signed })
const remove =
  (device: Device): Step =>
  (client) =>
    done(client.removeDevice({ params: { person: device.owner.key, device: device.key }, body: removalOf(device, day(13)) }))

interface Leaving {
  author?: Party
  by?: Device
  at?: number
  domain?: string
}

const releaseOf = ({ author = ana, by = anaDesktop, at = day(20), domain = DOMAIN }: Leaving = {}): SignedHandleRelease =>
  signHandleRelease({ domain, author: author.key, releasedAt: at }, by.seed, by.proof)
const leave: Step = (client) => done(client.leave({ params: { author: ana.key }, body: releaseOf() }))

/** A release signed by `by` without the check a maker runs, for one the instance has to refuse. */
function forcedRelease(by: Device): SignedHandleRelease {
  const { release } = releaseOf()
  return { release, sig: signAs(RELEASE_PURPOSE, release, by.seed), signer: by.proof }
}

/** A claim of `author`'s signed by `by`, which the maker would refuse to sign. */
function forcedClaim(name: string, author: Party, by: Device, grant?: typeof beasGrant): SignedHandleClaim {
  const claim = { ...claimOf(name).claim, author: author.key }
  return { claim, sig: signAs(HANDLE_PURPOSE, claim, by.seed), signer: by.proof, ...(grant === undefined ? {} : { grant }) }
}

/** The same signature with its first character changed. */
const flipped = (sig: string): string => `${sig.startsWith('0') ? '1' : '0'}${sig.slice(1)}`
const tampered = <T extends { sig: string }>(signed: T): T => ({ ...signed, sig: flipped(signed.sig) })

/** The bytes a signature refusal can come from, one way for each code a check names. */
function badlySigned<T extends { sig: string; signer: Device['proof'] }>(signed: T): Array<[InstanceErrorCode, T]> {
  const { statement } = signed.signer
  return [
    ['bad-statement', { ...signed, signer: { ...signed.signer, statement: { ...statement, sig: flipped(statement.sig) } } }],
    ['wrong-device', { ...signed, signer: { ...signed.signer, device: anaLaptop.key } }],
    ['bad-signature', tampered(signed)],
  ]
}

const strangersGrant = makePublishGrant(bookshops.seed, cai.key, VOUCHED)
const claimAna = claimOf('ana')
const release = releaseOf()
const node = blockOf('node', { children: ['row'] })
const row = blockOf('row')
const named = { name: 'ana' }
const anaPath = { author: ana.key }
const nodePath = { author: ana.key, id: 'node' }
const laptopPath = { person: ana.key, device: anaLaptop.key }
const laptopRemoval = removalOf(anaLaptop, day(11))

const claim = (name: string, body: unknown, rest: Omit<ContractCase, 'params' | 'body'> = {}): ContractCase => ({ params: { name }, body, ...rest })
const leaving = (body: unknown, rest: Omit<ContractCase, 'params' | 'body'> = {}): ContractCase => ({ params: anaPath, body, ...rest })
const writing = (body: unknown, rest: Omit<ContractCase, 'body'> = {}): ContractCase => ({ body, ...rest })

// Bea, who has no name on the instance, shares a node with Ana, who has one.
const invitation = invitationOf()
const invited = addressOf(invitation)
const anasInbox = { person: ana.key }
const otherRoom = invitationOf({ room: cai.key })
/** An invitation by Bea's laptop that says it is from Cai, which the maker would refuse to sign. */
const asCai: InboxInvitation = (() => {
  const body = { ...invitation.invitation, from: cai.key }
  return { invitation: body, sig: signAs(INBOX_INVITATION_PURPOSE, body, beaLaptop.seed), signer: beaLaptop.proof }
})()

const invite =
  (signed: InboxInvitation = invitation): Step =>
  (client) =>
    done(client.leaveInvitation({ params: addressOf(signed), body: signed }))
/** Bea takes a name too, on an instance that gives one to anyone. */
const claimBea: Step = (client) => done(client.claimHandle({ params: { name: 'bea' }, body: claimOf('bea', { author: bea, by: beaLaptop }) }))

const inviting = (body: unknown, rest: Omit<ContractCase, 'body'> = {}): ContractCase => ({ params: invited, body, prepare: claimAs(), ...rest })
const reading = (body: unknown, rest: Omit<ContractCase, 'body'> = {}): ContractCase => ({ params: anasInbox, body, prepare: claimAs(), ...rest })
const waiting = (body: unknown, rest: Omit<ContractCase, 'body'> = {}): ContractCase => ({ params: anasInbox, body, prepare: claimAs(), ...rest })
/** A wait of Ana's held open from the mark 0, which nothing raises, while the case's own request is sent. */
const holdOne: Step = async (client) => {
  void client.waitInbox({ params: anasInbox, query: { after: '0' }, body: readOf() })
  await new Promise((done) => setTimeout(done, 300))
}
const deleting = (body: unknown, rest: Omit<ContractCase, 'body'> = {}): ContractCase => ({
  params: invited,
  body,
  prepare: after(claimAs(), invite()),
  ...rest,
})

type Asking = NonNullable<Parameters<typeof readOf>[0]>
type Making = (body: unknown, rest?: Omit<ContractCase, 'body'>) => ContractCase

/**
 * The cases of a request about an inbox, which the two routes judge alike. `asked` signs a new
 * request each time, and `sent` sends one as a step, for the copy that is sent twice.
 */
function requestCases<R extends { sig: string; signer: Device['proof'] }>(make: Making, asked: (how?: Asking) => R, sent: (body: R) => Step): ContractCase[] {
  const copied = asked()
  return [
    make(asked()),
    make(asked({ over: { v: 2 } }), { code: 'unknown-version' }),
    ...badlySigned(asked()).map(([code, body]) => make(body, { code })),
    make(asked({ by: anaLaptop }), { code: 'removed', prepare: after(claimAs(), remove(anaLaptop)) }),
    make(asked({ by: caiLaptop }), { code: 'wrong-person' }),
    make(asked({ over: { person: bea.key }, by: beaLaptop }), { code: 'address-mismatch' }),
    make(asked({ domain: 'other.example' }), { code: 'wrong-domain' }),
    make(asked({ at: AT + 10 * MINUTE }), { code: 'ahead-of-clock' }),
    make(asked({ at: AT - 10 * MINUTE }), { code: 'expired' }),
    make(asked(), { code: 'not-registered', prepare: after() }),
    make(copied, { code: 'replayed', prepare: after(make(copied).prepare ?? after(), sent(copied)) }),
  ]
}

/** The operator's order that takes Ana's node down. */
const down = ['takedown', `https://${DOMAIN}/@ana/node`, '--reason', 'It lists where people live.']

/** The reads of one block, or of its tree, which refuse alike. */
const blockReads: ContractCase[] = [
  { params: nodePath, prepare: after(claimAs(), publish(node, row)) },
  { code: 'unpublished', params: nodePath, prepare: after(claimAs(), publish(node), write({ unpublish: [tombstoneOf('node', { at: day(14) })] })) },
  { code: 'withheld', params: nodePath, prepare: after(claimAs(), publish(blockOf('node', { by: anaLaptop })), remove(anaLaptop)) },
  { code: 'taken-down', params: nodePath, prepare: after(claimAs(), publish(node)), order: down },
  { code: 'released', params: nodePath, prepare: after(claimAs(), publish(node), leave) },
]

/** The reads of a node's release record, which refuse as the node's own read does. */
const released = write({ releases: [nodeReleaseOf('node')] })
const releaseReads: ContractCase[] = [
  { params: nodePath, prepare: after(claimAs(), publish(node), released) },
  { code: 'not-found', params: nodePath, prepare: after(claimAs(), publish(node)) },
  ...blockReads.filter((one) => one.code !== undefined),
]

// The private link of Ana's node.
const linked = keepOf(answerOf({ live: freshKey() }, { turn: 2 }))
const releaseKey = freshKey()
const sealedRelease = sealedRows(releaseKey, 3, 'Row')
const linkedRelease = keepOf(answerOf({ release: sealedRelease, key: releaseKey }), { sealed: sealedRelease })
const keepLink =
  (body = linked): Step =>
  (client) =>
    done(client.keepLink({ params: linkPath, body }))
const keeping = (body: unknown, rest: Omit<ContractCase, 'body'> = {}): ContractCase => ({ params: linkPath, body, prepare: claimAs(), ...rest })
const downLinked = ['takedown', `https://${DOMAIN}/@ana/${NODE_ID}`, '--reason', 'It lists where people live.']

/** Ana claims the instance with the code it printed. */
const claimInstance: Step = (client, instance) => done(client.claimInstance({ body: operatorClaimOf(instance.code()) }))

/**
 * What both of the operator's requests are judged by alike. `asked` signs a new one each time, from the code the
 * instance printed, and `prepare` brings an instance to where it takes one.
 */
function operatorCases(asked: (code: string, how?: Asking) => OperatorClaimRequest | OperatorOrderRequest, prepare: Step): ContractCase[] {
  const make = (how: Asking, rest: ContractCase = {}): ContractCase => ({ coded: (code) => asked(code, how), prepare, ...rest })
  return [
    make({}),
    make({ over: { v: 2 } }, { code: 'unknown-version' }),
    ...(['bad-statement', 'wrong-device', 'bad-signature'] as const).map(
      (code): ContractCase => ({ code, prepare, coded: (printed) => new Map(badlySigned(asked(printed))).get(code) }),
    ),
    make({ by: anaLaptop }, { code: 'removed', prepare: after(claimAs(), prepare, remove(anaLaptop)) }),
    make({ by: caiLaptop }, { code: 'wrong-person' }),
    make({ domain: 'other.example' }, { code: 'wrong-domain' }),
    make({ at: AT + 10 * MINUTE }, { code: 'ahead-of-clock' }),
    make({ at: AT - 10 * MINUTE }, { code: 'expired' }),
  ]
}
const readRules = orderOf({ do: 'read' })

/** Every route has a case for its success and for each code it lists. */
const CASES: Record<RouteName, readonly ContractCase[]> = {
  health: [{}],
  instance: [{}],
  apiDocument: [{}],
  wellKnown: [{ query: named, prepare: claimAs() }, {}],
  resolveHandle: [
    { params: named, prepare: claimAs() },
    { code: 'released', params: named, prepare: after(claimAs(), leave) },
  ],
  claimHandle: [
    claim('ana', claimAna),
    claim('ana', { ...claimAna, claim: { ...claimAna.claim, v: 2 } }, { code: 'unknown-version' }),
    ...badlySigned(claimAna).map(([code, body]) => claim('ana', body, { code })),
    claim('ana-two', claimOf('ana-two', { at: day(11) }), { code: 'removed', prepare: after(claimAs(), remove(anaDesktop)) }),
    claim('bookshops', forcedClaim('bookshops', bookshops, beaLaptop), { code: 'no-grant' }),
    claim('bookshops', forcedClaim('bookshops', bookshops, beaLaptop, strangersGrant), { code: 'bad-grant' }),
    claim('other', claimAna, { code: 'address-mismatch' }),
    claim('ana', signHandleClaim({ name: 'ana', domain: 'other.example', author: ana.key, claimedAt: day(10) }, anaDesktop.seed, anaDesktop.proof), {
      code: 'wrong-domain',
    }),
    claim('ana', claimOf('ana', { at: AT + 10 * MINUTE }), { code: 'ahead-of-clock' }),
    claim('ana', claimAna, { code: 'over-quota', orders: [{ do: 'set', rule: 'bytes_per_author', value: 1 }] }),
    claim('bea', claimOf('bea', { author: bea, by: beaLaptop }), { code: 'registration-closed' }),
    claim('admin', claimOf('admin'), { code: 'name-reserved' }),
    claim('ana', claimOf('ana', { author: bookshops, by: beaLaptop, grant: beasGrant }), { code: 'name-taken', prepare: claimAs() }),
    claim('ana-two', claimOf('ana-two', { at: day(11) }), { code: 'too-many-names', env: { ALEPH_MAX_NAMES_PER_AUTHOR: '1' }, prepare: claimAs() }),
    claim('ana-two', claimOf('ana-two', { at: day(11) }), { code: 'stale', prepare: claimAs('ana', day(12)) }),
  ],
  readAuthor: [{ params: anaPath, prepare: claimAs() }],
  listBlocks: [
    { params: anaPath, query: { limit: '1' }, prepare: after(claimAs(), publish(node, row)) },
    { code: 'released', params: anaPath, prepare: after(claimAs(), leave) },
  ],
  listReleases: [
    { params: anaPath, query: { limit: '1' }, prepare: after(claimAs(), publish(node), released) },
    { code: 'released', params: anaPath, prepare: after(claimAs(), leave) },
  ],
  listTakedowns: [
    { params: anaPath, prepare: after(claimAs(), publish(node)), order: down },
    { params: anaPath, prepare: claimAs() },
  ],
  readRelease: releaseReads,
  leave: [
    leaving(release, { prepare: claimAs() }),
    leaving({ ...release, release: { ...release.release, v: 2 } }, { code: 'unknown-version' }),
    ...badlySigned(release).map(([code, body]) => leaving(body, { code })),
    leaving(release, { code: 'removed', prepare: after(claimAs(), remove(anaDesktop)) }),
    leaving(forcedRelease(beaLaptop), { code: 'wrong-author' }),
    { code: 'address-mismatch', params: { author: bea.key }, body: release },
    leaving(releaseOf({ domain: 'other.example' }), { code: 'wrong-domain' }),
    leaving(releaseOf({ at: AT + 10 * MINUTE }), { code: 'ahead-of-clock' }),
    leaving(releaseOf({ at: day(9) }), { code: 'stale', prepare: claimAs() }),
  ],
  writeBlocks: [
    writing(
      { publish: [node, row], unpublish: [tombstoneOf('other')], releases: [nodeReleaseOf('node')], profile: cardOf('Ana Lima') },
      { prepare: claimAs() },
    ),
    writing({ publish: [{ ...node, block: { ...node.block, v: 2 } }] }, { code: 'unknown-version' }),
    ...badlySigned(node).map(([code, signed]) => writing({ publish: [signed] }, { code })),
    writing({ publish: [node] }, { code: 'removed', prepare: after(claimAs(), remove(anaDesktop)) }),
    writing({ publish: [forcedBlockOf('node', { author: bookshops, by: beaLaptop })] }, { code: 'no-grant' }),
    writing({ publish: [forcedBlockOf('node', { author: bookshops, by: beaLaptop, grant: strangersGrant })] }, { code: 'bad-grant' }),
    writing({ publish: [blockOf('node', { at: AT + 10 * MINUTE })] }, { code: 'ahead-of-clock' }),
    writing({ publish: [node] }, { code: 'not-registered' }),
    writing({ publish: [node, row] }, { code: 'over-quota', orders: [{ do: 'set', rule: 'blocks_per_author', value: 1 }], prepare: claimAs() }),
    writing({ publish: [blockOf('node', { at: day(11) })] }, { code: 'stale', prepare: after(claimAs(), publish(node)) }),
    writing({ publish: [blockOf('node', { content: 'Another list' })] }, { code: 'conflict', prepare: after(claimAs(), publish(node)) }),
    writing({ publish: [blockOf('node', { at: day(14) })] }, { code: 'taken-down', prepare: after(claimAs(), publish(node)), order: down }),
    // Codes every route can answer, each once.
    writing({}, { code: 'malformed' }),
    writing({ publish: [node] }, { code: 'too-large', env: { ALEPH_MAX_REQUEST_BYTES: '100' } }),
    writing(undefined, { code: 'method-not-allowed', raw: { method: 'DELETE' } }),
    writing(undefined, { code: 'unsupported-media-type', raw: { type: 'text/plain', body: '{}' } }),
  ],
  readBlock: [...blockReads, { code: 'not-found', params: nodePath, prepare: claimAs() }],
  readTree: blockReads,
  readDevices: [{ params: { person: ana.key }, prepare: claimAs() }],
  readRemoval: [{ params: laptopPath, prepare: after(claimAs(), remove(anaLaptop)) }],
  removeDevice: [
    { params: laptopPath, body: laptopRemoval, prepare: claimAs() },
    { code: 'bad-statement', params: laptopPath, body: tampered(laptopRemoval) },
    { code: 'address-mismatch', params: { person: ana.key, device: anaDesktop.key }, body: laptopRemoval },
    { code: 'ahead-of-clock', params: laptopPath, body: removalOf(anaLaptop, AT + 10 * MINUTE) },
    { code: 'not-registered', params: laptopPath, body: laptopRemoval },
    {
      code: 'over-quota',
      params: { person: ana.key, device: anaDesktop.key },
      body: removalOf(anaDesktop, day(11)),
      env: { ALEPH_MAX_REMOVALS_PER_PERSON: '1' },
      prepare: after(claimAs(), remove(anaLaptop)),
    },
  ],
  leaveInvitation: [
    inviting(invitation),
    { code: 'address-mismatch', params: { ...invited, room: cai.key }, body: invitation, prepare: claimAs() },
    ...badlySigned(invitation).map(([code, body]) => inviting(body, { code })),
    {
      code: 'removed',
      params: addressOf(invitationOf({ to: bea, by: anaLaptop })),
      body: invitationOf({ to: bea, by: anaLaptop }),
      orders: [{ do: 'set', rule: 'handles', value: 'open' }],
      prepare: after(claimAs(), claimBea, remove(anaLaptop)),
    },
    { code: 'wrong-person', params: addressOf(asCai), body: asCai, prepare: claimAs() },
    inviting(invitationOf({ at: AT + 10 * MINUTE }), { code: 'ahead-of-clock' }),
    inviting(invitation, { code: 'barred', orders: [{ do: 'list', list: 'barred', subject: bea.key }] }),
    inviting(invitation, { code: 'not-registered', prepare: after() }),
    inviting(invitationOf({ at: day(11) }), { code: 'stale', prepare: after(claimAs(), invite()) }),
    inviting(invitationOf({ title: 'Another list' }), { code: 'conflict', prepare: after(claimAs(), invite()) }),
    inviting(invitation, { code: 'inbox-full', env: { ALEPH_MAX_INVITATIONS_PER_INBOX: '1' }, prepare: after(claimAs(), invite(otherRoom)) }),
    inviting(invitation, { code: 'over-quota', env: { ALEPH_MAX_INVITATIONS_PER_SENDER: '1' }, prepare: after(claimAs(), invite(otherRoom)) }),
  ],
  readInbox: requestCases(
    reading,
    (how) => readOf(how),
    (body) => (client) => done(client.readInbox({ params: anasInbox, body })),
  ),
  waitInbox: [
    ...requestCases(
      waiting,
      (how) => readOf(how),
      (body) => (client) => done(client.waitInbox({ params: anasInbox, body })),
    ),
    waiting(readOf(), { code: 'over-quota', query: { after: '0' }, env: { ALEPH_INBOX_WAITS_PER_PERSON: '1' }, prepare: after(claimAs(), holdOne) }),
  ],
  readLink: [
    { params: linkPath, prepare: after(claimAs(), keepLink()) },
    { params: linkPath, prepare: after(claimAs(), keepLink(linkedRelease)) },
    { code: 'not-found', params: linkPath, prepare: claimAs() },
    { code: 'taken-down', params: linkPath, prepare: after(claimAs(), keepLink()), order: downLinked },
  ],
  readLinkRelease: [
    { params: linkPath, prepare: after(claimAs(), keepLink(linkedRelease)) },
    { code: 'not-found', params: linkPath, prepare: after(claimAs(), keepLink()) },
    { code: 'taken-down', params: linkPath, prepare: after(claimAs(), keepLink(linkedRelease)), order: downLinked },
  ],
  keepLink: [
    keeping(linked),
    keeping(linkedRelease),
    keeping(keepOf(answerOf('nothing'))),
    keeping({ ...linked, keep: { ...linked.keep, v: 2 } }, { code: 'unknown-version' }),
    ...badlySigned(linked).map(([code, body]) => keeping(body, { code })),
    keeping({ ...linked, answer: tampered(linked.answer) }, { code: 'bad-signature' }),
    keeping(linked, { code: 'removed', prepare: after(claimAs(), remove(anaDesktop)) }),
    keeping(keepOf(linked.answer, { by: beaLaptop, over: {} }), { code: 'wrong-person' }),
    keeping(linked, { code: 'address-mismatch', params: { ...linkPath, node: 'node' } }),
    keeping(keepOf(linked.answer, { domain: 'other.example' }), { code: 'wrong-domain' }),
    keeping(keepOf(answerOf({ live: freshKey() }, { at: AT + 10 * MINUTE })), { code: 'ahead-of-clock' }),
    keeping(linked, { code: 'not-registered', prepare: after() }),
    keeping(keepOf(answerOf({ live: freshKey() }, { turn: 3 })), { code: 'taken-down', prepare: after(claimAs(), keepLink()), order: downLinked }),
    keeping(keepOf(answerOf({ live: freshKey() }, { turn: 1 })), { code: 'stale', prepare: after(claimAs(), keepLink()) }),
    keeping(linkedRelease, { code: 'over-quota', orders: [{ do: 'set', rule: 'bytes_per_author', value: 2000 }] }),
  ],
  deleteInvitation: requestCases(
    deleting,
    (how) => deleteOf(invitation, how),
    (body) => (client) => done(client.deleteInvitation({ params: invited, body })),
  ),
  claimInstance: [...operatorCases((code, how) => operatorClaimOf(code, how), after()), { code: 'wrong-code', body: operatorClaimOf('0'.repeat(32)) }],
  orderInstance: [
    ...operatorCases((_code, how) => orderOf({ do: 'read' }, how), claimInstance),
    { code: 'not-operator', body: orderOf({ do: 'read' }, { person: cai, by: caiLaptop }), prepare: claimInstance },
    { code: 'replayed', body: readRules, prepare: after(claimInstance, (client) => done(client.orderInstance({ body: readRules }))) },
    { code: 'conflict', body: orderOf({ do: 'free-name', name: 'ana' }), prepare: after(claimInstance, claimAs(), publish(node)) },
  ],
}

/** The address of a route as the document writes it, with each name and query member filled in. */
function urlOf(origin: string, path: string, { params = {}, query = {} }: Request): string {
  const url = new URL(
    path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(params[name] ?? '')),
    origin,
  )
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
  return url.href
}

interface Sent {
  url: string
  method: string
  body: string | undefined
}

/** What the typed client sends for a request, and what it makes of this answer to it. */
async function throughClient(origin: string, name: RouteName, request: Request, status: number, text: string) {
  const sent: Sent[] = []
  const client = instanceClient({
    origin,
    fetch: (url, init) => {
      sent.push({ url: url as string, method: init?.method ?? '', body: init?.body as string | undefined })
      return Promise.resolve(new Response(text, { status }))
    },
  })
  const call = client[name] as (input: Request) => Promise<{ ok: boolean; code?: string }>
  const result = await call(request)
  return { sent, code: result.ok ? undefined : result.code }
}

/** One case, on an instance of its own. */
async function run(name: RouteName, { code, env, orders, prepare, order, raw, coded, ...unsigned }: ContractCase): Promise<void> {
  const instance = await startTestInstance(env, orders, { onDisk: order !== undefined })
  try {
    await prepare?.(instance.client, instance)
    if (order !== undefined) instance.order(...order)
    const request = coded === undefined ? unsigned : { ...unsigned, body: coded(instance.code()) }
    const { path, method, operation } = operationOf(name)
    const url = urlOf(instance.origin, path, request)
    const body = raw?.body ?? (request.body === undefined ? undefined : JSON.stringify(request.body))
    const headers: Record<string, string> = body === undefined ? {} : { 'content-type': raw?.type ?? 'application/json' }
    const response = await fetch(url, { method: raw?.method ?? method, headers, ...(body === undefined ? {} : { body }) })
    const text = await response.text()
    const answer = JSON.parse(text) as { error?: { code: string } }

    const status = code === undefined ? '200' : statusesOf(operation).get(code)
    expect([String(response.status), answer.error?.code], text).toEqual([status, code])
    const refusal = operation.responses[String(response.status)]
    if (refusal === undefined) throw new Error(`The document gives ${name} no status ${response.status}.`)
    fits(refusal.content['application/json'].schema, answer)
    // A body the instance accepts is one the document allows.
    if (code === undefined && operation.requestBody !== undefined) fits(operation.requestBody.content['application/json'].schema, request.body)
    if (name === 'readBlock' && code === undefined) expect(checkSignedBlock(answer, { removals: [] }).ok).toBe(true)

    if (raw === undefined) {
      const replayed = await throughClient(instance.origin, name, request, response.status, text)
      expect(replayed).toEqual({ sent: [{ url, method, body }], code })
    }
  } finally {
    await instance.close()
  }
}

const ROUTE_NAMES = Object.keys(CASES) as RouteName[]

/** The two codes of the instance's own faults, which only a handler that throws makes. */
const THROWN: Array<[InstanceErrorCode, Error]> = [
  ['internal', new Error('the disk is full')],
  ['unavailable', Object.assign(new Error('database is locked'), { errcode: 5 })],
]

describe.each(ROUTE_NAMES)('the contract of %s', (name) => {
  it.each(CASES[name].map((one, index) => ({ one, label: `${index + 1}: ${one.code ?? 'success'}` })))('$label', async ({ one }) => {
    await expect(run(name, one)).resolves.toBeUndefined()
  })
})

describe('the two codes of a fault on the instance’s side', () => {
  let server: Server
  let origin = ''
  let thrown = new Error('nothing has been thrown yet')

  beforeAll(async () => {
    const failing = Object.keys(INSTANCE_ROUTES).map((name) => [name, () => Promise.reject(thrown)] as const)
    const handlers = Object.assign({} as Handlers, Object.fromEntries(failing))
    server = createServer(makeRequestHandler(handlers, () => null, { requestBytes: 1000, log: () => {} }))
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => {
    server.close()
    server.closeAllConnections()
  })

  it.each(THROWN)('answers `%s` as the document and the client have it', async (code, error) => {
    thrown = error
    const { path, operation } = operationOf('health')
    const response = await fetch(`${origin}${path}`)
    const text = await response.text()
    expect(String(response.status)).toBe(statusesOf(operation).get(code))
    fits(operation.responses[String(response.status)]?.content['application/json'].schema ?? {}, JSON.parse(text))
    expect((await throughClient(origin, 'health', {}, response.status, text)).code).toBe(code)
  })
})

describe('what the cases cover', () => {
  it('a success and each code of every route, and each code every route can answer', () => {
    const missing = ROUTE_NAMES.flatMap((name) => {
      const covered = new Set(CASES[name].map((one) => one.code))
      const { errors }: RouteSpec = INSTANCE_ROUTES[name]
      return [undefined, ...errors].filter((code) => !covered.has(code)).map((code) => `${name}: ${code ?? 'success'}`)
    })
    const answered = new Set([...Object.values(CASES).flatMap((cases) => cases.map((one) => one.code)), ...THROWN.map(([code]) => code)])
    expect([...missing, ...COMMON_ERRORS.filter((code) => !answered.has(code))]).toEqual([])
  })

  it('the codes the document lists for a route are those of the table and those every route can answer', () => {
    for (const name of ROUTE_NAMES) {
      const listed = [...statusesOf(operationOf(name).operation).keys()].sort()
      expect([name, listed]).toEqual([name, [...new Set<string>([...COMMON_ERRORS, ...INSTANCE_ROUTES[name].errors])].sort()])
    }
  })

  it('the instance serves the committed document', async () => {
    const instance = await startTestInstance()
    const served = await instance.client.apiDocument({})
    await instance.close()
    expect(served.ok ? served.value : served.code).toEqual(document)
  })
})

/** A signed document whose signature was changed, and the read that shows nothing of it was stored. */
interface Tampering {
  prepare: Step
  send: (client: InstanceClient, instance: TestInstance) => Promise<{ ok: boolean; code?: string }>
  read: (client: InstanceClient) => Promise<unknown>
}

/** Ana's inbox, read with a request of its own each time. */
const readAnasInbox = (client: InstanceClient) => client.readInbox({ params: anasInbox, body: readOf() })

/** For each route that writes, and the two that read with a signed request, the ways a changed signature can reach it. */
const TAMPERED: Record<string, Tampering[]> = {
  claimHandle: [
    {
      prepare: after(),
      send: (client) => client.claimHandle({ params: named, body: tampered(claimAna) }),
      read: (client) => client.resolveHandle({ params: named }),
    },
  ],
  leave: [
    {
      prepare: after(claimAs(), publish(node)),
      send: (client) => client.leave({ params: anaPath, body: tampered(release) }),
      read: async (client) => [await client.readAuthor({ params: anaPath }), await client.readBlock({ params: nodePath })],
    },
  ],
  writeBlocks: [
    {
      prepare: claimAs(),
      send: (client) => client.writeBlocks({ body: { publish: [tampered(node)] } }),
      read: (client) => client.readBlock({ params: nodePath }),
    },
    {
      prepare: after(claimAs(), publish(node)),
      send: (client) => client.writeBlocks({ body: { unpublish: [tampered(tombstoneOf('node', { at: day(14) }))] } }),
      read: (client) => client.readBlock({ params: nodePath }),
    },
    {
      prepare: after(claimAs(), publish(node)),
      send: (client) => client.writeBlocks({ body: { releases: [tampered(nodeReleaseOf('node'))] } }),
      read: (client) => client.readRelease({ params: nodePath }),
    },
    {
      prepare: claimAs(),
      send: (client) => client.writeBlocks({ body: { profile: tampered(cardOf('Ana Lima')) } }),
      read: (client) => client.readAuthor({ params: anaPath }),
    },
  ],
  removeDevice: [
    {
      prepare: claimAs(),
      send: (client) => client.removeDevice({ params: laptopPath, body: tampered(laptopRemoval) }),
      read: (client) => client.readRemoval({ params: laptopPath }),
    },
  ],
  leaveInvitation: [
    {
      prepare: claimAs(),
      send: (client) => client.leaveInvitation({ params: invited, body: tampered(invitation) }),
      read: readAnasInbox,
    },
  ],
  readInbox: [
    {
      prepare: after(claimAs(), invite()),
      send: (client) => client.readInbox({ params: anasInbox, body: tampered(readOf()) }),
      read: readAnasInbox,
    },
  ],
  waitInbox: [
    {
      prepare: after(claimAs(), invite()),
      send: (client) => client.waitInbox({ params: anasInbox, body: tampered(readOf()) }),
      read: readAnasInbox,
    },
  ],
  keepLink: [
    {
      prepare: claimAs(),
      send: (client) => client.keepLink({ params: linkPath, body: tampered(keepOf(answerOf({ live: freshKey() }))) }),
      read: (client) => client.readLink({ params: linkPath }),
    },
  ],
  deleteInvitation: [
    {
      prepare: after(claimAs(), invite()),
      send: (client) => client.deleteInvitation({ params: invited, body: tampered(deleteOf(invitation)) }),
      read: readAnasInbox,
    },
  ],
  claimInstance: [
    {
      prepare: after(),
      send: (client, instance) => client.claimInstance({ body: tampered(operatorClaimOf(instance.code())) }),
      read: (client) => client.orderInstance({ body: orderOf({ do: 'read' }) }),
    },
  ],
  orderInstance: [
    {
      prepare: claimInstance,
      send: (client) => client.orderInstance({ body: tampered(orderOf({ do: 'set', rule: 'handles', value: 'open' })) }),
      read: (client) => client.orderInstance({ body: orderOf({ do: 'read' }) }),
    },
  ],
}

describe('a request with a signature that was changed', () => {
  it('has a case for every route that writes', () => {
    const writes = Object.values(document.paths).flatMap((methods) =>
      Object.entries(methods).flatMap(([method, { operationId }]) => (method === 'post' || method === 'put' ? [operationId] : [])),
    )
    expect(Object.keys(TAMPERED).sort()).toEqual(writes.sort())
  })

  const each = Object.entries(TAMPERED).flatMap(([name, cases]) => cases.map((one, index) => ({ ...one, label: `${name} ${index + 1}` })))

  it.each(each)('is refused by $label and stores nothing', async ({ prepare, send, read }) => {
    const instance = await startTestInstance()
    try {
      await prepare(instance.client, instance)
      const before = await read(instance.client)
      const refused = await send(instance.client, instance)
      expect([refused.ok, ['bad-signature', 'bad-statement'].includes(refused.code ?? '')]).toEqual([false, true])
      expect(await read(instance.client)).toEqual(before)
    } finally {
      await instance.close()
    }
  })
})
