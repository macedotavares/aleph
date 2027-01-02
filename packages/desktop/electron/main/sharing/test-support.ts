// What the sharing service's tests share: people and computers with fixed
// keys, a workspace in a temporary folder with its index, a window's copy of
// a shared node's document, and a relay in the test's process.
//
// The keys are the parties of `packages/shared/fixtures/shared-node-vectors.json`,
// as the relay's tests use them: each seed is the SHA-256 of a text the file
// gives, so no seed is written here. Every name and every row is invented.

import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import {
  joinAnswerCard,
  makeJoinRequest,
  makeLinkJoin,
  makeMemberAccept,
  makeProfile,
  makeMemberLeave,
  makeRelayHello,
  makeInboxInvitation,
  makeWrap,
  openKeyWrap,
  openOwnerWrap,
  sealChange,
  sealReading,
  signInboxDelete,
  signInboxNote,
  signLinkKeep,
  signInboxRead,
  signProfile,
} from '@aleph/identity'
import { joinFolder, sharedFile, splitText } from '@aleph/org'
import {
  type ChangeSet,
  HOME_BLOCK_ID,
  ROOT_BLOCK_ID,
  SHARED_BLOCKS,
  SHARED_CHANGE_SECONDS,
  SHARED_MEMBERS,
  SHARED_TEXT,
  SHARED_TEXT_STYLES,
  hostTimeZone,
  type DeviceRemoval,
  type SignedProfile,
} from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import type { Device, Key } from '../../../../relay/src/test-support/parties.js'
import { openDatabase } from '../db/index.js'
import { loro, type Loro } from '../document/loro.js'
import { invitationCalls, type Actor } from '../identity/actor.js'
import { systemStore } from '../identity/key-store.js'
import { FakeSafeStorage } from '../identity/test-support.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderFolder } from '../org-sync/sync.js'
import { readFolderText } from '../org-sync/test-support.js'
import type { Ctx, WriteLinePort } from '../services/context.js'
import { createPlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import type { WorkspaceJobs } from '../workspace-jobs.js'
import type { PublicNodes } from './audience.js'
import type { SystemSignals } from './line-watch.js'
import { settleSharedNodes } from './manifest.js'
import { webSocket, type Dial, type RelaySocket, type Wait } from './relay-client.js'
import { REACH_MS } from './relay-lines.js'
import { SharingService, type SharingDeps, type SharingEvent } from './service.js'

export const ZONE = hostTimeZone()
const STAMP = '[2026-09-30 Wed 12:00]'
export const TRIP = '019b5a10-0000-7000-8000-00000000b001'
export const FERRY = '019b5a10-0000-7000-8000-00000000b002'
export const PACK = '019b5a10-0000-7000-8000-00000000b003'
export const MAPS = '019b5a10-0000-7000-8000-00000000b004'
export const NOTES = '019b5a10-0000-7000-8000-00000000b005'

/** A heading with its drawer, as the writer writes one. */
export const heading = (level: number, title: string, id: string): string =>
  `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

/** A trip plan under Home with three rows, and a row of the member's own beside it. */
export const TRIP_WORKSPACE =
  heading(1, 'Root', ROOT_BLOCK_ID) +
  heading(2, 'Home', HOME_BLOCK_ID) +
  heading(3, 'Trip plan', TRIP) +
  heading(4, 'Book the ferry', FERRY) +
  heading(4, 'Pack the maps', PACK) +
  heading(5, 'The harbour map', MAPS) +
  heading(3, 'Notes', NOTES)

/** A workspace with nothing but Home: a member's before they join. */
export const EMPTY_WORKSPACE = heading(1, 'Root', ROOT_BLOCK_ID) + heading(2, 'Home', HOME_BLOCK_ID)

/**
 * A computer that acts for its person with fixed keys: what the identity
 * service's actor answers, with the seeds held by the test. Its key store is
 * the identity's own over a fake of Electron's.
 */
export function testActor(
  person: Key,
  device: Device,
  name: string | null,
  options: {
    sheetConfirmed?: boolean
    /** The person's other computers, as the identity lists them when asked: none unless given. */
    devices?: () => readonly string[]
    /** Whether this computer holds the person's key, as one does where it was made or typed from the sheet: it does unless told otherwise. */
    holdsPersonKey?: boolean
    /** The removals this computer knows when asked: none unless given. */
    removals?: () => DeviceRemoval[]
  } = {},
): Actor {
  const store = systemStore(new FakeSafeStorage(), { api: 'async', platform: 'darwin' })
  const sign = (as: string): SignedProfile =>
    signProfile(makeProfile({ author: person.key, name: as, issuedAt: Date.parse('2026-12-20T09:00:00Z') }), device.seed, device.proof)
  let card = name === null ? null : sign(name)
  const removals = (): DeviceRemoval[] => options.removals?.() ?? []
  return {
    person: person.key,
    device: device.key,
    proof: device.proof,
    sheetConfirmed: options.sheetConfirmed ?? true,
    get devices() {
      return options.devices?.() ?? []
    },
    sealChange: (input, epochKey) => Promise.resolve(sealChange(input, epochKey, device.seed, device.proof)),
    sealReading: (input, epochKey) => Promise.resolve(sealReading(input, epochKey, device.seed, device.proof)),
    openWrap: (wrap) =>
      Promise.resolve(wrap.wrap.kind === 'device' ? openKeyWrap(wrap, device.seed) : options.holdsPersonKey === false ? null : openKeyWrap(wrap, person.seed)),
    openOwnerWrap(wrap, room) {
      if (wrap.kind === 'device') return Promise.resolve(wrap.subject === device.key ? openOwnerWrap(wrap, device.seed, room) : null)
      return Promise.resolve(wrap.subject === person.key && options.holdsPersonKey !== false ? openOwnerWrap(wrap, person.seed, room) : null)
    },
    async seal(bytes) {
      const sealed = await store.seal(bytes)
      return sealed.ok ? sealed.sealed : null
    },
    async unseal(sealed) {
      const opened = await store.open(sealed)
      if (!opened.ok) return null
      const bytes = opened.secret.use((held) => new Uint8Array(held))
      opened.secret.wipe()
      return bytes
    },
    wrap: (input) => Promise.resolve(makeWrap(input, device.seed, device.proof)),
    leave: (input) => Promise.resolve(makeMemberLeave(input, device.seed, device.proof)),
    accept: (input) => Promise.resolve(makeMemberAccept(input, device.seed, device.proof)),
    hello: (input) => Promise.resolve(makeRelayHello(input, device.seed, device.proof)),
    joinRequest: (input) => Promise.resolve(makeJoinRequest(input, device.seed, device.proof)),
    linkJoin: (input, linkSeed) => Promise.resolve(makeLinkJoin(input, linkSeed, device.seed, device.proof)),
    answerCard: (answer) => Promise.resolve(joinAnswerCard(answer, device.seed)),
    card: () => card,
    setName(as) {
      card = sign(as)
      return Promise.resolve(card)
    },
    removalsFor: removals,
    invite: (input) => Promise.resolve(makeInboxInvitation(input, device.seed, device.proof)),
    ...invitationCalls({
      device: device.key,
      withDevice: (task) => Promise.resolve(task(device.seed)),
      withPerson: (task) => Promise.resolve(options.holdsPersonKey === false ? null : task(person.seed)),
      removalsFor: removals,
    }),
    inboxNote: (input) => Promise.resolve(signInboxNote(input, device.seed, device.proof)),
    inboxRead: ({ domain, at }) => Promise.resolve(signInboxRead({ domain, person: person.key, askedAt: at, nonce: nonce() }, device.seed, device.proof)),
    keepLink: (input) => Promise.resolve(signLinkKeep(input, device.seed, device.proof)),
    inboxDelete: ({ at, ...named }) => Promise.resolve(signInboxDelete({ ...named, askedAt: at, nonce: nonce() }, device.seed, device.proof)),
  }
}

let nonces = 0
/** A nonce no other request of the test's run carries. */
const nonce = (): string => (nonces++).toString(16).padStart(64, '0')

/** The instance the tests' people hold handles on. */
export const TEST_INSTANCE = 'aleph.example'

/** An instance out of reach. */
const noInstance: typeof fetch = () => Promise.reject(new TypeError('no instance in this test'))

/** What the service is given of people in a test that names nobody by handle: app data under `root`, and no handle held. */
export const nobody = (root: string): SharingDeps['people'] => ({
  dir: join(root, 'app', 'identity'),
  home: () => TEST_INSTANCE,
  held: () => false,
  hold: () => undefined,
  fetch: noInstance,
})

/**
 * A wait a fiftieth as long as the one asked for: the service's 300 ms and 30 s pass in a test's time. The limit on a
 * relay's welcome passes in a second: a fiftieth of it is less than a busy machine takes to open a socket, and a share
 * then answers that the relay can't be reached (backlog #2411).
 */
export const quickWait: Wait = (ms, then) => {
  const handle = setTimeout(then, ms === REACH_MS ? 1000 : Math.ceil(ms / 50))
  return () => {
    clearTimeout(handle)
  }
}

/** A member's computer in a test: its workspace, its index, its service, and what the service told its windows. */
export interface Member {
  actor: Actor
  ctx: Ctx
  db: Database
  /** The workspace's folder. */
  folder: string
  /** The temporary folder that holds everything of this computer: the workspace and its app data. */
  root: string
  /** The workspace's folder in app data, where a shared node's own files are kept. */
  indexDir: string
  service: SharingService
  events: SharingEvent[]
  /** What the service noted: a step's name and a reason's name. */
  notes: string[]
  /** Cuts the line to the relay, and keeps it cut until `online`. */
  offline(): void
  online(): void
  /** How many sockets this computer opened. */
  dials(): number
  /** Says the index's rows changed, as the app's change sets do: a test writes them itself. */
  indexChanged(set?: ChangeSet): void
  /** Writes the index's files into the workspace's folder, as a save does. */
  saveFiles(): void
  /** The text of the shared node's file, as a save of this index writes it. */
  sharedFile(nodeId: string): string
  /** The index's text of a row. */
  text(id: string): string | undefined
  /**
   * Places a node someone shared in this person's outline, last under `parent`, as a clone into it does: a node joined
   * by its link or accepted by name lands in Network alone, in no file, until its person places it (docs/plans/network.md,
   * rule 13). Its place id.
   */
  place(nodeId: string, parent?: string): string
  /** A window that shows the node. */
  window(nodeId: string): TestWindow
  close(): Promise<void>
}

export interface MemberOptions {
  actor: Actor
  relay: string | null
  text: string
  clock: () => number
  roots: string[]
  writes?: () => boolean
  /** The service's notes go to the console, as they do in the app, for a test that captures it. */
  toConsole?: boolean
  /** The workspace's write line and a jobs host, with which a share of `from` rows or more runs as a large write in the jobs process. */
  big?: { line: WriteLinePort; jobs: WorkspaceJobs; from: number }
  /** A workspace that is open already, in place of one loaded from `text`: the same computer, started again. */
  workspace?: TestWorkspace
  /** This computer as the identity gives it at each call, in place of `actor`: null while its key is locked, a new one once its sheet is confirmed. */
  actorNow?: () => Actor | null
  /** What the system says of this computer's line out. */
  system?: SystemSignals
  /** The instance the test's people hold handles on (`testInstance` in `test-instance.ts`), and whether this person holds one. None unless given: nobody is found, and no inbox is read. */
  instance?: { fetch: typeof fetch; held?: boolean; home?: string }
  /** This person's public nodes, which the people in a shared one are told of. */
  publicNodes?: PublicNodes
  /** The service's timer, in place of the one that passes every wait in a fiftieth of its time. */
  wait?: Wait
  /** What this computer hears in place of a message its relay sends, as parsed JSON: none drops it, as a relay of another version would never send it, and others stand for a relay that lies. */
  hears?: (message: unknown) => unknown[]
}

/** A workspace of a test: its folder, its folder in app data and its index, under one temporary root. */
export interface TestWorkspace {
  root: string
  folder: string
  indexDir: string
  db: Database
  ctx: Ctx
}

/** A workspace loaded from `text`. Its folders go when the test removes `roots`; the test closes `db`. */
export function testWorkspace(text: string, roots: string[]): TestWorkspace {
  const root = mkdtempSync(join(tmpdir(), 'aleph-sharing-'))
  roots.push(root)
  const folder = join(root, 'workspace')
  const indexDir = join(root, 'app', 'workspaces', 'test')
  mkdirSync(folder, { recursive: true })
  mkdirSync(indexDir, { recursive: true })
  // The folder holds `home.org`, which is what makes it a workspace: a manifest is written into no other.
  writeFileSync(join(folder, 'home.org'), '')
  const db = openDatabase(indexDir)
  loadWorkspace(db, joinFolder(splitText(text, ZONE)).text, { zone: ZONE })
  return { root, folder, indexDir, db, ctx: { db, requestOrgSync: () => undefined, indexDir, folder, workspace: 'test' } }
}

/**
 * The workspace of another computer of the person of `first`: app data of its own, and a workspace loaded from a copy of
 * the folder `first` wrote, its manifests with it.
 */
export function copiedWorkspace(first: Member, roots: string[]): TestWorkspace {
  first.saveFiles()
  const root = mkdtempSync(join(tmpdir(), 'aleph-sharing-'))
  roots.push(root)
  const folder = join(root, 'workspace')
  const indexDir = join(root, 'app', 'workspaces', 'test')
  cpSync(first.folder, folder, { recursive: true })
  mkdirSync(indexDir, { recursive: true })
  const db = openDatabase(indexDir)
  loadWorkspace(db, readFolderText(folder), { zone: ZONE })
  // What an open does: a row for each shared node the files hold, in the state `found`.
  settleSharedNodes(db, folder)
  return { root, folder, indexDir, db, ctx: { db, requestOrgSync: () => undefined, indexDir, folder, workspace: 'test' } }
}

/**
 * The folder's sync, from one computer of a person's to another: who is blocked, the files of what was held back, and
 * the notes the computers leave each other, as `from` has them. `to` alone writes its own note, so a sync never brings
 * it an older copy of that one.
 */
export function carryFolder(from: Member, to: Member): void {
  mkdirSync(join(to.folder, '.aleph'), { recursive: true })
  const own = `${to.actor.device}.json`
  for (const name of ['people.json', 'inbox-held', 'inbox-notes']) {
    const [there, here] = [join(from.folder, '.aleph', name), join(to.folder, '.aleph', name)]
    if (name !== 'inbox-notes') rmSync(here, { recursive: true, force: true })
    if (existsSync(there)) cpSync(there, here, { recursive: true, filter: (source) => basename(source) !== own })
  }
}

/**
 * What the service is given of people: app data under `root`, and the test's instance when one was given, on which this
 * person holds a handle unless told otherwise. A computer told otherwise keeps the instance it is given to hold, as the
 * app does in `instances.json`.
 */
function peopleOf(root: string, instance: MemberOptions['instance']): SharingDeps['people'] {
  if (instance === undefined) return nobody(root)
  let [home, held] = [instance.home ?? TEST_INSTANCE, instance.held !== false]
  const hold = (domain: string): void => {
    ;[home, held] = [domain, true]
  }
  return { ...nobody(root), home: () => home, held: () => held, hold, fetch: instance.fetch }
}

/** `socket` as a computer that hears what `hears` makes of each of its relay's messages: the handler the line sets is wrapped as it is set. */
function heardOnly(socket: RelaySocket, hears: (message: unknown) => unknown[]): RelaySocket {
  let heard: RelaySocket['onmessage'] = null
  Object.defineProperty(socket, 'onmessage', {
    get: () => heard,
    set: (handler: RelaySocket['onmessage']) => {
      heard =
        handler === null
          ? null
          : (event) => {
              const text = typeof event.data === 'string' ? event.data : Buffer.from(event.data as ArrayBuffer).toString('utf8')
              for (const message of hears(JSON.parse(text) as unknown)) handler({ data: JSON.stringify(message) })
            }
    },
  })
  return socket
}

/** A member's computer over a workspace loaded from `text`. Its folders go when the test removes `roots`. */
export function member(options: MemberOptions): Member {
  const { root, folder, indexDir, db, ctx } = options.workspace ?? testWorkspace(options.text, options.roots)
  const { big } = options
  if (big !== undefined) ctx.line = big.line
  const events: SharingEvent[] = []
  const notes: string[] = []
  const windows: TestWindow[] = []
  let cut = false
  let dialled = 0
  const changes = new Set<(set: ChangeSet | null) => void>()
  const sockets = new Set<RelaySocket>()
  const dial: Dial = (url) => {
    if (cut) throw new Error('offline')
    dialled += 1
    const socket = webSocket(url)
    sockets.add(socket)
    return options.hears === undefined ? socket : heardOnly(socket, options.hears)
  }
  const service = new SharingService({
    on: true,
    actor: () => Promise.resolve(options.actorNow === undefined ? options.actor : options.actorNow()),
    getCtx: () => ctx,
    folder: () => folder,
    writesFiles: options.writes ?? (() => true),
    relayUrl: () => options.relay,
    asNoWindow: (fn) => fn(),
    announce: () => undefined,
    onChange: (heard) => {
      changes.add(heard)
      return () => changes.delete(heard)
    },
    emit(event) {
      events.push(event)
      if (event.kind === 'update') for (const window of windows) if (event.to.includes(window.id) && event.node === window.node) window.take(event.update)
    },
    clock: options.clock,
    people: peopleOf(root, options.instance),
    dial,
    wait: options.wait ?? quickWait,
    ...(options.system === undefined ? {} : { system: options.system }),
    ...(options.publicNodes === undefined ? {} : { publicNodes: options.publicNodes }),
    ...(big === undefined ? {} : { jobs: () => big.jobs, bigFrom: big.from }),
    ...(options.toConsole === true ? {} : { log: (line: string) => notes.push(line) }),
  })
  return {
    actor: options.actor,
    ctx,
    db,
    folder,
    root,
    indexDir,
    service,
    events,
    notes,
    offline() {
      cut = true
      for (const socket of sockets) socket.close()
      sockets.clear()
    },
    online() {
      cut = false
    },
    dials: () => dialled,
    indexChanged(set) {
      for (const heard of [...changes]) heard(set ?? null)
    },
    saveFiles() {
      for (const [path, text] of renderFolder(db).files) {
        mkdirSync(dirname(join(folder, path)), { recursive: true })
        writeFileSync(join(folder, path), text)
      }
    },
    sharedFile: (nodeId) => renderFolder(db).files.get(sharedFile(nodeId)) ?? '',
    text: (id) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined,
    place(nodeId, parent = HOME_BLOCK_ID) {
      const placed = createPlacement(ctx, nodeId, parent, positionAfterLast(db, parent)).id
      for (const heard of [...changes]) heard(null)
      return placed
    },
    window(nodeId) {
      const window = new TestWindow(service, nodeId, windows.length + 1)
      windows.push(window)
      return window
    },
    async close() {
      await service.stop()
      for (const window of windows) window.close()
      db.close()
    },
  }
}

/** A window's copy of a shared node's document, as step 7's hook will hold one: its own Loro peer, its own edits sent as it makes them. */
export class TestWindow {
  readonly doc: Loro.LoroDoc
  private readonly unsubscribe: () => void

  constructor(
    private readonly service: SharingService,
    readonly node: string,
    readonly id: number,
  ) {
    const opened = service.open(node, id)
    if (opened === null) throw new Error('the service holds no document of this node')
    this.doc = loro.LoroDoc.fromSnapshot(opened.snapshot)
    this.doc.configTextStyle(SHARED_TEXT_STYLES)
    this.doc.setRecordTimestamp(true)
    this.doc.setChangeMergeInterval(SHARED_CHANGE_SECONDS)
    this.unsubscribe = this.doc.subscribeLocalUpdates((bytes) => {
      service.update(node, id, bytes)
    })
  }

  private row<T>(id: string, read: (text: Loro.LoroText) => T): T {
    const blocks = this.doc.getMap(SHARED_BLOCKS)
    const record = blocks.get(id) as Loro.LoroMap | undefined
    const text = record?.get(SHARED_TEXT) as Loro.LoroText | undefined
    if (text === undefined) throw new Error(`the document holds no text of ${id}`)
    return read(text)
  }

  /** The row's characters, as the window's copy holds them. */
  text(id: string): string {
    return this.row(id, (text) => text.toString())
  }

  /**
   * Writes the record of a row made at the key, as the window's copy writes it before the edit is sent (SN2 step 4,
   * `shared-replica.ts`'s `make`): its times and its text, in the containers Loro names by the row's id. Sends it.
   */
  make(id: string, words: string, at: number): void {
    const blocks = this.doc.getMap(SHARED_BLOCKS)
    const record = blocks.ensureMergeableMap(id)
    const minute = Math.floor(at / 60_000) * 60_000
    record.set('created', minute)
    record.set('updated', minute)
    const text = record.ensureMergeableText(SHARED_TEXT)
    if (words !== '') text.insert(0, words)
    this.doc.commit({ origin: 'at-key' })
  }

  /** Types `words` into the row at `at`, and sends the edit. */
  type(id: string, at: number, words: string): void {
    this.row(id, (text) => {
      text.insert(Math.min(at, text.length), words)
    })
    this.doc.commit()
  }

  /** Deletes `length` characters of the row from `at`, and sends the edit. */
  erase(id: string, at: number, length: number): void {
    this.row(id, (text) => {
      const from = Math.min(at, text.length)
      text.delete(from, Math.min(length, text.length - from))
    })
    this.doc.commit()
  }

  /** Gives the row's characters from `start` to `end` the mark `key`, and sends the edit. */
  mark(id: string, start: number, end: number, key: 'bold' | 'italic' | 'underline' | 'strike'): void {
    this.row(id, (text) => {
      const to = Math.min(end, text.length)
      if (start < to) text.mark({ start, end: to }, key, true)
    })
    this.doc.commit()
  }

  /** Makes the row's characters from `start` to `end` bold, and sends the edit. */
  bold(id: string, start: number, end: number): void {
    this.mark(id, start, end, 'bold')
  }

  take(update: Uint8Array): void {
    this.doc.import(update)
  }

  /** The people whose cards this window's copy holds. */
  members(): string[] {
    return Object.keys(this.doc.getMap(SHARED_MEMBERS).toJSON() as Record<string, unknown>)
  }

  /** The whole document as this window holds it, its keys in order, for a comparison. */
  plain(): string {
    return canon(this.doc.toJSON())
  }

  close(): void {
    this.unsubscribe()
    this.doc.free()
  }
}

/** `value` as text, every object's keys in order, so two copies that hold the same compare equal. */
function canon(value: unknown): string {
  const ordered = (held: unknown): unknown =>
    Array.isArray(held)
      ? held.map(ordered)
      : typeof held === 'object' && held !== null
        ? Object.fromEntries(
            Object.entries(held)
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .map(([key, inner]) => [key, ordered(inner)]),
          )
        : held
  return JSON.stringify(ordered(value))
}

/** A node's document on a member's computer: each row's record, text with its marks and list, and the members' cards. */
export function documentOf(one: Member, nodeId: string): string {
  const document = one.service.peek(nodeId)?.document
  if (document === undefined) throw new Error('the member holds no document of the node')
  const rows = document
    .rows()
    .sort()
    .map((id) => ({ id, facts: document.facts(id), text: document.rowContent(id, () => 'a node'), children: document.children(id) }))
  const members = [...document.members()].sort(([a], [b]) => (a < b ? -1 : 1))
  return canon({ rows, members })
}

/** Waits until `holds` answers true, asking every few milliseconds; fails with `what` after `ms`. */
export async function until(what: string, holds: () => boolean | Promise<boolean>, ms = 8000): Promise<void> {
  // The wait is measured on the process's own clock: a test may pin `Date`.
  const end = performance.now() + ms
  for (;;) {
    if (await holds()) return
    if (performance.now() > end) throw new Error(`timed out waiting until ${what}`)
    await new Promise((done) => setTimeout(done, 5))
  }
}

/** The temporary folders a test made, removed. */
export function removeRoots(roots: string[]): void {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
}
