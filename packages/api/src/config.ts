// The instance's configuration (the N3 plan's section 4.11): every variable read once and
// checked, so that an instance which starts is one its operator set up. A variable set to
// nothing counts as not set. `index.ts` passes `process.env` to it.

import { relayConfigOf, type RelayConfig } from '@aleph/relay'
import {
  DOMAIN,
  INBOX_WAIT_SECONDS,
  INBOX_WAITS_PER_PERSON,
  MAX_INVITATION_BYTES,
  MAX_INVITATIONS_PER_INBOX,
  MAX_INVITATIONS_PER_SENDER,
  MAX_ITEMS_PER_WRITE,
  MAX_NAMES_PER_AUTHOR,
  MAX_REMOVALS_PER_PERSON,
  MOST_INBOX_WAIT_SECONDS,
  MOST_INBOX_WAITS_PER_PERSON,
  MOST_INVITATIONS_PER_INBOX,
} from '@aleph/shared'
import type { FixedSettings, InstanceSettings } from './services/settings.js'

export interface InstanceConfig {
  port: number
  /** The interface to listen on. */
  host: string
  /** The address people reach the instance at, such as `https://aleph.example`. */
  publicOrigin: string
  /** The folder that holds `instance.db`. */
  dataDir: string
  /** Where the source of the running code is offered (AGPL-3.0, section 13). */
  sourceUrl: string
  settings: FixedSettings
  /** The relay of shared nodes the instance runs at `/v1/relay` when `ALEPH_RELAY` is `on`, with its rules; null when it is `off`. */
  relay: RelayConfig | null
}

type Env = Readonly<Record<string, string | undefined>>

const RESERVED_NAMES =
  'abuse,admin,administrator,aleph,help,hostmaster,info,instance,moderator,official,postmaster,root,security,staff,support,system,webmaster'

/** The hosts an instance may be reached at over plain `http`, which is a developer's own machine. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

const listOf = (text: string): string[] =>
  text
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')

/** What one reading of the environment gathers: a sentence for each variable that is wrong. */
function reader(env: Env) {
  const problems: string[] = []
  const read = (name: string): string | undefined => (env[name] === '' ? undefined : env[name])
  return {
    problems,
    read,
    required(name: string): string {
      const value = read(name)
      if (value === undefined) problems.push(`${name} isn't set.`)
      return value ?? ''
    },
    /** A whole number from `least` to `most`, or `fallback` when the variable isn't set. */
    number(name: string, fallback: number, least: number, most: number): number {
      const text = read(name)
      if (text === undefined) return fallback
      const value = Number(text)
      if (/^\d+$/.test(text) && value >= least && value <= most) return value
      problems.push(`${name} must be a whole number from ${least} to ${most}.`)
      return fallback
    },
  }
}

type Reader = ReturnType<typeof reader>

/** The origin and the domain of `ALEPH_PUBLIC_ORIGIN`, both empty when it is refused. */
function originOf(of: Reader): { publicOrigin: string; domain: string } {
  const refused = { publicOrigin: '', domain: '' }
  const text = of.required('ALEPH_PUBLIC_ORIGIN')
  if (text === '') return refused
  const url = URL.canParse(text) ? new URL(text) : null
  const bare = url !== null && url.pathname === '/' && url.search === '' && url.hash === '' && url.username === '' && url.password === ''
  // `DOMAIN` is what a claim of a name is held to, so no name could ever be claimed for another host.
  if (url === null || !bare || (url.protocol !== 'https:' && url.protocol !== 'http:') || !DOMAIN.test(url.host)) {
    of.problems.push('ALEPH_PUBLIC_ORIGIN must be a scheme and a host with no path, such as https://aleph.example.')
    return refused
  }
  if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) {
    of.problems.push('ALEPH_PUBLIC_ORIGIN must be https, unless its host is localhost or 127.0.0.1.')
    return refused
  }
  return { publicOrigin: url.origin, domain: url.host }
}

/** The variables whose settings the operator now changes while the instance runs (`services/rules.ts`), each with the order that sets it. */
const MOVED: Readonly<Record<string, string>> = {
  ALEPH_REGISTRATION: 'set handles',
  ALEPH_REGISTRATION_KEYS: 'list handles',
  ALEPH_BARRED_KEYS: 'list barred',
  ALEPH_RELAY_OPEN: 'set rooms',
  ALEPH_RELAY_KEYS: 'list rooms',
  ALEPH_RELAY_MAX_ROOMS: 'set rooms_per_person',
  ALEPH_MAX_BLOCKS_PER_AUTHOR: 'set blocks_per_author',
  ALEPH_MAX_BYTES_PER_AUTHOR: 'set bytes_per_author',
}

