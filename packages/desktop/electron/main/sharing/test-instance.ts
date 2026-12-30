// The instances of the sharing tests, in the test's process: who a handle
// names, what someone is called, which computers they have, and an inbox for
// each person (docs/formats/instance-api.md, The inbox). One `fetch` answers
// for every domain the test's people are on, by the host of the address asked.
//
// The inbox keeps the rules a sender and a reader depend on: an invitation and
// each request pass the checks of `@aleph/identity`, a request is answered
// once, the person's delete leaves the address taken (a tombstone), and the
// sender's delete takes everything. It counts as the real instance does when a
// test gives it limits: an address its person deleted takes no place in the
// inbox and keeps its place in the sender's count. The clock is the real
// instance's own tests' to hold (`packages/api`).

import { checkInboxDelete, checkInboxInvitation, checkInboxRead, makeProfile, signHandleClaim, signProfile } from '@aleph/identity'
import type { DeviceStatement, InboxDeleteRequest, InboxInvitation, InboxReadRequest, InboxRequestCheck, NetworkRequest, PublicKeyHex } from '@aleph/shared'
import type { Device, Key } from '../../../../relay/src/test-support/parties.js'
import { TEST_INSTANCE, until, type Member } from './test-support.js'

/** Someone who holds a handle on one of the test's instances. */
export interface TestHandle {
  handle: string
  person: Key
  /** The computer that claimed the handle. */
  device: Device
  /** The name on their card there; null for someone who gave none. */
  name: string | null
  /** The instance they are on, when it isn't the test's first. */
  domain?: string
  /** Their other computers the instance lists. */
  devices?: Device[]
}

/** One address of an inbox: the invitation there, or null once its person deleted it, and when it was signed. */
interface Held {
  person: PublicKeyHex
  from: PublicKeyHex
  room: PublicKeyHex
  sentAt: string
  invitation: InboxInvitation | null
}

export interface TestInstance {
  fetch: typeof fetch
  /** The path of each request, in order. */
  asked: string[]
  /** While true, no instance answers: every request fails as one out of reach does. */
  away: boolean
  /** The invitations in `person`'s inbox now. */
  inbox: (person: PublicKeyHex) => InboxInvitation[]
  /** The addresses in `person`'s inbox whose invitation they deleted, which still hold their sender's place. */
  deleted: (person: PublicKeyHex) => number
  /** The places `sender` holds in the instances' inboxes: an invitation each, and each address whose person deleted theirs. */
  places: (sender: PublicKeyHex) => number
  /** How many requests asked for `path`'s ending, as `/inbox/read`. */
  count: (ending: string) => number
}

const answer = (status: number, body: unknown): Response => Response.json(body, { status })
const refuse = (status: number, code: string): Response => answer(status, { error: { code, message: 'The test instance refuses this.' } })
const AT = Date.parse('2026-12-21T09:00:00Z')

/** What an instance answers about `one`: their claim of the handle on `domain`, and their card. */
function heldOf(one: TestHandle, domain: string) {
  const { device, person, name } = one
  const claim = signHandleClaim({ name: one.handle, domain, author: person.key, claimedAt: AT }, device.seed, device.proof)
  const profile = name === null ? {} : { profile: signProfile(makeProfile({ author: person.key, name, issuedAt: AT }), device.seed, device.proof) }
  return { author: person.key, claim, ...profile }
}

/** The inboxes of the test's instances, and the requests they answered. */
class Inboxes {
  readonly held: Held[] = []
  private readonly answered = new Set<string>()
  /** The computers that read their person's inbox, which an instance lists from then on. */
  readonly readers = new Map<PublicKeyHex, DeviceStatement[]>()

  constructor(
    private readonly on: (domain: string) => TestHandle[],
    private readonly limits: InboxLimits | undefined,
  ) {}

  private at(person: string, from: string, room: string): Held | undefined {
    return this.held.find((one) => one.person === person && one.from === from && one.room === room)
  }

