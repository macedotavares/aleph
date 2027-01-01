// This computer's line to a relay (docs/plans/shared-node.md, step 6):
// the hello, a follow for each room, the outbox sent again after a line that
// dropped, the wait between dials (to 30 s, or 5 s while a request waits), the
// wake that dials at once, the dial asked for, the heartbeat, the time limits
// and the parts of a long message. The first half runs against step 4's relay in
// this process, over a real socket; the second half drives a socket of the
// test's own, to drop the line at chosen moments.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeRelayHello } from '@aleph/identity'
import {
  present,
  RELAY_FRAME_BYTES,
  RELAY_PROTOCOLS,
  type RelayClientMessage,
  type RelayLimits,
  type RelayProtocols,
  type RelayServerMessage,
} from '@aleph/shared'
import { anaDesktop, beaLaptop, tripPlan, type Device } from '../../../../relay/src/test-support/parties.js'
import { grantOf, openOf, recordOf, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import {
  DIAL_LIMIT_MS,
  FIRST_WAIT_MS,
  LONGEST_WAIT_MS,
  PING_AFTER_MS,
  PONG_LIMIT_MS,
  REQUEST_LIMIT_MS,
  WAITING_WAIT_MS,
  relayClient,
  webSocket,
  NOTHING_HEARD,
  type RelayAnswer,
  type RelayClient,
  type RelayEvent,
  type RelayRequest,
  type RelaySocket,
} from './relay-client.js'
import { until } from './test-support.js'

const ROOM = tripPlan.key
const LIMITS: RelayLimits = { record: 1, checkpoint: 1, room: 1, members: 1, joined: 1, knocks: 1, knock: 1, rooms: 1 }

/** A request as the client takes one: a relay test's message without its number. */
const asRequest = (message: RelayClientMessage): RelayRequest => {
  const { id: _id, ...rest } = message as RelayClientMessage & { id: number }
  return rest as RelayRequest
}

let relay: TestRelay | null = null
const clients: RelayClient[] = []
const folders: string[] = []

afterEach(async () => {
  for (const client of clients.splice(0)) client.stop()
  await relay?.close()
  relay = null
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** A client of `device` on the test's relay, with what it heard. */
function clientOf(address: string, device: Device): { client: RelayClient; heard: RelayEvent[]; ups: RelayLimits[] } {
  const heard: RelayEvent[] = []
  const ups: RelayLimits[] = []
  const client = relayClient({
    url: address,
    hello: (challenge) => Promise.resolve(makeRelayHello({ challenge, relay: address }, device.seed, device.proof)),
    on: (event) => heard.push(event),
    up: (limits) => ups.push(limits),
    wait: (ms, then) => {
      const handle = setTimeout(then, Math.ceil(ms / 50))
      return () => {
        clearTimeout(handle)
      }
    },
  })
  clients.push(client)
  return { client, heard, ups }
}

describe('a line to step 4’s relay', () => {
  it('says hello as its device, opens a room, and hears what another member sends there', async () => {
    relay = await startTestRelay()
    const ana = clientOf(relay.address, anaDesktop)
    const bea = clientOf(relay.address, beaLaptop)
    // A request made before the line is up waits for the welcome.
    const opened = ana.client.request({ type: 'open', room: ROOM, control: openOf() })
    ana.client.start()
    bea.client.start()
    expect(await opened).toMatchObject({ ok: true, n: 1 })
    expect(ana.client.online).toBe(true)
    expect(ana.ups[0]?.record).toBeGreaterThan(0)
    expect(await ana.client.request({ type: 'put-control', room: ROOM, control: grantOf(beaLaptop.person, 'edit') })).toMatchObject({ ok: true, n: 2 })

    // Bea follows from nothing: the room's two documents come, then Ana's record as she sends it.
    bea.client.follow(ROOM, () => NOTHING_HEARD)
    await until('Bea hears the room’s documents', () => bea.heard.filter((event) => event.type === 'control').length === 2)
    const sent = await ana.client.request(asRequest(recordOf(anaDesktop, new Uint8Array([1, 2, 3]))))
    expect(sent).toMatchObject({ ok: true, n: 1 })
    await until('Bea hears the record', () => bea.heard.some((event) => event.type === 'record' && event.n === 1))
    // The relay's word that the log is whole is handed on as it came: after the two documents, before the record.
    const order = bea.heard.flatMap(({ type }) => (type === 'control' || type === 'caught-up' || type === 'record' ? [type] : []))
    expect(order).toEqual(['control', 'control', 'caught-up', 'record'])
    // The relay never sends a device its own record back.
    expect(ana.heard.filter((event) => event.type === 'record')).toEqual([])
  })

  it('answers a refused request with the relay’s code, and a follow that isn’t allowed as an event', async () => {
    relay = await startTestRelay()
    const ana = clientOf(relay.address, anaDesktop)
    const bea = clientOf(relay.address, beaLaptop)
    ana.client.start()
    bea.client.start()
    expect(await ana.client.request({ type: 'open', room: ROOM, control: openOf() })).toMatchObject({ ok: true, n: 1 })
    expect(await ana.client.request({ type: 'open', room: ROOM, control: openOf() })).toEqual({ ok: false, code: 'room-exists' })
    bea.client.follow(ROOM, () => NOTHING_HEARD)
    await until('Bea hears she may not follow', () => bea.heard.some((event) => event.type === 'error' && event.code === 'not-allowed' && event.room === ROOM))
  })

  it('follows each room again after the line drops, from the numbers held then, and sends again what had no answer', async () => {
    relay = await startTestRelay()
    const ana = clientOf(relay.address, anaDesktop)
    const bea = clientOf(relay.address, beaLaptop)
    ana.client.start()
    bea.client.start()
    await ana.client.request({ type: 'open', room: ROOM, control: openOf() })
    await ana.client.request({ type: 'put-control', room: ROOM, control: grantOf(beaLaptop.person, 'edit') })
    const from = { control: 0, record: 0, marks: { control: null, record: null } }
    bea.client.follow(ROOM, () => from)
    await until('Bea hears the room’s documents', () => bea.heard.filter((event) => event.type === 'control').length === 2)
    from.control = 2

    // Bea's line drops. Ana sends a record meanwhile, and Bea makes a request of her own while she is away.
    bea.client.drop()
    expect(bea.client.online).toBe(false)
    await ana.client.request(asRequest(recordOf(anaDesktop, new Uint8Array([1]))))
    const waiting = bea.client.request(asRequest(recordOf(beaLaptop, new Uint8Array([2]))))
    expect(await waiting).toMatchObject({ ok: true, n: 2 })
    await until('Bea hears the record she missed', () => bea.heard.some((event) => event.type === 'record' && event.n === 1))
    // The documents she held already are not sent again, and each line's follow is told once that the log is whole.
    expect(bea.heard.filter((event) => event.type === 'control')).toHaveLength(2)
    expect(bea.heard.filter((event) => event.type === 'caught-up')).toHaveLength(2)
    expect(bea.ups).toHaveLength(2)
  })

  it('has a change that waited through a relay’s 40 s away acknowledged within 5 s of its return', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'aleph-relay-client-'))
    folders.push(folder)
    const file = join(folder, 'relay.db')
    relay = await startTestRelay({ file })
    const { port, address } = relay
    // The line's time: its one wait at a time, passed by the test.
    const time: { now: number; next: { at: number; then: () => void } | null } = { now: 0, next: null }
    const passWait = (): void => {
      const due = present(time.next)
      time.next = null
      time.now = due.at
      due.then()
    }
    const client = relayClient({
      url: address,
      hello: (challenge) => Promise.resolve(makeRelayHello({ challenge, relay: address }, anaDesktop.seed, anaDesktop.proof)),
      on: () => undefined,
      // Every wait at the top of its range: the latest a dial can come.
      random: () => 1,
      wait: (ms, then) => {
        const due = { at: time.now + ms, then }
        time.next = due
        return () => {
          if (time.next === due) time.next = null
        }
      },
    })
    clients.push(client)
    client.start()
    expect(await client.request({ type: 'open', room: ROOM, control: openOf() })).toMatchObject({ ok: true, n: 1 })

    await relay.close()
    relay = null
    await until('the line hears the relay went', () => time.next !== null)
    const answers: RelayAnswer[] = []
    void client.request(aRecord()).then((answer) => answers.push(answer))
    // Each wait passes and the dial after it is refused, until the one that reaches past 40 s.
    for (;;) {
      await until('the line waits to dial again', () => time.next !== null)
      if (present(time.next).at > 40_000) break
      passWait()
    }
    time.now = 40_000
    relay = await startTestRelay({ file, port })
    const answered = (): boolean => answers.length > 0
    while (!answered()) {
      await until('the change is answered, or the line waits again', () => answered() || time.next !== null)
      if (!answered()) passWait()
    }
    expect(answers).toMatchObject([{ ok: true, n: 1 }])
    expect(time.now - 40_000).toBeLessThanOrEqual(WAITING_WAIT_MS)
  })
})

