// A relay on a port of its own for the tests, and a device that talks to it over Node's own
// WebSocket, the client the app's main process uses (D36). The documents the tests put are
// made here with `@aleph/identity`, from the invented parties. Every value is invented.

import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  makeJoinAnswer,
  makeJoinRequest,
  makeMemberGrant,
  makeOwnerWrap,
  makeProfile,
  makeRelayHello,
  makeRoomOpen,
  makeWrap,
  sealChange,
  signProfile,
} from '@aleph/identity'
import {
  RELAY_PROTOCOLS,
  relayFrames,
  relayMessageBound,
  RelayParts,
  type KeyWrap,
  type MemberRole,
  type PublicKeyHex,
  type RelayClientMessage,
  type RelayMarks,
  type RelayServerMessage,
} from '@aleph/shared'
import { relayConfigOf } from '../config.js'
import type { RelayInstance } from '../rooms.js'
import { attachRelay, openRelayStore, type Relay, type RelayStore } from '../server.js'
import { ana, anaDesktop, tripPlan, type Device, type Key } from './parties.js'

/** The time the relay's clock shows until a test moves it. */
export const AT = Date.parse('2026-12-26T10:00:00Z')
/** The shared node's block id. */
export const NODE = '019b5a00-7c00-7000-8000-000000000001'
/** The content key of epoch 0, fixed so that no secret is drawn. */
export const EPOCH_KEY = new Uint8Array(32).fill(7)
/** The key of `epoch` of the trip plan's room, wrapped for the person `to` by a computer of Ana's, as an epoch is sent with. */
export const epochWrap = (epoch: number, to: PublicKeyHex = ana.key, by: Device = anaDesktop): KeyWrap =>
  makeWrap({ room: tripPlan.key, to, kind: 'person', epoch, epochKey: new Uint8Array(32).fill(7 + epoch) }, by.seed, by.proof)
/** How long a test waits to be sure nothing more arrives. */
const QUIET_MS = 150
const WAIT_MS = 5000

export interface TestRelay {
  port: number
  address: string
  store: RelayStore
  setClock: (at: number) => void
  /** Holds each message the relay sends, its acknowledgements among them, for `ms` from now on (0 sends at once): a slow relay, through the delay the operator sets for measuring. */
  hold: (ms: number) => void
  /** Ends the connections and the server; the store too unless `keepStore`. */
  close: (keepStore?: boolean) => Promise<void>
}

/** A relay over `file` (a database in memory unless given), on `port` (any free one unless given), opening rooms for anyone unless `env` says otherwise. */
export async function startTestRelay(
  options: {
    file?: string
    port?: number
    env?: Record<string, string>
    instance?: RelayInstance
    wait?: (ms: number, then: () => void) => () => void
  } = {},
): Promise<TestRelay> {
  let attached: Relay | null = null
  const server: Server = createServer((request, response) => {
    if (attached?.answers(request, response) !== true) response.writeHead(404).end()
  })
  await new Promise<void>((done) => {
    server.listen(options.port ?? 0, '127.0.0.1', done)
  })
  const { port } = server.address() as AddressInfo
  const origin = `http://localhost:${port}`
  const { config, problems } = relayConfigOf({ ALEPH_RELAY_OPEN: 'open', ...options.env }, origin)
  if (problems.length > 0) throw new Error(problems.join('\n'))
  const store = openRelayStore(options.file ?? ':memory:')
  let at = AT
  const address = `ws://localhost:${port}/v1/relay`
  const relay = attachRelay(server, {
    store,
    clock: () => at,
    log: () => undefined,
    config,
    address: () => address,
    ...(options.instance === undefined ? {} : { instance: options.instance }),
    ...(options.wait === undefined ? {} : { wait: options.wait }),
  })
  attached = relay
  return {
    port,
    address,
    store,
    setClock(next) {
      at = next
    },
    hold(ms) {
      config.delayMs = ms
    },
    async close(keepStore = false) {
      await relay.close()
      await new Promise<void>((done) => {
        server.close(() => {
          done()
        })
        // One that came while the relay closed is answered by nobody, as by no process that ended.
        server.closeAllConnections()
      })
      if (!keepStore) store.close()
    },
  }
}

/** A device's connection: what it sends, and the messages that arrived, taken in order. */
export interface Client {
  send: (message: RelayClientMessage | Record<string, unknown>) => void
  /** The next message of `type` (any type when none is given), leaving the others for later. */
  next: <T extends RelayServerMessage['type']>(type?: T) => Promise<Extract<RelayServerMessage, { type: T }>>
  /** Sends a message with an `id`, and answers the `ack` or `error` that names it. */
  ask: (message: RelayClientMessage) => Promise<RelayServerMessage>
  /** The messages that arrive within a short wait, taken. */
  drain: () => Promise<RelayServerMessage[]>
  closed: Promise<number>
  close: () => void
}

