import { format } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseInviteLink, present, type SharedNodeUpdate, type SharingResult, type SharingState } from '@aleph/shared'

// The sharing channels (docs/plans/shared-node.md, step 6) over a real
// service, a workspace in temp and step 4's relay in this process: never the
// real key store, the app's data or a relay elsewhere.

const registered = vi.hoisted(() => new Map<string, (event: unknown, ...args: unknown[]) => unknown>())
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => registered.set(channel, fn), on: () => {} },
}))

import loro from 'loro-crdt'
import { ana, anaDesktop, bea, beaLaptop } from '../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../relay/src/test-support/relay.js'
import { setAppPage } from './app-page'
import { DEV_NAME, RELEASE_NAME } from './channel'
import type { Actor } from './identity/actor'
import {
  RELAY_URL_VARIABLE,
  SHARING_CHANGED_CHANNEL,
  SHARING_UPDATE_CHANNEL,
  settleSharing,
  sharingWindowLoaded,
  startSharing,
  stopSharing,
  type SharingStart,
} from './sharing-ipc'
import {
  EMPTY_WORKSPACE,
  FERRY,
  TRIP,
  TRIP_WORKSPACE,
  member,
  removeRoots,
  testActor,
  testWorkspace,
  until,
  type Member,
  type TestWorkspace,
  nobody,
} from './sharing/test-support'

const PAGE = 'file:///Applications/Aleph.app/Contents/Resources/app.asar/out/renderer/index.html'
const roots: string[] = []
let relay: TestRelay | null = null
let workspace: TestWorkspace | null = null
let lines: string[] = []

beforeEach(() => {
  setAppPage(PAGE)
  registered.clear()
  lines = []
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(format(...args))
    })
  }
})

afterEach(async () => {
  await stopSharing()
  workspace?.db.close()
  workspace = null
  await relay?.close()
  relay = null
  vi.restoreAllMocks()
  removeRoots(roots)
})

/** A call from the app's own page, in the window `id`. */
const call = (channel: string, id: number, ...args: unknown[]): unknown =>
  present(registered.get(channel))(
    { senderFrame: { url: PAGE, parent: null }, sender: { id, once: (_event: string, listener: () => void) => closers.set(id, listener) } },
    ...args,
  )
/** What each window's closing runs. */
const closers = new Map<number, () => void>()

interface Rig {
  /** What each window was sent, by its id. */
  sent: Map<number, Array<[string, ...unknown[]]>>
  asked: { actor: number }
  start: (more?: Partial<SharingStart>) => void
}

/** The state the window `id` was sent last, undefined before it was sent one. */
const stateOf = (r: Rig, id: number): SharingState | undefined =>
  (r.sent.get(id) ?? [])
    .filter(([channel]) => channel === SHARING_CHANGED_CHANNEL)
    .map(([, state]) => state as SharingState)
    .at(-1)

/** Two windows over one workspace and one actor; `start` makes the app's call. */
function rig(appName: string, env: Record<string, string>, actor: Actor | null = testActor(ana, anaDesktop, 'Ana Lima')): Rig {
  const held = testWorkspace(TRIP_WORKSPACE, roots)
  workspace = held
  const sent = new Map<number, Array<[string, ...unknown[]]>>([
    [7, []],
    [8, []],
  ])
  const asked = { actor: 0 }
  const windows = [...sent.keys()].map((id) => ({
    webContents: {
      id,
      send: (channel: string, ...args: unknown[]) => {
        sent.get(id)?.push([channel, ...args])
      },
    },
  }))
  return {
    sent,
    asked,
    start: (more = {}) => {
      startSharing({
        people: nobody(held.root),
        appName,
        env,
        actor: () => {
          asked.actor += 1
          return Promise.resolve(actor)
        },
        getCtx: () => held.ctx,
        workspaceFolder: () => held.folder,
        writesFiles: () => true,
        asNoWindow: (fn) => fn(),
        announce: () => undefined,
        jobs: () => null,
        windows: () => windows,
        ...more,
      })
    },
  }
}