  private registered(domain: string, person: string): boolean {
    return this.on(domain).some((one) => one.person.key === person)
  }

  leave(domain: string, person: string, from: string, room: string, body: unknown): Response {
    if (!this.registered(domain, person)) return refuse(404, 'not-registered')
    const signed = body as InboxInvitation
    const check = checkInboxInvitation(signed, person, { removals: [] })
    if (!check.ok) return refuse(422, check.reason === 'wrong-inbox' ? 'address-mismatch' : check.reason)
    if (check.from !== from || check.room !== room) return refuse(422, 'address-mismatch')
    const sentAt = signed.invitation.sent_at
    const had = this.at(person, from, room)
    if (had !== undefined && sentAt < had.sentAt) return refuse(409, 'stale')
    if (had?.sentAt === sentAt) return answer(200, { result: 'unchanged' })
    const full = this.full(person, from, had)
    if (full !== null) return refuse(403, full)
    if (had !== undefined) this.held.splice(this.held.indexOf(had), 1)
    this.held.push({ person, from, room, sentAt, invitation: signed })
    return answer(200, { result: 'stored' })
  }

  /** Why a request about an inbox is refused, or null: its check, its instance, its inbox's person, and a second sending. */
  private refusal(domain: string, check: InboxRequestCheck, named: { domain: string; person: string }, person: string): Response | null {
    if (!check.ok) return refuse(422, check.reason)
    if (named.domain !== domain) return refuse(422, 'wrong-domain')
    if (named.person !== person) return refuse(422, 'address-mismatch')
    if (!this.registered(domain, person)) return refuse(404, 'not-registered')
    if (this.answered.has(check.fingerprint)) return refuse(409, 'replayed')
    this.answered.add(check.fingerprint)
    return null
  }

  /**
   * Why a later invitation finds no place, or null. One that takes a live one's place raises neither count. Any
   * other is new to the inbox, and to the sender unless it takes the address of one its person deleted.
   */
  private full(person: string, from: string, had: Held | undefined): 'inbox-full' | 'over-quota' | null {
    if (this.limits === undefined || (had !== undefined && had.invitation !== null)) return null
    if (this.of(person).length >= this.limits.inbox) return 'inbox-full'
    return had === undefined && this.places(from) >= this.limits.sender ? 'over-quota' : null
  }

  places(sender: string): number {
    return this.held.filter((one) => one.from === sender).length
  }

  /** The invitations in `person`'s inbox now. */
  of(person: string): InboxInvitation[] {
    return this.held.flatMap((one) => (one.person === person && one.invitation !== null ? [one.invitation] : []))
  }

  read(domain: string, person: string, body: unknown): Response {
    const check = checkInboxRead(body, { removals: [] })
    if (!check.ok) return refuse(422, check.reason)
    const { read: named, signer } = body as InboxReadRequest
    const refused = this.refusal(domain, check, named, person)
    if (refused !== null) return refused
    const noted = this.readers.get(person) ?? []
    if (!noted.some((statement) => statement.subject === signer.statement.subject)) this.readers.set(person, [...noted, signer.statement])
    return answer(200, { invitations: this.of(person) })
  }

  remove(domain: string, person: string, from: string, room: string, body: unknown): Response {
    const check = checkInboxDelete(body, { removals: [] })
    if (!check.ok) return refuse(422, check.reason)
    const { delete: named } = body as InboxDeleteRequest
    const refused = this.refusal(domain, check, named, person)
    if (refused !== null) return refused
    if (named.from !== from || named.room !== room) return refuse(422, 'address-mismatch')
    const had = this.at(person, from, room)
    if (had?.sentAt !== named.sent_at) return answer(200, { result: 'unchanged' })
    // The sender's delete takes everything; the person's leaves the address taken.
    if (check.signer === named.from) this.held.splice(this.held.indexOf(had), 1)
    else if (had.invitation === null) return answer(200, { result: 'unchanged' })
    else had.invitation = null
    return answer(200, { result: 'deleted' })
  }
}