/** A socket the test drives: what the client sent, and the relay's side by hand. */
class FakeSocket implements RelaySocket {
  onopen: RelaySocket['onopen'] = null
  onmessage: RelaySocket['onmessage'] = null
  onclose: RelaySocket['onclose'] = null
  onerror: RelaySocket['onerror'] = null
  readonly sent: RelayClientMessage[] = []
  closed = false

  send(text: string): void {
    this.sent.push(JSON.parse(text) as RelayClientMessage)
  }

  close(): void {
    this.closed = true
  }

  say(message: RelayServerMessage | string): void {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) })
  }

  /** The relay's challenge and, once the client said hello, its welcome. */
  async welcome(): Promise<void> {
    this.say({ type: 'challenge', protocol: RELAY_PROTOCOLS, challenge: 'ab'.repeat(32) })
    await until('the client says hello', () => this.sent.some((message) => message.type === 'hello'))
    this.say({ type: 'welcome', person: anaDesktop.person, device: anaDesktop.key, limits: LIMITS })
  }
}

/** A client over sockets the test drives, with the waits it asked for: each at the top of its range unless `random` says otherwise. */
function driven(hello: 'signs' | 'cannot' = 'signs', random: (() => number) | 'the line’s own' = () => 1, protocols: RelayProtocols = RELAY_PROTOCOLS) {
  const someone = { waits: false }
  const sockets: FakeSocket[] = []
  const waits: Array<{ ms: number; then: () => void; cancelled: boolean }> = []
  const limits: typeof waits = []
  const timerInto =
    (list: typeof waits) =>
    (ms: number, then: () => void): (() => void) => {
      const wait = { ms, then, cancelled: false }
      list.push(wait)
      return () => {
        wait.cancelled = true
      }
    }
  const heard: RelayEvent[] = []
  let downs = 0
  let strandings = 0
  let parted = 0
  const client = relayClient({
    url: 'ws://localhost:1/v1/relay',
    hello: (challenge) =>
      Promise.resolve(hello === 'signs' ? makeRelayHello({ challenge, relay: 'ws://localhost:1/v1/relay' }, anaDesktop.seed, anaDesktop.proof) : null),
    on: (event) => heard.push(event),
    down: () => {
      downs += 1
    },
    stranded: () => {
      strandings += 1
    },
    waiting: () => someone.waits,
    apart: () => {
      parted += 1
    },
    protocols,
    ...(random === 'the line’s own' ? {} : { random }),
    dial: () => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket
    },
    wait: timerInto(waits),
    limit: timerInto(limits),
  })
  clients.push(client)
  /** The time limits that still run, the heartbeat's among them, shortest first. */
  const running = (): number[] =>
    limits
      .filter((limit) => !limit.cancelled)
      .map((limit) => limit.ms)
      .sort((a, b) => a - b)
  /** Lets the newest running limit of `ms` run out. */
  const fire = (ms: number): void => {
    present([...limits].reverse().find((limit) => !limit.cancelled && limit.ms === ms)).then()
  }
  const last = (): FakeSocket => present(sockets.at(-1))
  /** Refuses the dial that stands and passes the wait after it, `times` over; the waits asked for. */
  const refuse = (times: number): number[] => {
    const asked: number[] = []
    for (let tries = 0; tries < times; tries++) {
      last().onclose?.({})
      const wait = present(waits.at(-1))
      asked.push(wait.ms)
      wait.then()
    }
    return asked
  }
  return { client, someone, sockets, waits, limits, fire, running, heard, last, refuse, downs: () => downs, strandings: () => strandings, parted: () => parted }
}