const CHANNELS: Record<string, { args: unknown[]; off: unknown }> = {
  'sharing:profile': { args: [], off: { ready: false, name: null, relay: null } },
  'sharing:set-name': { args: ['Ana Lima'], off: { ok: false, reason: 'off' } },
  'sharing:set-relay': { args: ['wss://relay.example'], off: { ok: false, reason: 'off' } },
  'sharing:awaited': { args: [], off: [] },
  'sharing:reach': { args: [], off: { ok: false, reason: 'off' } },
  'sharing:unreach': { args: [], off: null },
  'sharing:share': { args: [TRIP], off: { ok: false, reason: 'off' } },
  'sharing:invite': { args: [TRIP], off: { ok: false, reason: 'off' } },
  'sharing:cancel-invite': { args: [TRIP, 'ab'.repeat(16)], off: { ok: false, reason: 'off' } },
  'sharing:join': { args: ['aleph://join?x=1'], off: { ok: false, reason: 'off' } },
  'sharing:dismiss-join': { args: ['ab'.repeat(32)], off: null },
  'sharing:network': { args: [{ do: 'find', typed: '@bea' }], off: { ok: false, reason: 'off' } },
  'sharing:open': { args: [TRIP], off: null },
  'sharing:close': { args: [TRIP], off: null },
  'sharing:update': { args: [TRIP, new Uint8Array([1])], off: null },
  'sharing:presence': { args: [TRIP, new Uint8Array([1])], off: null },
  'sharing:later': { args: [TRIP, new Uint8Array([1]), [TRIP]], off: [] },
}

describe('sharing off', () => {
  it.each([
    ['the release channel', RELEASE_NAME, { ALEPH_IDENTITY: '1' }],
    ['the dev channel without its switch', DEV_NAME, {}],
  ])('%s: every channel answers its fixed answer, and nothing is made', async (_what, appName, env) => {
    const r = rig(appName, env)
    r.start()
    expect([...registered.keys()].sort()).toEqual(Object.keys(CHANNELS).sort())
    for (const [channel, { args, off }] of Object.entries(CHANNELS)) expect(await call(channel, 7, ...args)).toEqual(off)
    settleSharing()
    expect(r.asked.actor).toBe(0)
    expect([...r.sent.values()].flat()).toEqual([])
    expect(lines).toEqual([])
  })
})