/** The most invitations an inbox takes, and the most places one sender holds, as an instance's `invitations_per_inbox` and `invitations_per_sender`. */
export interface InboxLimits {
  inbox: number
  sender: number
}

/** Instances that answer from `people` as it stands at each question, and take any number of invitations unless given `limits`. */
export function testInstance(people: TestHandle[], limits?: InboxLimits): TestInstance {
  const asked: string[] = []
  const on = (domain: string): TestHandle[] => people.filter((one) => (one.domain ?? TEST_INSTANCE) === domain)
  const inboxes = new Inboxes(on, limits)

  function devices(domain: string, person: string): Response {
    const one = on(domain).find((known) => known.person.key === person)
    if (one === undefined) return refuse(404, 'not-found')
    const listed = [one.device, ...(one.devices ?? [])].map((device) => device.proof.statement)
    const read = (inboxes.readers.get(person) ?? []).filter((statement) => !listed.some((known) => known.subject === statement.subject))
    return answer(200, { person, statements: [...listed, ...read], removals: [] })
  }

  function named(domain: string, handle: string | undefined, author: string | undefined): Response {
    const one = on(domain).find((known) => known.handle === handle || known.person.key === author)
    if (one === undefined) return refuse(404, 'not-found')
    const about = heldOf(one, domain)
    return answer(200, handle === undefined ? { ...about, name: one.handle, blocks: 0 } : { ...about, name: handle, domain, current: one.handle })
  }

  function route(host: string, pathname: string, body: unknown): Response {
    const inbox = /^\/v1\/people\/([0-9a-f]{64})\/inbox\/(read|([0-9a-f]{64})\/([0-9a-f]{64})(\/delete)?)$/u.exec(pathname)
    if (inbox !== null) {
      const [, person = '', what, from = '', room = '', deletes] = inbox
      if (what === 'read') return inboxes.read(host, person, body)
      return deletes === undefined ? inboxes.leave(host, person, from, room, body) : inboxes.remove(host, person, from, room, body)
    }
    const [, person] = /^\/v1\/people\/([0-9a-f]{64})\/devices$/u.exec(pathname) ?? []
    if (person !== undefined) return devices(host, person)
    const [, handle] = /^\/v1\/handles\/(.+)$/u.exec(pathname) ?? []
    const [, author] = /^\/v1\/authors\/(.+)$/u.exec(pathname) ?? []
    return named(host, handle, author)
  }

  const instance: TestInstance = {
    asked,
    away: false,
    inbox: (person) => inboxes.of(person),
    deleted: (person) => inboxes.held.filter((one) => one.person === person && one.invitation === null).length,
    places: (sender) => inboxes.places(sender),
    count: (ending) => asked.filter((path) => path.endsWith(ending)).length,
    fetch(input, init) {
      const { host, pathname } = new URL(input instanceof Request ? input.url : input)
      asked.push(pathname)
      if (instance.away) return Promise.reject(new TypeError('the instance is away'))
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      return Promise.resolve(route(host, pathname, body))
    },
  }
  return instance
}

/** What `one` shows as shared with them after one more read of their inbox, and after everything they owe an instance was tried. */
export async function readInbox(one: Member): Promise<NetworkRequest[]> {
  await one.service.inbox()
  return (await one.service.state()).requests
}

/** The first of the `count` nodes that wait for `one`'s word, once their inbox holds that many. */
export async function requestAt(one: Member, count = 1): Promise<NetworkRequest> {
  await until(`the inbox holds ${count}`, async () => (await readInbox(one)).length === count)
  const [request] = (await one.service.state()).requests
  if (request === undefined) throw new Error('no request')
  return request
}

/** `one`'s yes to `request`. */
export const acceptRequest = (one: Member, { room, from }: NetworkRequest) => one.service.network({ do: 'accept', room, from: from.person })