const aRecord = (): RelayRequest => asRequest(recordOf(anaDesktop, new Uint8Array([1])))

describe('a line that drops', () => {
  it('is dialled again after a wait that doubles from 1 s to 30 s with nothing waiting, and starts over at 1 s after a welcome', async () => {
    const line = driven()
    line.client.start()
    const asked = line.refuse(7)
    expect(asked).toEqual([1000, 2000, 4000, 8000, 16_000, 30_000, 30_000])
    expect(asked[0]).toBe(FIRST_WAIT_MS)
    expect(asked.at(-1)).toBe(LONGEST_WAIT_MS)
    expect(line.sockets).toHaveLength(8)
    await line.last().welcome()
    expect(line.client.online).toBe(true)
    line.last().onclose?.({})
    expect(line.waits.at(-1)?.ms).toBe(FIRST_WAIT_MS)
    expect(line.downs()).toBe(1)
    expect(line.strandings()).toBe(0)
  })

  it('waits no longer than 5 s while a request waits, each wait between half of that and all of it', () => {
    const top = driven()
    void top.client.request(aRecord())
    top.client.start()
    expect(top.refuse(6)).toEqual([1000, 2000, 4000, 5000, 5000, 5000])
    expect(WAITING_WAIT_MS).toBe(5000)

    const bottom = driven('signs', () => 0)
    void bottom.client.request(aRecord())
    bottom.client.start()
    expect(bottom.refuse(6)).toEqual([500, 1000, 2000, 2500, 2500, 2500])
    expect(bottom.client.stranded).toBe(true)
    expect(bottom.strandings()).toBeGreaterThan(0)

    // The line's own draw stays in the range, and two waits of one length differ.
    const own = driven('signs', 'the line’s own')
    void own.client.request(aRecord())
    own.client.start()
    const capped = own.refuse(40).slice(3)
    expect(Math.min(...capped)).toBeGreaterThanOrEqual(WAITING_WAIT_MS / 2)
    expect(Math.max(...capped)).toBeLessThanOrEqual(WAITING_WAIT_MS)
    expect(new Set(capped).size).toBeGreaterThan(1)
  })

  it('cuts a longer wait to 5 s when a request is made, once', () => {
    const line = driven()
    line.client.start()
    line.refuse(5)
    line.last().onclose?.({})
    const long = present(line.waits.at(-1))
    expect(long.ms).toBe(LONGEST_WAIT_MS)
    expect(line.client.stranded).toBe(false)
    void line.client.request(aRecord())
    expect(long.cancelled).toBe(true)
    const cut = present(line.waits.at(-1))
    expect(cut.ms).toBe(WAITING_WAIT_MS)
    expect(line.strandings()).toBe(1)
    // A second request leaves the cut wait as it is, so requests can't keep putting the dial off.
    void line.client.request(aRecord())
    expect(line.waits.at(-1)).toBe(cut)
    expect(cut.cancelled).toBe(false)
    const dials = line.sockets.length
    cut.then()
    expect(line.sockets).toHaveLength(dials + 1)
  })

  it('leaves a wait of 5 s or less as it is when a request is made', () => {
    const line = driven()
    line.client.start()
    line.refuse(2)
    line.last().onclose?.({})
    const short = present(line.waits.at(-1))
    void line.client.request(aRecord())
    expect(line.waits.at(-1)).toBe(short)
    expect(short.cancelled).toBe(false)
  })

  it('dials at once when woken during a wait, and its waits start over at 1 s', () => {
    const line = driven()
    line.client.start()
    line.refuse(5)
    line.last().onclose?.({})
    const long = present(line.waits.at(-1))
    const dials = line.sockets.length
    line.client.wake()
    expect(long.cancelled).toBe(true)
    expect(line.sockets).toHaveLength(dials + 1)
    expect(line.refuse(2)).toEqual([1000, 2000])
  })

  it('gives up a dial or a line that stands when woken, and sends again what had no answer', async () => {
    const line = driven()
    line.client.follow(ROOM, () => NOTHING_HEARD)
    line.client.start()
    // A dial in flight gives way to a new one.
    const hung = line.last()
    line.client.wake()
    expect(hung.closed).toBe(true)
    expect(line.sockets).toHaveLength(2)
    expect(line.downs()).toBe(0)
    await line.last().welcome()
    void line.client.request(aRecord())
    // A line that was up may have died while the computer slept.
    const slept = line.last()
    line.client.wake()
    expect(slept.closed).toBe(true)
    expect(line.client.online).toBe(false)
    expect(line.downs()).toBe(1)
    expect(line.waits).toEqual([])
    await line.last().welcome()
    expect(line.last().sent.map((message) => message.type)).toEqual(['hello', 'follow', 'put-record'])
  })

  it('dials now through a wait when asked to, and leaves a dial or a line that stands', async () => {
    const line = driven()
    line.client.dialNow()
    expect(line.sockets).toHaveLength(0)
    line.client.start()
    line.client.dialNow()
    expect(line.sockets).toHaveLength(1)
    line.refuse(5)
    line.last().onclose?.({})
    const long = present(line.waits.at(-1))
    expect(long.ms).toBe(LONGEST_WAIT_MS)
    const dials = line.sockets.length
    line.client.dialNow()
    expect(long.cancelled).toBe(true)
    expect(line.sockets).toHaveLength(dials + 1)
    await line.last().welcome()
    const up = line.last()
    line.client.dialNow()
    expect(up.closed).toBe(false)
    expect(line.last()).toBe(up)
  })

  it('waits no longer than 5 s while someone waits for the relay', () => {
    const line = driven()
    line.someone.waits = true
    line.client.start()
    expect(line.refuse(5)).toEqual([1000, 2000, 4000, 5000, 5000])
    line.someone.waits = false
    expect(line.refuse(1)).toEqual([LONGEST_WAIT_MS])
  })

  it('does not dial on a wake before it is started or once it is stopped', () => {
    const line = driven()
    line.client.wake()
    expect(line.sockets).toHaveLength(0)
    line.client.start()
    line.client.stop()
    line.client.wake()
    expect(line.sockets).toHaveLength(1)
  })

  it('sends nothing before the welcome, then each follow and the whole outbox in the order made', async () => {
    const line = driven()
    const heard = { control: 3, record: 7, marks: { control: 'ab'.repeat(16), record: null } }
    line.client.follow(ROOM, () => heard)
    const first = line.client.request({ type: 'put-control', room: ROOM, control: grantOf(beaLaptop.person, 'edit') })
    const second = line.client.request(asRequest(recordOf(anaDesktop, new Uint8Array([1]))))
    line.client.start()
    line.last().say({ type: 'challenge', protocol: RELAY_PROTOCOLS, challenge: 'ab'.repeat(32) })
    await until('the client says hello', () => line.last().sent.length === 1)
    expect(line.last().sent.map((message) => message.type)).toEqual(['hello'])
    line.last().say({ type: 'welcome', person: anaDesktop.person, device: anaDesktop.key, limits: LIMITS })
    expect(line.last().sent.map((message) => message.type)).toEqual(['hello', 'follow', 'put-control', 'put-record'])
    expect(line.last().sent[1]).toEqual({ type: 'follow', room: ROOM, ...heard })

    // The first request is answered; the line drops before the second is.
    line.last().say({ type: 'ack', id: 1, room: ROOM, n: 4, mark: null })
    expect(await first).toMatchObject({ ok: true, n: 4 })
    line.last().onclose?.({})
    line.waits.at(-1)?.then()
    await line.last().welcome()
    // The second is sent again, with the number it had, and the first is not.
    expect(line.last().sent.map((message) => message.type)).toEqual(['hello', 'follow', 'put-record'])
    expect((line.last().sent[2] as { id: number }).id).toBe(2)
    line.last().say({ type: 'error', code: 'not-editor', message: 'no', id: 2, room: ROOM })
    expect(await second).toEqual({ ok: false, code: 'not-editor' })
  })

  it('gives up a dial that reaches no welcome in 10 s', async () => {
    const line = driven()
    line.client.start()
    expect(line.running()).toEqual([DIAL_LIMIT_MS])
    expect(DIAL_LIMIT_MS).toBe(10_000)
    const hung = line.last()
    line.fire(DIAL_LIMIT_MS)
    expect(hung.closed).toBe(true)
    expect(line.waits.at(-1)?.ms).toBe(FIRST_WAIT_MS)
    present(line.waits.at(-1)).then()
    expect(line.sockets).toHaveLength(2)
    // A welcome ends the dial's limit and starts the heartbeat.
    await line.last().welcome()
    expect(line.running()).toEqual([PING_AFTER_MS])
    expect(line.client.online).toBe(true)
  })

  it('gives up a line that leaves a request unanswered for 30 s, and sends the request again on the next', async () => {
    const line = driven()
    line.client.start()
    await line.last().welcome()
    let answer: RelayAnswer | null = null
    void line.client.request(aRecord()).then((heard) => {
      answer = heard
    })
    expect(line.running()).toEqual([PING_AFTER_MS, REQUEST_LIMIT_MS])
    expect(REQUEST_LIMIT_MS).toBe(30_000)

    const silent = line.last()
    line.fire(REQUEST_LIMIT_MS)
    expect(silent.closed).toBe(true)
    expect(line.client.online).toBe(false)
    expect(line.downs()).toBe(1)
    // The next line is dialled within 5 s, and the change goes on it.
    expect(present(line.waits.at(-1)).ms).toBeLessThanOrEqual(WAITING_WAIT_MS)
    present(line.waits.at(-1)).then()
    await line.last().welcome()
    expect(line.last().sent.map((message) => message.type)).toEqual(['hello', 'put-record'])
    expect((line.last().sent[1] as { id: number }).id).toBe(1)

    // Given up again, the request has twice as long on each line, so a large record on a slow connection gets through.
    expect(line.running()).toEqual([PING_AFTER_MS, 2 * REQUEST_LIMIT_MS])
    line.fire(2 * REQUEST_LIMIT_MS)
    present(line.waits.at(-1)).then()
    await line.last().welcome()
    expect(line.running()).toEqual([PING_AFTER_MS, 4 * REQUEST_LIMIT_MS])
    line.last().say({ type: 'ack', id: 1, room: ROOM, n: 1, mark: null })
    await until('the change is answered', () => answer !== null)
    expect(answer).toMatchObject({ ok: true, n: 1 })
    expect(line.running()).toEqual([PING_AFTER_MS])
    // An answer shows the line works: the next request has 30 s.
    void line.client.request(aRecord())
    expect(line.running()).toEqual([PING_AFTER_MS, REQUEST_LIMIT_MS])
  })

  it('leaves no time limit running once the line drops or is stopped', async () => {
    const line = driven()
    line.client.start()
    await line.last().welcome()
    void line.client.request(aRecord())
    line.last().onclose?.({})
    expect(line.running()).toEqual([])
    present(line.waits.at(-1)).then()
    expect(line.running()).toEqual([DIAL_LIMIT_MS])
    await line.last().welcome()
    expect(line.running()).toEqual([PING_AFTER_MS, REQUEST_LIMIT_MS])
    line.client.stop()
    expect(line.running()).toEqual([])
  })

  it('gives up a line whose parts come out of turn, and asks again on the next', async () => {
    const line = driven()
    line.client.follow(ROOM, () => NOTHING_HEARD)
    line.client.start()
    await line.last().welcome()
    line.last().say({ type: 'part', n: 0, of: 3, data: '{"type":' })
    line.last().say({ type: 'part', n: 2, of: 3, data: '}' })
    expect(line.last().closed).toBe(true)
    expect(line.heard).toEqual([])
    present(line.waits.at(-1)).then()
    await line.last().welcome()
    expect(line.last().sent.map((message) => message.type)).toEqual(['hello', 'follow'])
  })

  it('drops a frame that is no message of the protocol, and hands on one that is', async () => {
    const line = driven()
    line.client.start()
    await line.last().welcome()
    line.last().say('not json')
    line.last().say(JSON.stringify({ type: 'record', room: ROOM }))
    line.last().say(JSON.stringify({ type: 'nothing the protocol names' }))
    expect(line.heard).toEqual([])
    line.last().say({ type: 'error', code: 'not-allowed', message: 'no', room: ROOM })
    expect(line.heard).toEqual([{ type: 'error', code: 'not-allowed', message: 'no', room: ROOM }])
    // Presence is sent while the line is up and dropped while it is down.
    line.client.presence(ROOM, 0, 'AAAA')
    expect(line.last().sent.at(-1)).toEqual({ type: 'presence', room: ROOM, epoch: 0, bytes: 'AAAA' })
    line.last().onclose?.({})
    const before = line.last().sent.length
    line.client.presence(ROOM, 0, 'AAAA')
    expect(line.last().sent).toHaveLength(before)
  })

  it('drops the line when this computer can’t sign the hello, and dials again after the wait', async () => {
    const line = driven('cannot')
    line.client.start()
    line.last().say({ type: 'challenge', protocol: RELAY_PROTOCOLS, challenge: 'ab'.repeat(32) })
    await until('the line is dropped', () => line.last().closed)
    expect(line.client.online).toBe(false)
    expect(line.waits.at(-1)?.ms).toBe(FIRST_WAIT_MS)
  })

  it('answers every waiting request `closed` once it is stopped, and dials no more', async () => {
    const line = driven()
    line.client.start()
    const waiting = line.client.request(asRequest(recordOf(anaDesktop, new Uint8Array([1]))))
    line.client.stop()
    expect(await waiting).toEqual({ ok: false, code: 'closed' })
    expect(await line.client.request(asRequest(recordOf(anaDesktop, new Uint8Array([1]))))).toEqual({ ok: false, code: 'closed' })
    expect(line.last().closed).toBe(true)
    line.client.start()
    expect(line.sockets).toHaveLength(1)
  })
})

