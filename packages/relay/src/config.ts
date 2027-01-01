// The relay's configuration (docs/plans/shared-node.md, SN1 step 4): every variable read once
// and checked, so that a relay which starts is one its operator set up. A variable set to
// nothing counts as not set. The instance reads the same variables when `ALEPH_RELAY` is `on`,
// and the relay alone reads its port, interface and folder as well (`readStandalone`).

import { isPublicKey } from '@aleph/identity'
import type { PublicKeyHex, RelayLimits } from '@aleph/shared'

type Env = Readonly<Record<string, string | undefined>>

export interface RelayConfig {
  /** Who may open a room: the owners in `keys` (`listed`), or anyone (`open`). An instance adds the keys that hold a name on it. */
  open: 'listed' | 'open'
  /** The person keys that may open rooms under `listed`. */
  keys: PublicKeyHex[]
  limits: RelayLimits
  /** How long each delivery waits, in milliseconds, to stand in for a network while measuring. 0 unless set. */
  delayMs: number
}

/** What the relay alone needs beside its rules: where it listens, where its folder is, and the address devices reach it at. */
export interface StandaloneConfig {
  relay: RelayConfig
  port: number
  host: string
  dataDir: string
  /** `ALEPH_PUBLIC_ORIGIN`, such as `https://relay.example`, or null for `http://localhost` and the port it listens on. */
  publicOrigin: string | null
}

const MIB = 1_048_576

/** The hosts a delay may be set for: a developer's own machine. */
const LOCAL = new Set(['localhost', '127.0.0.1'])

/** The value of `name`, or undefined when it is missing or empty. */
const valueOf = (env: Env, name: string): string | undefined => (env[name] === '' ? undefined : env[name])

/** Reads whole numbers from `env` into `problems`: one from `least` to `most` read from `name`, `fallback` when it isn't set. */
const numbersOf =
  (env: Env, problems: string[]) =>
  (name: string, fallback: number, least: number, most = Number.MAX_SAFE_INTEGER): number => {
    const text = valueOf(env, name)
    if (text === undefined) return fallback
    if (/^\d+$/.test(text) && Number(text) >= least && Number(text) <= most) return Number(text)
    problems.push(`${name} must be a whole number from ${least} to ${most}.`)
    return fallback
  }

/** Whether `origin` is reached on this machine, which a delay is held to. */
const isLocal = (origin: string): boolean => URL.canParse(origin) && LOCAL.has(new URL(origin).hostname)

/**
 * The relay's rules from `env`, and a sentence for each variable that is wrong. `origin` is
 * the address people reach the server at, which `ALEPH_RELAY_DELAY_MS` is refused for unless
 * it is `localhost` or `127.0.0.1`.
 */
export function relayConfigOf(env: Env, origin: string): { config: RelayConfig; problems: string[] } {
  const problems: string[] = []
  const wholeNumber = numbersOf(env, problems)
  const open = valueOf(env, 'ALEPH_RELAY_OPEN') ?? 'listed'
  if (open !== 'listed' && open !== 'open') problems.push('ALEPH_RELAY_OPEN must be listed or open.')
  const keys = (valueOf(env, 'ALEPH_RELAY_KEYS') ?? '')
    .split(',')
    .map((key) => key.trim())
    .filter((key) => key !== '')
  if (!keys.every(isPublicKey)) problems.push('ALEPH_RELAY_KEYS must hold keys of 64 lowercase hex characters, separated by commas.')
  // The limits a relay holds rooms and owners to unless its operator sets others.
  const limit = (name: string, fallback: number): number => wholeNumber(name, fallback, 1)
  const limits: RelayLimits = {
    record: limit('ALEPH_RELAY_MAX_RECORD_BYTES', MIB),
    checkpoint: limit('ALEPH_RELAY_MAX_CHECKPOINT_BYTES', 16 * MIB),
    room: limit('ALEPH_RELAY_MAX_ROOM_BYTES', 64 * MIB),
    members: limit('ALEPH_RELAY_MAX_MEMBERS', 64),
    joined: limit('ALEPH_RELAY_MAX_JOINED', 500),
    knocks: limit('ALEPH_RELAY_MAX_KNOCKS', 16),
    knock: limit('ALEPH_RELAY_MAX_KNOCK_BYTES', 4096),
    rooms: limit('ALEPH_RELAY_MAX_ROOMS', 100),
  }
  const delayMs = wholeNumber('ALEPH_RELAY_DELAY_MS', 0, 0, 10_000)
  if (delayMs > 0 && !isLocal(origin)) problems.push('ALEPH_RELAY_DELAY_MS is for measuring on this machine, so it needs an address on localhost or 127.0.0.1.')
  return { config: { open: open === 'open' ? 'open' : 'listed', keys, limits, delayMs }, problems }
}

/** The address of a server reached at `origin` as a relay: `ws` for `http`, `wss` for `https`, at `/v1/relay`. */
export const relayAddressOf = (origin: string): string => `${origin.replace(/^http/, 'ws')}/v1/relay`

/** The relay alone's configuration from `env`, or one error that names every variable that is missing or wrong. */
export function readStandalone(env: Env): StandaloneConfig {
  const problems: string[] = []
  const port = numbersOf(env, problems)('PORT', 3002, 0, 65_535)
  const origin = valueOf(env, 'ALEPH_PUBLIC_ORIGIN')
  const parsed = origin !== undefined && URL.canParse(origin) ? new URL(origin) : null
  if (
    origin !== undefined &&
    (parsed === null || !/^https?:$/.test(parsed.protocol) || parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '')
  ) {
    problems.push('ALEPH_PUBLIC_ORIGIN must be a scheme and a host with no path, such as https://relay.example.')
  } else if (parsed?.protocol === 'http:' && !LOCAL.has(parsed.hostname)) {
    problems.push('ALEPH_PUBLIC_ORIGIN must be https, unless its host is localhost or 127.0.0.1.')
  }
  const publicOrigin = parsed?.origin ?? null
  const relay = relayConfigOf(env, publicOrigin ?? 'http://localhost')
  problems.push(...relay.problems)
  const dataDir = valueOf(env, 'ALEPH_DATA_DIR')
  if (dataDir === undefined) problems.push("ALEPH_DATA_DIR isn't set.")
  if (problems.length > 0) throw new Error(`The relay can't start:\n${problems.join('\n')}`)
  return { relay: relay.config, port, host: valueOf(env, 'HOST') ?? '127.0.0.1', dataDir: dataDir ?? '', publicOrigin }
}