/** A sentence for each variable of `env` that no longer does anything, which an instance that serves refuses to start with. */
export const movedProblems = (env: Env): string[] =>
  Object.entries(MOVED)
    .filter(([name]) => env[name] !== undefined && env[name] !== '')
    .map(([name, order]) => `${name} does nothing here any more. Give its value with the order ${order}, then take it out.`)

function limitsOf(of: Reader): FixedSettings['limits'] {
  const limit = (name: string, fallback: number, most = Number.MAX_SAFE_INTEGER): number => of.number(name, fallback, 1, most)
  return {
    block_bytes: limit('ALEPH_MAX_BLOCK_BYTES', 1_048_576),
    request_bytes: limit('ALEPH_MAX_REQUEST_BYTES', 8_388_608),
    names_per_author: limit('ALEPH_MAX_NAMES_PER_AUTHOR', MAX_NAMES_PER_AUTHOR),
    // The schema of a write holds each of its lists to this many, so a higher setting would promise more than a write can carry.
    items_per_write: limit('ALEPH_MAX_ITEMS_PER_WRITE', MAX_ITEMS_PER_WRITE, MAX_ITEMS_PER_WRITE),
    removals_per_person: limit('ALEPH_MAX_REMOVALS_PER_PERSON', MAX_REMOVALS_PER_PERSON),
    invitation_bytes: limit('ALEPH_MAX_INVITATION_BYTES', MAX_INVITATION_BYTES),
    // A read answers the whole inbox, so a higher setting would promise an answer too large to send.
    invitations_per_inbox: limit('ALEPH_MAX_INVITATIONS_PER_INBOX', MAX_INVITATIONS_PER_INBOX, MOST_INVITATIONS_PER_INBOX),
    invitations_per_sender: limit('ALEPH_MAX_INVITATIONS_PER_SENDER', MAX_INVITATIONS_PER_SENDER),
  }
}

/** The waits for a change in an inbox (docs/formats/instance-api.md, Waiting for a change). */
function waitsOf(of: Reader): InstanceSettings['waits'] {
  return {
    // A client gives a wait this long and a little more, so a longer one would be given up before it answers.
    seconds: of.number('ALEPH_INBOX_WAIT_SECONDS', INBOX_WAIT_SECONDS, 1, MOST_INBOX_WAIT_SECONDS),
    perPerson: of.number('ALEPH_INBOX_WAITS_PER_PERSON', INBOX_WAITS_PER_PERSON, 1, MOST_INBOX_WAITS_PER_PERSON),
  }
}

/** The relay's settings when `ALEPH_RELAY` is `on` (`@aleph/relay`'s variables, but for those the operator sets), null when it is `off`. */
function relayOf(of: Reader, env: Env, publicOrigin: string): RelayConfig | null {
  const relay = of.read('ALEPH_RELAY') ?? 'off'
  if (relay !== 'on' && relay !== 'off') of.problems.push('ALEPH_RELAY must be on or off.')
  if (relay !== 'on') return null
  const { config, problems } = relayConfigOf(env, publicOrigin)
  of.problems.push(...problems)
  return config
}

/** The configuration `env` gives, or one error that names every variable that is missing or wrong. */
export function readConfig(env: Env): InstanceConfig {
  const of = reader(env)
  const { publicOrigin, domain } = originOf(of)
  const dataDir = of.required('ALEPH_DATA_DIR')
  const sourceUrl = of.required('ALEPH_SOURCE_URL')
  const config: InstanceConfig = {
    port: of.number('PORT', 3001, 0, 65_535),
    host: of.read('HOST') ?? '127.0.0.1',
    publicOrigin,
    dataDir,
    sourceUrl,
    settings: { domain, reservedNames: listOf(of.read('ALEPH_RESERVED_NAMES') ?? RESERVED_NAMES), limits: limitsOf(of), waits: waitsOf(of) },
    relay: relayOf(of, env, publicOrigin),
  }
  if (of.problems.length > 0) throw new Error(`The instance can't start:\n${of.problems.join('\n')}`)
  return config
}