/** The line's time: every timer it sets, run in turn as a test moves the time on. */
function timeline() {
  let now = 0
  let due: Array<{ at: number; then: () => void }> = []
  return {
    now: () => now,
    wait: (ms: number, then: () => void): (() => void) => {
      const one = { at: now + ms, then }
      due.push(one)
      return () => {
        due = due.filter((held) => held !== one)
      }
    },
    advance(ms: number): void {
      const end = now + ms
      for (;;) {
        const next = due.filter((one) => one.at <= end).sort((a, b) => a.at - b.at)[0]
        if (next === undefined) break
        due = due.filter((held) => held !== next)
        now = next.at
        next.then()
      }
      now = end
    },
  }
}

/** A line over sockets the test drives, on a time the test moves, each wait at the top of its range. */
function timed() {
  const time = timeline()
  const sockets: FakeSocket[] = []
  const client = relayClient({
    url: 'ws://localhost:1/v1/relay',
    hello: (challenge) => Promise.resolve(makeRelayHello({ challenge, relay: 'ws://localhost:1/v1/relay' }, anaDesktop.seed, anaDesktop.proof)),
    on: () => undefined,
    random: () => 1,
    wait: time.wait,
    limit: time.wait,
    dial: () => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket
    },
  })
  clients.push(client)
  return { client, sockets, time, last: (): FakeSocket => present(sockets.at(-1)) }
}