/** Connects to `relay` and, unless `hello` is false, says hello as `device`. */
export async function connect(relay: Pick<TestRelay, 'address'>, device: Device = anaDesktop, hello = true): Promise<Client> {
  const socket = new WebSocket(relay.address)
  const inbox: RelayServerMessage[] = []
  let wake: (() => void) | undefined
  // A message longer than a frame arrives in parts, and goes to the inbox once it is whole.
  const parts = new RelayParts()
  socket.addEventListener('message', (event) => {
    let message = JSON.parse(String(event.data)) as RelayServerMessage
    if (message.type === 'part') {
      const taken = parts.take(message, relayMessageBound(64 * 1024 * 1024))
      if (typeof taken === 'string') return
      message = JSON.parse(taken.whole) as RelayServerMessage
    }
    inbox.push(message)
    wake?.()
  })
  const closed = new Promise<number>((done) => {
    socket.addEventListener('close', (event) => {
      done(event.code)
    })
  })
  await new Promise<void>((done, failed) => {
    socket.addEventListener('open', () => {
      done()
    })
    socket.addEventListener('error', () => {
      failed(new Error('The test could not connect to the relay.'))
    })
  })
  /** The first message `match` takes, waited for until one arrives. */
  const take = async (match: (message: RelayServerMessage) => boolean, what: string): Promise<RelayServerMessage> => {
    const until = Date.now() + WAIT_MS
    for (;;) {
      const i = inbox.findIndex(match)
      const [found] = i >= 0 ? inbox.splice(i, 1) : []
      if (found !== undefined) return found
      if (Date.now() > until) throw new Error(`No ${what} arrived; waiting: ${JSON.stringify(inbox)}`)
      await new Promise<void>((done) => {
        wake = done
        setTimeout(done, 50)
      })
    }
  }
  const next = (type?: string): Promise<RelayServerMessage> => take((message) => type === undefined || message.type === type, type ?? 'message')
  const client: Client = {
    send: (message) => {
      for (const frame of relayFrames(JSON.stringify(message))) socket.send(frame)
    },
    next: next as Client['next'],
    ask(message) {
      client.send(message)
      const { id } = message as { id?: number }
      return take((m) => (m.type === 'ack' || m.type === 'error') && m.id === id, `answer to ${String(id)}`)
    },
    async drain() {
      await new Promise((done) => setTimeout(done, QUIET_MS))
      return inbox.splice(0)
    },
    closed,
    close: () => {
      socket.close()
    },
  }
  const { challenge } = await client.next('challenge')
  if (hello) {
    client.send({ type: 'hello', protocol: RELAY_PROTOCOLS.newest, hello: makeRelayHello({ challenge, relay: relay.address }, device.seed, device.proof) })
    await client.next('welcome')
  }
  return client
}

let ids = 0
/** A fresh request number. */
export const nextId = (): number => ++ids

/** The open of a room for `node` by Ana, signed by its key. */
export const openOf = (node: Key = tripPlan, owner: PublicKeyHex = ana.key) => makeRoomOpen(node.seed, { owner, node: NODE, at: AT })

/** The node's grant of `role` to `person`, as its key's statement number `seq`, issued that many minutes after the open. */
export const grantOf = (person: PublicKeyHex, role: MemberRole, seq = 1, node: Key = tripPlan) =>
  makeMemberGrant(node.seed, { person, role, seq, at: AT + seq * 60_000 })

/** A follow of a room from the numbers a device holds, with the marks it holds of them, none unless given. */
export const followOf = (control: number, record: number, room: PublicKeyHex = tripPlan.key, marks: Partial<RelayMarks> = {}) => ({
  type: 'follow' as const,
  room,
  control,
  record,
  marks: { control: null, record: null, ...marks },
})

/** A record message from `device`: `bytes` sealed at epoch 0, as an update, or as a checkpoint that `covers` records. */
export function recordOf(
  device: Device,
  bytes: Uint8Array,
  covers?: number,
  room: PublicKeyHex = tripPlan.key,
  mark: string | null = null,
): RelayClientMessage {
  const kind = covers === undefined ? 'update' : 'checkpoint'
  const { signed, sealed } = sealChange({ room, author: device.person, epoch: 0, kind, peer: '42', bytes }, EPOCH_KEY, device.seed, device.proof)
  const message = { type: 'put-record' as const, id: nextId(), room, envelope: signed, bytes: Buffer.from(sealed).toString('base64') }
  return covers === undefined ? message : { ...message, covers, covers_mark: mark }
}

/** A request to join by an invitation, from `device`, with its person's card. */
export function knockOf(device: Device, name: string, room: PublicKeyHex = tripPlan.key, invite = 'ab'.repeat(16)): RelayClientMessage {
  const card = signProfile(makeProfile({ author: device.person, name, issuedAt: AT }), device.seed, device.proof)
  const link = { node: room, invite, secret: 'cd'.repeat(32) }
  return { type: 'knock', id: nextId(), room, request: makeJoinRequest({ link, card, at: AT }, device.seed, device.proof) }
}

/** The node's answer turning away `device`'s request by `invite` (`used`, with no card), as a turn-away message. */
export function turnAwayOf(device: Device, invite = 'ab'.repeat(16), node: Key = tripPlan): RelayClientMessage {
  const answer = makeJoinAnswer(node.seed, { person: device.person, device: device.key, invite, answer: 'used', card: null, at: AT })
  return { type: 'turn-away', id: nextId(), room: tripPlan.key, answer }
}

/** The node's key wrapped for `to`, a person's key or a device's, as a put-owner-wrap message. */
export function ownerWrapOf(to: PublicKeyHex, kind: 'person' | 'device', node: Key = tripPlan, room: PublicKeyHex = tripPlan.key) {
  return { type: 'put-owner-wrap' as const, id: nextId(), room, wrap: makeOwnerWrap(node.seed, { to, kind, at: AT }) }
}
