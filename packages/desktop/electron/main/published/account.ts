// The person's account on an instance (the N4 plan's §4.7 and step 8): what
// an address answers and whether the person holds a handle there (`look`),
// the claim of a handle signed by this computer's device key (`claim`), and
// the domains this computer has used, in `<userData>/identity/instances.json`.
// The instance is the record of a handle (D9), so a second computer learns
// its person's handle from `look` and needs no set-up.

import { signHandleClaim } from '@aleph/identity'
import { DOMAIN, HANDLE_NAME, type ClaimAnswer, type InstanceInfo, type InstanceLook, type PublicKeyHex, type PublishingResult } from '@aleph/shared'
import { readJson, writeJson } from '../identity/store.js'
import type { PublishClient } from './client.js'
import { withKey, type DeviceKeyHolder } from './device-key.js'

const INSTANCES_FILE = 'instances.json'

/**
 * What the instance says of itself, `GET /v1/instance`. A `not-found` there
 * means the address is no instance. An answer the client's schema refuses is
 * read once more for its `protocol`: an integer above 1 is an instance that
 * speaks a later protocol (`newer-protocol`), and anything else is no instance.
 * Every other failure is the client's code as it stands.
 */
export async function infoOf(client: PublishClient): Promise<PublishingResult<InstanceInfo>> {
  const { domain } = client
  const info = await client.instance({})
  if (info.ok) return info
  if (info.code === 'not-found') return { ok: false, reason: 'not-an-instance', domain }
  if (info.code !== 'bad-answer') return { ok: false, reason: info.code, domain }
  const protocol = await client.protocol()
  return { ok: false, reason: protocol !== null && protocol > 1 ? 'newer-protocol' : 'not-an-instance', domain }
}

/**
 * The set-up's look at an instance for `person` (4.7): its registration and
 * limits, and the handle the person holds there. A `not-found` from
 * `readAuthor` is an instance that never registered the key, and an author
 * who left holds a release and no name: both answer `held: null`, so the
 * person claims a handle.
 */
export async function look(client: PublishClient, person: PublicKeyHex): Promise<PublishingResult<InstanceLook>> {
  const info = await infoOf(client)
  if (!info.ok) return info
  const author = await client.readAuthor({ params: { author: person } })
  if (!author.ok && author.code !== 'not-found') return { ok: false, reason: author.code, domain: client.domain }
  const held = author.ok ? (author.value.name ?? null) : null
  const { registration, limits } = info.value
  return { ok: true, value: { domain: client.domain, registration, held, limits } }
}

/**
 * Claims the handle `name` on the client's instance for the person this
 * computer's device vouches for, as of `at` (Unix milliseconds): N3's
 * `signHandleClaim` inside `withDeviceKey`, then `claimHandle`, sent once the
 * seed is wiped. A name N3's pattern refuses is never signed. The refusals are
 * the device key's and the instance's, `name-taken` and `registration-closed`
 * among them.
 */
export async function claim(client: PublishClient, identity: DeviceKeyHolder, name: string, at: number): Promise<PublishingResult<ClaimAnswer>> {
  const { domain } = client
  if (!HANDLE_NAME.test(name)) return { ok: false, reason: 'malformed', domain }
  const signed = await withKey(identity, (seed, signer) => signHandleClaim({ name, domain, author: signer.statement.issuer, claimedAt: at }, seed, signer))
  if (!signed.ok) return { ...signed, domain }
  const answer = await client.claimHandle({ params: { name }, body: signed.value })
  return answer.ok ? answer : { ok: false, reason: answer.code, domain }
}

/** An instance this computer knows its person to look after. */
interface OperatedBy {
  domain: string
  person: PublicKeyHex
}

const isDomain = (domain: unknown): domain is string => typeof domain === 'string' && DOMAIN.test(domain)

function isOperated(one: unknown): one is OperatedBy {
  const { domain, person } = (typeof one === 'object' && one !== null ? one : {}) as Partial<OperatedBy>
  return isDomain(domain) && typeof person === 'string'
}

/** What `instances.json` in the identity's folder `dir` holds: nothing when the file is missing or isn't one. */
function readInstances(dir: string): { domains: string[]; operated: OperatedBy[] } {
  const json = readJson(dir, INSTANCES_FILE)
  const { v, domains, operated } = (typeof json === 'object' && json !== null ? json : {}) as { v?: unknown; domains?: unknown; operated?: unknown }
  if (v !== 1 || !Array.isArray(domains)) return { domains: [], operated: [] }
  return {
    domains: [...new Set(domains.filter(isDomain))],
    operated: (Array.isArray(operated) ? operated : []).filter(isOperated),
  }
}

/** The domains this computer has used. */
export const readDomains = (dir: string): string[] => readInstances(dir).domains

/** Adds `domain` to `instances.json` once a handle is held there (4.7), or the instance is the person's own. A domain listed already is left as it is. */
export function addDomain(dir: string, domain: string): void {
  const { domains, operated } = readInstances(dir)
  if (domains.includes(domain)) return
  writeJson(dir, INSTANCES_FILE, { v: 1, domains: [...domains, domain], operated })
}

/** The instances `person` looks after, as this computer last learnt. */
export const readOperated = (dir: string, person: PublicKeyHex): string[] =>
  readInstances(dir)
    .operated.filter((one) => one.person === person)
    .map((one) => one.domain)

/** Notes that `person` looks after the instance of `domain`, or with null that nobody on this computer does. */
export function setOperated(dir: string, domain: string, person: PublicKeyHex | null): void {
  const { domains, operated } = readInstances(dir)
  const others = operated.filter((one) => one.domain !== domain)
  writeJson(dir, INSTANCES_FILE, { v: 1, domains, operated: person === null ? others : [...others, { domain, person }] })
}