const pingsOf = (socket: FakeSocket): number => socket.sent.filter((message) => message.type === 'ping').length

describe('the versions of the messages', () => {
  const challenge = 'ab'.repeat(32)
  const newer: RelayProtocols = { oldest: RELAY_PROTOCOLS.newest + 1, newest: RELAY_PROTOCOLS.newest + 2 }

  it('says hello in the newest both know', async () => {
    const line = driven('signs', () => 1, { oldest: 1, newest: 3 })
    line.client.start()
    line.last().say({ type: 'challenge', protocol: { oldest: 2, newest: 5 }, challenge })
    await until('the client says hello', () => line.last().sent.length > 0)
    expect(line.last().sent[0]).toMatchObject({ type: 'hello', protocol: 3 })
    expect(line.client.apart).toBeNull()
  })

  it('signs nothing for a relay that speaks only newer ones, says so once, and tries again every 30 s', () => {
    const line = driven()
    line.client.start()
    void line.client.request(aRecord())
    line.last().say({ type: 'challenge', protocol: newer, challenge })
    expect(line.client.apart).toBe('aleph-older')
    expect(line.last().sent).toEqual([])
    expect(line.last().closed).toBe(true)
    present(line.waits.at(-1)).then()
    line.last().say({ type: 'challenge', protocol: newer, challenge })
    expect(line.parted()).toBe(1)
    void line.client.request(aRecord())
    expect(line.waits.map((wait) => wait.ms)).toEqual([LONGEST_WAIT_MS, LONGEST_WAIT_MS])
  })

  it('names the relay as the older side, and sends what waited once the relay is updated', async () => {
    const line = driven('signs', () => 1, newer)
    line.client.start()
    void line.client.request(aRecord())
    line.last().say({ type: 'challenge', protocol: RELAY_PROTOCOLS, challenge })
    expect(line.client.apart).toBe('relay-older')
    present(line.waits.at(-1)).then()
    line.last().say({ type: 'challenge', protocol: newer, challenge })
    await until('the client says hello', () => line.last().sent.length > 0)
    line.last().say({ type: 'welcome', person: anaDesktop.person, device: anaDesktop.key, limits: LIMITS })
    expect(line.client.apart).toBeNull()
    expect(line.last().sent.map((message) => message.type)).toEqual(['hello', 'put-record'])
  })
})