describe('sharing on', () => {
  const on = async (): Promise<{ r: Rig; address: string }> => {
    relay = await startTestRelay()
    const r = rig(DEV_NAME, { ALEPH_IDENTITY: '1', [RELAY_URL_VARIABLE]: relay.address })
    r.start()
    return { r, address: relay.address }
  }

  it('a window shares a node, invites to it, opens it, and its edit reaches the other window alone', async () => {
    const { r, address } = await on()
    expect(await call('sharing:profile', 7)).toEqual({ ready: true, name: 'Ana Lima', relay: address })
    expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', () => stateOf(r, 7)?.nodes[0]?.opened === true)
    expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: false, reason: 'already-shared' })
    // This computer holds the node's document: no window waits for it.
    expect(await call('sharing:awaited', 7)).toEqual([])
    expect([...r.sent.values()].every((events) => events.some(([channel]) => channel === SHARING_CHANGED_CHANNEL))).toBe(true)

    const invited = (await call('sharing:invite', 7, TRIP)) as SharingResult<{ link: string; invitation: { id: string } }>
    if (!invited.ok) throw new Error('the invitation was refused')
    expect(parseInviteLink(invited.link)?.relay).toBe(address)
    // The answer came after the state it made: every window holds the invitation already.
    expect(stateOf(r, 8)?.nodes[0]?.invitations.map((one) => one.id)).toEqual([invited.invitation.id])
    expect(await call('sharing:cancel-invite', 7, TRIP, invited.invitation.id)).toEqual({ ok: true })

    // Two windows open the node; one types.
    const first = (await call('sharing:open', 7, TRIP)) as { snapshot: Uint8Array; role: string }
    const second = (await call('sharing:open', 8, TRIP)) as { snapshot: Uint8Array; role: string }
    expect(first.role).toBe('edit')
    expect(second.snapshot.length).toBeGreaterThan(0)
    const doc = loro.LoroDoc.fromSnapshot(first.snapshot)
    const edits: Uint8Array[] = []
    doc.subscribeLocalUpdates((bytes) => edits.push(bytes))
    const text = (doc.getMap('blocks').get(FERRY) as loro.LoroMap).get('text') as loro.LoroText
    text.insert(0, 'Today: ')
    doc.commit()
    expect(await call('sharing:update', 7, TRIP, edits[0])).toBeNull()
    const updates = (id: number): SharedNodeUpdate[] =>
      (r.sent.get(id) ?? []).filter(([channel]) => channel === SHARING_UPDATE_CHANNEL).map(([, update]) => update as SharedNodeUpdate)
    await until('the other window hears the edit', () => updates(8).length === 1)
    expect(updates(8)[0]?.node).toBe(TRIP)
    expect(updates(8)[0]?.update).toEqual(edits[0])
    expect(updates(7)).toEqual([])
    await until(
      'the index holds the words',
      () => workspace?.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(FERRY) === 'Today: Book the ferry',
    )

    // A window that closed its copy, or went, hears no more.
    expect(await call('sharing:close', 8, TRIP)).toBeNull()
    text.insert(0, 'Note: ')
    doc.commit()
    await call('sharing:update', 7, TRIP, edits[1])
    await until(
      'the index holds the words',
      () => workspace?.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(FERRY) === 'Note: Today: Book the ferry',
    )
    expect(updates(8)).toHaveLength(1)
    expect(closers.has(7)).toBe(true)
    closers.get(7)?.()

    // No line of the console holds the link or its secret.
    const secret = parseInviteLink(invited.link)?.secret ?? ''
    expect(secret).toHaveLength(64)
    expect(lines.filter((line) => line.includes(secret) || line.includes('aleph://join'))).toEqual([])
  }, 30_000)

  it('sends no window anything where nothing is shared, and a window that loads the last state', async () => {
    const { r } = await on()
    // The workspace opened, and the service read it: no window was sent anything, and none asked.
    expect(await call('sharing:awaited', 7)).toEqual([])
    expect([...r.sent.values()].flat()).toEqual([])
    const loaded: unknown[][] = []
    const loading = { webContents: { id: 9, send: (...args: unknown[]) => loaded.push(args) } }
    sharingWindowLoaded(loading)
    expect(loaded).toEqual([])

    // A share answers once both windows hold the node.
    expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: true })
    for (const id of [7, 8]) expect(stateOf(r, id)?.nodes.map((node) => node.node)).toEqual([TRIP])
    // A window that loads now is sent what the others were.
    sharingWindowLoaded(loading)
    expect(loaded).toEqual([[SHARING_CHANGED_CHANNEL, stateOf(r, 7)]])
    // Nothing once the service stopped.
    await stopSharing()
    sharingWindowLoaded(loading)
    expect(loaded).toHaveLength(1)
  }, 30_000)

  it('sends the windows a member who joined, once the relay holds the grant that lets her in', async () => {
    const { r, address } = await on()
    expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', () => stateOf(r, 7)?.nodes[0]?.opened === true)
    const invited = (await call('sharing:invite', 7, TRIP)) as SharingResult<{ link: string }>
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    // Bea, on her own computer: her service, her workspace, the same relay.
    const b: Member = member({ actor: testActor(bea, beaLaptop, 'Bea Sousa'), relay: address, text: EMPTY_WORKSPACE, clock: () => Date.now(), roots })
    try {
      expect(await b.service.join(invited.link)).toEqual({ ok: true })
      await until('Bea holds the node', async () => (await b.service.nodes()).length === 1)
      // Ana's windows ask nothing again: the grant that let Bea in changed the members, which sends them the state.
      await until('Ana’s windows were sent Bea', () => stateOf(r, 7)?.nodes[0]?.members.length === 2)
      for (const id of [7, 8]) expect(stateOf(r, id)?.nodes[0]?.members.map((one) => one.person)).toEqual([ana.key, bea.key])
    } finally {
      await b.close()
    }
  }, 30_000)

  it('sends the windows the state again once an invitation has ended, without it', async () => {
    // `Date` is the test's from the start, so the service's clock and the router's wait both read it.
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const later = vi.spyOn(globalThis, 'setTimeout')
      const { r } = await on()
      expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: true })
      await until('the relay holds the room', () => stateOf(r, 7)?.nodes[0]?.opened === true)
      const invited = (await call('sharing:invite', 7, TRIP)) as SharingResult<{ link: string }>
      if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
      const shown = present(stateOf(r, 7)?.nodes[0]?.invitations[0])
      // The one wait set for its end: seven days and a second.
      const atEnd = later.mock.calls.filter(([, ms]) => (ms ?? 0) > 6 * 24 * 60 * 60 * 1000)
      expect(atEnd).toHaveLength(1)
      // Seven days and a moment later, the wait ends: the windows are sent the node without its invitation.
      vi.setSystemTime(Date.parse(shown.ends_at) + 2000)
      const [fire] = present(atEnd[0])
      if (typeof fire !== 'function') throw new Error('the wait runs no function')
      fire()
      await until('the windows were sent the node without it', () => stateOf(r, 7)?.nodes[0]?.invitations.length === 0)
      expect(stateOf(r, 8)?.nodes[0]?.invitations).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  }, 30_000)

  it('a link that isn’t one is refused with a reason, and reaches no log', async () => {
    await on()
    const link = `aleph://join?r=nowhere&s=${'ef'.repeat(32)}`
    expect(await call('sharing:join', 7, link)).toEqual({ ok: false, reason: 'bad-link' })
    expect(lines.filter((line) => line.includes('efef') || line.includes('aleph://'))).toEqual([])
  })

  it('a call that fails answers that it failed and logs the error’s name alone', async () => {
    relay = await startTestRelay()
    const r = rig(DEV_NAME, { ALEPH_IDENTITY: '1', [RELAY_URL_VARIABLE]: relay.address })
    const link = `aleph://join?s=${'ef'.repeat(32)}`
    r.start({
      getCtx: () => {
        throw new TypeError(`could not read ${link}`)
      },
    })
    expect(await call('sharing:join', 7, link)).toEqual({ ok: false, reason: 'failed' })
    expect([...r.sent.values()].flat()).toEqual([])
    expect(lines.some((line) => line.includes('[sharing] sharing:join failed (TypeError)'))).toBe(true)
    expect(lines.filter((line) => line.includes('efef') || line.includes('aleph://'))).toEqual([])
  })

  it('an identity that can’t be asked answers as none, and its error reaches no log', async () => {
    relay = await startTestRelay()
    const r = rig(DEV_NAME, { ALEPH_IDENTITY: '1', [RELAY_URL_VARIABLE]: relay.address })
    const link = `aleph://join?s=${'ef'.repeat(32)}`
    r.start({ actor: () => Promise.reject(new TypeError(`could not read ${link}`)) })
    expect(await call('sharing:join', 7, link)).toMatchObject({ ok: false })
    expect(await call('sharing:share', 7, TRIP)).toMatchObject({ ok: false })
    expect(lines.filter((line) => line.includes('efef') || line.includes('aleph://'))).toEqual([])
  })

  it('answers no identity until this computer can sign, and asks again at each call', async () => {
    relay = await startTestRelay()
    const r = rig(DEV_NAME, { ALEPH_IDENTITY: '1', [RELAY_URL_VARIABLE]: relay.address }, null)
    r.start()
    expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: false, reason: 'no-identity' })
    expect(await call('sharing:profile', 7)).toEqual({ ready: false, name: null, relay: relay.address })
    expect(r.asked.actor).toBeGreaterThan(1)
  })

  // Settings › Sharing (step 9, D40).
  it('takes the relay Settings keeps over the environment’s, refuses an unusable one, and goes back when cleared', async () => {
    let saved: string | null = null
    const r = rig(DEV_NAME, { ALEPH_IDENTITY: '1', [RELAY_URL_VARIABLE]: 'wss://relay.example' })
    r.start({
      savedRelay: {
        read: () => saved,
        write: (url) => {
          saved = url
        },
      },
    })
    expect(await call('sharing:profile', 7)).toMatchObject({ relay: 'wss://relay.example' })
    expect(await call('sharing:set-relay', 7, ' wss://other.example ')).toEqual({ ok: true })
    expect(saved).toBe('wss://other.example')
    expect(await call('sharing:profile', 7)).toMatchObject({ relay: 'wss://other.example' })
    for (const id of [7, 8]) expect(r.sent.get(id)).toContainEqual([SHARING_CHANGED_CHANNEL, { nodes: [], joins: [], requests: [], people: [], ended: [] }])
    expect(await call('sharing:set-relay', 7, 'ws://relay.example')).toEqual({ ok: false, reason: 'no-relay' })
    expect(saved).toBe('wss://other.example')
    expect(await call('sharing:set-relay', 7, '')).toEqual({ ok: true })
    expect(saved).toBeNull()
    expect(await call('sharing:profile', 7)).toMatchObject({ relay: 'wss://relay.example' })
  })

  it('hands the service what the system says of the line out', async () => {
    relay = await startTestRelay()
    const r = rig(DEV_NAME, { ALEPH_IDENTITY: '1', [RELAY_URL_VARIABLE]: relay.address })
    const onWake = vi.fn()
    r.start({ system: { onWake, online: () => true } })
    expect(onWake).toHaveBeenCalledOnce()
  })

  it('names each member from the card in the node’s document', async () => {
    const { r } = await on()
    expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: true })
    expect(stateOf(r, 7)?.nodes[0]?.members).toEqual([{ person: ana.key, role: 'edit', name: 'Ana Lima' }])
  })

  it('names no relay when the environment’s address is one the app wouldn’t connect to', async () => {
    const r = rig(DEV_NAME, { ALEPH_IDENTITY: '1', [RELAY_URL_VARIABLE]: 'ws://relay.example/v1/relay' })
    r.start()
    expect(await call('sharing:profile', 7)).toEqual({ ready: true, name: 'Ana Lima', relay: null })
    expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: false, reason: 'no-relay' })
  })

  it('refuses a call from outside the app’s page, and arguments out of their form, quoting neither', async () => {
    await on()
    const share = present(registered.get('sharing:join'))
    expect(() => share({ senderFrame: { url: 'https://elsewhere.example/', parent: null }, sender: { id: 7 } }, 'aleph://join?x=1')).toThrow(/Aleph's own page/)
    expect(() => call('sharing:share', 7, '../../home.org')).toThrow(/named by its id/)
    expect(() => call('sharing:update', 7, TRIP, 'not bytes')).toThrow(/as its bytes/)
    expect(() => call('sharing:join', 7, 7)).toThrow(/must be text/)
  })

  it('answers as off once it is stopped', async () => {
    await on()
    expect(await call('sharing:share', 7, TRIP)).toEqual({ ok: true })
    await stopSharing()
    for (const [channel, { args, off }] of Object.entries(CHANNELS)) expect(await call(channel, 7, ...args)).toEqual(off)
  }, 30_000)
})