describe('the heartbeat', () => {
  it('notices a silent line within 25 s, and a waiting change goes on the next line within 5 s of it', async () => {
    const line = timed()
    line.client.start()
    await line.last().welcome()
    void line.client.request(aRecord())
    const silent = line.last()
    line.time.advance(PING_AFTER_MS - 1)
    expect(pingsOf(silent)).toBe(0)
    line.time.advance(1)
    expect(pingsOf(silent)).toBe(1)
    line.time.advance(PONG_LIMIT_MS - 1)
    expect(silent.closed).toBe(false)
    line.time.advance(1)
    expect(silent.closed).toBe(true)
    expect(line.time.now()).toBe(25_000)

    line.time.advance(FIRST_WAIT_MS)
    expect(line.sockets).toHaveLength(2)
    await line.last().welcome()
    expect(line.last().sent.map((message) => message.type)).toEqual(['hello', 'put-record'])
    expect(line.time.now() - 25_000).toBeLessThanOrEqual(WAITING_WAIT_MS)
  })

  it('pings an idle line and keeps it up while it is answered', async () => {
    const line = timed()
    line.client.start()
    await line.last().welcome()
    for (let beats = 1; beats <= 40; beats++) {
      line.time.advance(PING_AFTER_MS)
      expect(pingsOf(line.last())).toBe(beats)
      line.last().say({ type: 'pong' })
    }
    // Any other frame counts too: a ping waits for 15 s with nothing received.
    line.time.advance(PING_AFTER_MS - 1)
    line.last().say({ type: 'presence', room: ROOM, device: anaDesktop.key, epoch: 0, bytes: 'AAAA' })
    line.time.advance(PING_AFTER_MS - 1)
    expect(pingsOf(line.last())).toBe(40)
    expect(line.sockets).toHaveLength(1)
    expect(line.client.online).toBe(true)
  })
})

/**
 * A link to the test's relay that holds each frame, either way, until the test
 * carries it, once `slow` is set: a slow line, on the test's own time.
 */
function slowLink() {
  const link = {
    slow: false,
    dials: 0,
    up: [] as Array<() => void>,
    down: [] as Array<() => void>,
    largest: 0,
    pings: 0,
    parts: 0,
    /** The parts handed to the client. */
    carried: 0,
    dial: (url: string): RelaySocket => {
      const real = webSocket(url)
      link.dials += 1
      link.up = []
      link.down = []
      const measured = (text: string): void => {
        link.largest = Math.max(link.largest, Buffer.byteLength(text))
        if (text.startsWith('{"type":"part",')) link.parts += 1
      }
      const through = (queue: Array<() => void>, pass: () => void): void => {
        if (link.slow) queue.push(pass)
        else pass()
      }
      const made: RelaySocket = {
        send: (text) => {
          measured(text)
          if (text === '{"type":"ping"}') link.pings += 1
          through(link.up, () => {
            real.send(text)
          })
        },
        close: () => {
          real.close()
        },
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
      }
      real.onmessage = (event) => {
        measured(String(event.data))
        through(link.down, () => {
          if (String(event.data).startsWith('{"type":"part",')) link.carried += 1
          made.onmessage?.(event)
        })
      }
      real.onclose = (event) => made.onclose?.(event)
      real.onerror = (event) => made.onerror?.(event)
      return made
    },
    /** Carries one frame each way, `ms` after the last, until `done`. */
    async carry(time: ReturnType<typeof timeline>, ms: number, done: () => boolean): Promise<void> {
      while (!done()) {
        time.advance(ms)
        link.up.shift()?.()
        await until('a frame is on its way down', () => link.down.length > 0 || done())
        link.down.shift()?.()
      }
    },
  }
  return link
}

/** A client of `device` through a slow link, on a time the test moves. */
function slowClient(address: string, device: Device) {
  const time = timeline()
  const link = slowLink()
  const heard: RelayEvent[] = []
  const client = relayClient({
    url: address,
    hello: (challenge) => Promise.resolve(makeRelayHello({ challenge, relay: address }, device.seed, device.proof)),
    on: (event) => heard.push(event),
    random: () => 1,
    wait: time.wait,
    limit: time.wait,
    dial: link.dial,
  })
  clients.push(client)
  const records = () => heard.flatMap((event) => (event.type === 'record' ? [Buffer.from(event.bytes, 'base64').length] : []))
  return { client, link, time, records }
}

/** A checkpoint of 5 MiB that covers the room's first `covers` records. */
const bigCheckpoint = (covers = 0): RelayRequest => asRequest(recordOf(anaDesktop, new Uint8Array(5 * 1024 * 1024).fill(1), covers))
/** The sealed bytes of `bigCheckpoint`: its 5 MiB, the nonce and the tag. */
const BIG_SEALED = 5 * 1024 * 1024 + 28

describe('a long message on a slow line', () => {
  // A frame of 256 KiB takes about 2 s at 1 Mbit/s; at 20 s each, the line pings while the parts arrive.
  it.each([2000, 20_000])(
    'sends a 5 MiB checkpoint in parts, one each %i ms, past the request’s 30 s, on one line',
    async (ms) => {
      relay = await startTestRelay()
      const ana = slowClient(relay.address, anaDesktop)
      ana.client.start()
      expect(await ana.client.request({ type: 'open', room: ROOM, control: openOf() })).toMatchObject({ ok: true, n: 1 })
      ana.link.slow = true
      const answers: RelayAnswer[] = []
      const from = ana.time.now()
      void ana.client.request(bigCheckpoint()).then((answer) => answers.push(answer))
      await ana.link.carry(ana.time, ms, () => answers.length > 0)
      expect(answers).toMatchObject([{ ok: true, n: 1 }])
      expect(ana.time.now() - from).toBeGreaterThan(REQUEST_LIMIT_MS)
      expect(ana.link.dials).toBe(1)
      // 7 MiB of base64 in frames of 256 KiB.
      expect(ana.link.parts).toBeGreaterThan(25)
      expect(ana.link.largest).toBeLessThanOrEqual(RELAY_FRAME_BYTES)
    },
    20_000,
  )

  /** Ana's room with Bea a member and a 5 MiB checkpoint in it, and Bea on a slow line about to follow. */
  async function aCheckpointForBea() {
    relay = await startTestRelay()
    const ana = clientOf(relay.address, anaDesktop)
    ana.client.start()
    await ana.client.request({ type: 'open', room: ROOM, control: openOf() })
    await ana.client.request({ type: 'put-control', room: ROOM, control: grantOf(beaLaptop.person, 'edit') })
    // A checkpoint is sent to a follower who lacks what it covers.
    expect(await ana.client.request(aRecord())).toMatchObject({ ok: true, n: 1 })
    expect(await ana.client.request(bigCheckpoint(1))).toMatchObject({ ok: true, n: 2 })
    const bea = slowClient(relay.address, beaLaptop)
    bea.client.start()
    await until('Bea is welcomed', () => bea.client.online)
    bea.link.slow = true
    bea.client.follow(ROOM, () => NOTHING_HEARD)
    return bea
  }

  it.each([2000, 20_000])(
    'takes a 5 MiB checkpoint whole from parts, one each %i ms, while the heartbeat keeps the line',
    async (ms) => {
      const bea = await aCheckpointForBea()
      await bea.link.carry(bea.time, ms, () => bea.records().length > 0)
      expect(bea.records()).toEqual([BIG_SEALED])
      expect(bea.time.now()).toBeGreaterThan(PING_AFTER_MS + PONG_LIMIT_MS)
      expect(bea.link.dials).toBe(1)
      expect(bea.link.largest).toBeLessThanOrEqual(RELAY_FRAME_BYTES)
      // Only parts that come more than 15 s apart leave the line time to ping.
      expect(bea.link.pings > 0).toBe(ms > PING_AFTER_MS)
    },
    20_000,
  )

  it('throws away a checkpoint cut off midway, and asks for it again', async () => {
    const bea = await aCheckpointForBea()
    await bea.link.carry(bea.time, 2000, () => bea.link.carried === 3)
    expect(bea.link.parts).toBeGreaterThan(3)
    expect(bea.records()).toEqual([])
    bea.client.drop()
    bea.link.slow = false
    bea.time.advance(FIRST_WAIT_MS)
    await until('Bea hears the checkpoint', () => bea.records().length > 0)
    expect(bea.records()).toEqual([BIG_SEALED])
    expect(bea.link.dials).toBe(2)
  }, 20_000)
})
