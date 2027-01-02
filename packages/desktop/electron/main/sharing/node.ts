// One shared node as this computer holds it while its workspace is open
// (docs/plans/shared-node.md, step 6): its document, its room's state,
// its keys, the windows that show it, and what it hears from its relay.
//
// Everything that changes the node runs on one line, `enqueue`, in the order
// it arrived: a message from the relay, a window's update, the answer to a
// request. Sealing, signing and the key store are asynchronous, and the
// line keeps their turns from crossing. A record number or a control number
// is written down only on that line, after what it names was taken.
//
// What the relay sends is checked here again, whatever the relay checked
// (`envelope.ts`). A record whose epoch's key this computer doesn't hold yet
// waits, with every record after it, for the wrap that brings the key.
//
// This file holds what the node takes. What it sends is `node-send.ts`, and
// what an owner's or a member's device does for others is `node-duties.ts`.

import { roleOf } from '@aleph/identity'
import type {
  DeviceRemoval,
  KeyWrap,
  MemberRole,
  PublicKeyHex,
  RelayErrorCode,
  RelayLimits,
  Roster,
  RoomControl,
  SharedNodePresence,
  SignedProfile,
} from '@aleph/shared'
import { sharedNodeOf } from '../db/shared-rows.js'
import type { Actor } from '../identity/actor.js'
import type { Ctx } from '../services/context.js'
import type { WorkspaceJobs } from '../workspace-jobs.js'
import { checkAndOpen, controlOf, Rosters, type TakenRecord } from './envelope.js'
import { stayOf } from './kept-copy-id.js'
import { setSharedNode } from './manifest.js'
import { afterRefusal, beginMend, checkpointLacks, countSpans, dropLostEpoch, knownControls } from './mend.js'
import { writeNodeKeys, writeNodeState, type HeardControl, type NodeKeys, type NodeState } from './node-store.js'
import type { Place } from './place.js'
import { Projection } from './projection.js'
import { Rows } from './translate.js'
import { CheckpointAway } from './checkpoint-away.js'
import { KeptSeed } from './seed-cut.js'
import { UnsentChanges } from './unsent.js'
import { NOTHING_HEARD, type RelayClient, type Heard, type RelayEvent, type Wait } from './relay-client.js'
import type { SharedDocument } from './shared-document.js'
import type { Touched } from './touched.js'

/** What the service tells the windows. */
export type SharingEvent =
  | { kind: 'update'; node: string; update: Uint8Array; to: number[] }
  | { kind: 'presence'; presence: SharedNodePresence; to: number[] }
  | { kind: 'changed' }

/** What a node reads of the service that holds it. */
export interface NodeHost {
  actor: Actor
  clock: () => number
  wait: Wait
  /** The open workspace's context. */
  ctx: () => Ctx
  /** The manifests the index's rooms name are written, where this computer writes the folder's files (D11). */
  manifests: () => void
  /** A node the workspace's document named was made in the index: its places in the outline, which waited for the block, are read again. */
  placed: () => void
  asNoWindow: <T>(fn: () => T) => T
  announce: () => void
  touched: () => Touched
  client: (relay: string) => RelayClient
  limits: (relay: string) => RelayLimits | null
  emit: (event: SharingEvent) => void
  /** The removals of devices this computer knows. */
  removals: () => readonly DeviceRemoval[]
  /** The person's other computers, approved and not removed, as the identity lists them now (D23). */
  devices: () => readonly PublicKeyHex[]
  /** Something was refused or failed: `what` names the step and `code` the reason. Neither holds a key, a link or a text. */
  note: (what: string, code: string) => void
  /** The node sends what it holds (`node-send.ts`). */
  pump: (node: LiveNode) => void
  /** Another computer's record number `n` was taken, so it typed last (`reading.ts`). */
  overtaken: (node: LiveNode, n: number) => void
  /** What a device does for the room's other members (`node-duties.ts`). */
  duty: (node: LiveNode, event: RelayEvent) => Promise<void>
  /** Where this person stands in the room after what was heard, and what the owner's computer owes it (`standing.ts`). `refused`: the relay turned this computer's follow away. */
  stand: (node: LiveNode, refused: boolean) => Promise<void>
  /** The relay answered this person's join by the node's link: they are in, or `refusal` says why not (`link-arrive.ts`). */
  joined: (node: LiveNode, refusal: RelayErrorCode | null) => void
  /** A joined node's document holds its rows: they are made in the index (`join.ts`). */
  land: (node: LiveNode) => Promise<void>
  /** The jobs process's host, null where there is none: every node's work is then done here. */
  jobs: () => WorkspaceJobs | null
  /** The rows from which a node's whole-document work runs in the jobs process or in slices (`BIG_NODE_ROWS`, fewer in a test). */
  bigFrom: number
}

/** A record as it waits for its turn: the relay's number and mark, the envelope, the sealed bytes, and for a checkpoint the last record it covers. */
interface HeldRecord {
  n: number
  mark: string
  covers?: number
  envelope: unknown
  sealed: Uint8Array
}

const STATE_WAIT_MS = 1000

export class LiveNode {
  readonly rosters = new Rosters()
  /** Those of the log it knows while it mends, with what it held before (`mend.ts`). */
  private readonly known = new Rosters()
  readonly windows = new Set<number>()
  readonly projection: Projection
  /** The node's rows kept in step between the index and the document (`translate.ts`). */
  readonly rows: Rows
  /** The records that wait for a content key, in the relay's order. */
  private readonly held: HeldRecord[] = []
  /** The highest record number the relay named to this computer, taken or not. */
  seen: number
  /** The relay refused a checkpoint for a reason another try meets again: none is written until the next start. */
  checkpointRefused = false
  /** A join's rows could not be made in this run, which an accept answers as failed (`join.ts`, `arrival.ts`). Also set where this person left the node as its copy was going live, so no row is made (`endings.ts`). */
  landRefused = false
  /** The relay refused an owner wrap for a reason another try meets again: none is sent until the next start (`node-send.ts`). */
  ownerWrapsRefused = false
  /**
   * Whether the relay said `caught-up` on the line that stands (docs/formats/shared-node.md, The line to a relay).
   * A follow replays the room's log in the order it was stored, so until then this computer holds a part of it, and
   * someone removed and named again has met the removal alone. This person's place in the roster is judged, and
   * anything that place decides is sent, only once it is true. A line that drops leaves it as it was: what was
   * judged holds for what is typed offline, and the next line judges again.
   */
  caughtUp = false
  /**
   * Where this computer stands in the node against the stay it holds, as the last judgement on the line that stands
   * found it (`standing.ts`, docs/plans/accepted-stay.md, R2): null until one ran on that line. Only a node that holds
   * signs an accept (`accepted.ts`) or answers an invitation (`inbox.ts`).
   */
  place: Place | null = null
  /** How the documents the relay lost went back on the line that stands, while the node mends (`mend.ts`): null until they did. */
  logBack: 'taken' | 'refused' | null = null
  /** The room's last record as the relay named it with `caught-up`, on the line that stands: null before it did. */
  upTo: number | null = null
  /** The relay refused this computer's follow on the line that stands. */
  turnedDown = false
  /** The room was asked for from its start on a line that follows it already: what arrives before its first document was sent before the relay read that. */
  private rereading = false
  /** The line on which a refused follow was last answered with what the relay may have lost. */
  private refusedOn = -1
  /** The lines this node's room was followed on, counted, so a `caught-up` said on a line that dropped counts for nothing. */
  private lineNo = 0
  /** The pass that sends what the node holds, while one runs (`node-send.ts`). */
  sending: Promise<void> = Promise.resolve()
  /** The rows the node was shared with as the jobs process cut them, while its first checkpoint isn't written (`seed-cut.ts`). */
  readonly seed: KeptSeed
  /** A later checkpoint's snapshot, while the jobs process cuts it and until it is sent (`checkpoint-away.ts`). */
  readonly away: CheckpointAway
  /** This computer's changes that wait for the relay, for the "not yet sent" mark. */
  readonly unsent: UnsentChanges
  private line: Promise<void> = Promise.resolve()
  private cancelSave: (() => void) | null = null
  private stopped = false

  constructor(
    readonly dir: string,
    readonly state: NodeState,
    readonly keys: NodeKeys,
    readonly document: SharedDocument,
    readonly host: NodeHost,
  ) {
    this.seen = state.heard.record
    this.seed = new KeptSeed(dir)
    this.away = new CheckpointAway(dir)
    this.unsent = new UnsentChanges({
      clock: host.clock,
      wait: host.wait,
      moved: () => {
        host.emit({ kind: 'changed' })
      },
    })
    this.own(document.peer)
    this.projection = new Projection({
      ctx: host.ctx,
      node: state.node,
      document,
      passing: (fn) => host.touched().passing(fn),
      asNoWindow: host.asNoWindow,
      announce: host.announce,
      merged: (peers, update) => {
        this.merged(peers, update)
      },
      failed: () => {
        host.note('projection', 'failed')
      },
      wait: host.wait,
    })
    this.rows = new Rows({
      ctx: host.ctx,
      node: state.node,
      document,
      device: host.actor.device,
      clock: host.clock,
      writes: () => this.state.role === 'edit',
      passing: (fn) => host.touched().passing(fn),
      asNoWindow: host.asNoWindow,
      announce: host.announce,
      merged: (peers, update) => {
        this.merged(peers, update)
      },
      texts: (ids) => {
        this.projection.mark(ids)
      },
      line: (task) => {
        void this.enqueue(task)
      },
      refused: (refused) => {
        host.touched().refuse(state.node, refused)
      },
      touched: () => {
        const db = host.ctx().db
        return host.touched().drainListsOf((id) => id === state.node || sharedNodeOf(db, id) === state.node)
      },
      wait: host.wait,
    })
  }

  get id(): string {
    return this.state.node
  }

  get room(): string {
    return this.state.room
  }

  /** The node was stopped: nothing more is taken or sent. */
  get closed(): boolean {
    return this.stopped
  }

  /** Runs `task` after everything queued before it. A task that throws is noted, and the line goes on. */
  enqueue(task: () => void | Promise<void>): Promise<void> {
    const run = this.line.then(async () => {
      if (!this.stopped) await task()
    })
    this.line = run.catch((error: unknown) => {
      this.host.note('task', error instanceof Error ? error.name : 'failed')
    })
    return this.line
  }

  /** Runs `task` on the line and answers what it gave: null when the node stopped first, or the task threw. */
  async run<T>(task: () => Promise<T>): Promise<T | null> {
    let out: T | null = null
    await this.enqueue(async () => {
      out = await task()
    })
    return out
  }

  /** Everything queued so far has run. A pass that sends may still wait for its relay's answer (`sending`). */
  idle(): Promise<void> {
    return this.line
  }

  /** The room's roster after every control document heard, or null before its open is. */
  roster(): Roster | null {
    return this.book.now(this.state.room, this.log, this.host.removals())
  }

  /** The roster with the documents this computer signed that still wait for the relay (`Rosters.said`): what its person last said. */
  said(): Roster | null {
    return this.book.said(this.state.room, this.log, this.state.pending, this.host.removals())
  }

  /** The rosters of the log this computer knows: a book of their own while it mends, since `rosters` holds those of the log heard. */
  private get book(): Rosters {
    return this.state.mending === undefined ? this.rosters : this.known
  }

  /** Every roster worked out is forgotten: the log was set aside, or changed otherwise than by a document more. */
  forgetRosters(): void {
    this.rosters.clear()
    this.known.clear()
  }

  /** The room's log as this computer knows it, with what it set aside while the node mends (`mend.ts`). */
  get log(): readonly HeardControl[] {
    return knownControls(this.state)
  }

  /** The epoch the room is in and its content key, when this person edits, the log that says so is whole and this computer holds the key. */
  writing(): { epoch: number; key: Uint8Array } | null {
    const roster = this.roster()
    if (roster === null || !this.caughtUp || roleOf(roster, this.host.actor.person) !== 'edit') return null
    const key = this.keys.epochs.get(roster.epoch)
    return key === undefined ? null : { epoch: roster.epoch, key }
  }

  /** Follows the room where the relay holds it, and sends what waits. */
  start(): void {
    const client = this.host.client(this.state.relay)
    if (this.state.opened) this.follow()
    client.start()
    // What a quit or a crash left unsent counts as one change, from now.
    this.unsent.note(Object.keys(this.state.own), this.document.counters(), this.state.own)
    // A key a stop left in the log alone is opened before anything is sealed.
    void this.enqueue(() => this.host.stand(this, false))
    this.host.pump(this)
  }

  /** Follows the room from what this computer holds of it, now and at every line after this one. */
  follow(): void {
    const { state } = this
    const from = (): Heard => ({ ...state.heard, marks: state.marks ?? NOTHING_HEARD.marks })
    this.host.client(state.relay).follow(state.room, from, () => this.settleLine())
  }

  /** What the lines before this one brought taken in. The records that wait for a key are let go: the relay sends them again after the last one taken. */
  private settleLine(): Promise<void> {
    return this.enqueue(() => {
      this.held.length = 0
      this.seen = this.state.heard.record
      this.rereading = false
    })
  }

  /** What was heard of the room was set aside (`beginMend`): nothing of it waits or counts any more. */
  startOver(): void {
    this.held.length = 0
    this.forgetRosters()
    this.caughtUp = false
    this.place = null
    this.logBack = null
    this.upTo = null
    this.checkpointRefused = false
  }

  /** Whether this is the first refusal of a follow on the line that stands. */
  firstRefusal(): boolean {
    if (this.refusedOn === this.lineNo) return false
    this.refusedOn = this.lineNo
    return true
  }

  /** The relay names this person in the room again after it refused the follow: another computer brought back what it had lost. */
  named(): void {
    if (!this.turnedDown) return
    this.turnedDown = false
    this.follow()
  }

  /** The line to the relay came up, and the room is followed again on it: the log counts as whole once the relay says so there. */
  lineUp(): void {
    this.lineNo += 1
    this.caughtUp = false
    this.place = null
    this.logBack = null
    this.upTo = null
    this.turnedDown = false
  }

  /** Whether the line to the relay is up, the log on it is whole, and this computer holds its stay there (R6 of docs/plans/accepted-stay.md). */
  get settled(): boolean {
    return this.place === 'holds' && this.caughtUp && this.host.client(this.state.relay).online
  }

  /** A message of this room from its relay. */
  hear(event: RelayEvent): void {
    if (event.type === 'record') this.seen = Math.max(this.seen, event.n)
    else if (event.type === 'went-back') this.seen = 0
    const line = this.lineNo
    void this.enqueue(() => this.take(event, line))
  }

  private async take(event: RelayEvent, line: number): Promise<void> {
    if (this.rereading && (event.type === 'control' || event.type === 'caught-up' || event.type === 'record')) {
      if (event.type !== 'control' || event.n !== 1) return
      this.rereading = false
    }
    if (event.type === 'control') await this.takeControl(event)
    else if (event.type === 'went-back') this.takeWentBack()
    else if (event.type === 'caught-up') await this.takeCaughtUp(event, line)
    else if (event.type === 'record') await this.takeRecord(event)
    else if (event.type === 'error') await this.takeError(event.code)
    else await this.host.duty(this, event)
  }

  /** The relay was put back to an older copy, and sends the room from its start after this. */
  private takeWentBack(): void {
    this.rereading = false
    beginMend(this)
  }

  /** A refusal of something this computer asked with no number: its follow, or presence. */
  private async takeError(code: string): Promise<void> {
    this.host.note('relay', code)
    // A follow the relay refused: what it handed over before says whether this person was taken out.
    if (code === 'not-allowed') await this.host.stand(this, true)
    if (code !== 'not-allowed' && code !== 'unknown-room') return
    this.turnedDown = true
    // Off the node's line, which typing goes through, since it waits for the relay.
    void afterRefusal(this, code).catch((error: unknown) => {
      this.host.note('put-back', error instanceof Error ? error.name : 'failed')
    })
  }

  /**
   * The relay said on the line `line` that it sent every control document it holds: this person's place is judged
   * (`standing.ts`), and what it decides goes.
   */
  private async takeCaughtUp(event: Extract<RelayEvent, { type: 'caught-up' }>, line: number): Promise<void> {
    if (line !== this.lineNo) return
    this.caughtUp = true
    this.turnedDown = false
    this.upTo = event.record.n
    // The relay holds fewer records than it acknowledged of this computer's own: it lost them, though it holds the last one heard.
    if (event.record.n < (this.state.sent?.n ?? 0)) {
      this.reread()
      return
    }
    this.settleRole()
    this.save()
    await this.host.stand(this, false)
    await this.landHeld()
    this.host.pump(this)
  }

  /** A node still joining whose stay was just judged to hold lands, with rows its document may hold already (`join.ts`). */
  private async landHeld(): Promise<void> {
    if (this.state.stage === 'joining' && this.place === 'holds') await this.host.land(this)
  }

  private async takeControl(event: Extract<RelayEvent, { type: 'control' }>): Promise<void> {
    const { state } = this
    if (event.n <= state.heard.control) return
    this.addControl(event, event.records, event.control)
    await dropLostEpoch(this, event.control)
    const check = controlOf(event.control, state.room, this.host.removals())
    if (!check.ok) this.host.note('control', check.reason)
    else if (check.purpose === 'wrap') await this.takeWrap(event.control as KeyWrap, check.person)
    this.settleRole()
    this.save()
    await this.drain()
    await this.host.stand(this, false)
    await this.landHeld()
    this.host.pump(this)
  }

  /**
   * A control document written into the log at its place in the relay's order. The windows are told: a control can
   * change the members and their roles, which they show, and they ask for nothing themselves.
   */
  addControl({ n, mark }: { n: number; mark: string | null }, records: number, control: RoomControl): void {
    const { controls, heard } = this.state
    if (controls.some((held) => held.n === n)) return
    let at = controls.length
    while (at > 0 && (controls[at - 1]?.n ?? 0) > n) at--
    controls.splice(at, 0, { n, records, control })
    if (n > heard.control) {
      heard.control = n
      this.keepMark('control', mark)
    }
    this.state.opened = true
    this.host.emit({ kind: 'changed' })
  }

  /** The mark of the last control document or record heard, which the next follow shows the relay. */
  private keepMark(log: 'control' | 'record', mark: string | null): void {
    this.state.marks = { ...(this.state.marks ?? NOTHING_HEARD.marks), [log]: mark }
  }

  /** A record number heard, with its mark, when it is the highest. */
  private heardRecord(n: number, mark: string | null): void {
    if (n <= this.state.heard.record) return
    this.state.heard.record = n
    this.keepMark('record', mark)
  }

  /** A wrap a member's device signed: opened when it is for this device or this person, and for an epoch whose key is still missing. */
  private async takeWrap(wrap: KeyWrap, signer: string | null): Promise<void> {
    const { actor } = this.host
    const { to, kind, epoch } = wrap.wrap
    const roster = this.roster()
    if (this.keys.epochs.has(epoch) || roster === null || signer === null || roleOf(roster, signer) === null) return
    if (to !== (kind === 'device' ? actor.device : actor.person)) return
    const key = await actor.openWrap(wrap)
    if (key === null) return
    this.keys.epochs.set(epoch, key)
    if (!(await writeNodeKeys(this.dir, actor, this.keys))) this.host.note('keys', 'key-store')
  }

  /** The number of the grant that began this person's membership, as the log held here names it (`stayOf`): 0 for the owner, whom no grant adds. */
  stay(): number {
    const holds = (control: RoomControl): boolean => controlOf(control, this.state.room, this.host.removals()).ok
    return stayOf(this.log, this.host.actor.person, holds) ?? 0
  }

  /**
   * This person's role and the owner, as the roster gives them, written where the index and the windows read them.
   * Nothing is judged from a part of the log: until the relay said `caught-up`, what was last written stands.
   */
  settleRole(): void {
    const roster = this.roster()
    if (roster === null || !this.caughtUp) return
    const role: MemberRole = roleOf(roster, this.host.actor.person) ?? 'view'
    if (this.state.role === role && this.state.owner === roster.owner) return
    this.state.role = role
    this.state.owner = roster.owner
    this.settleIndex()
    this.host.emit({ kind: 'changed' })
  }

  /**
   * The node's rows in the index, once the index holds its rows: this computer's own (`shared_nodes`), and its room
   * (`shared_rooms`), from which the computer that writes the files writes the manifest (`manifest.ts`).
   */
  settleIndex(): void {
    const { state } = this
    if (state.stage !== 'open') return
    setSharedNode(this.host.ctx().db, {
      node: state.node,
      room: state.room,
      relay: state.relay,
      role: state.role,
      owner: state.owner,
      openedAt: state.opened_at,
      state: 'open',
      theirs: state.owner !== this.host.actor.person,
      stay: this.stay(),
    })
    this.host.manifests()
  }

  private async takeRecord(event: Extract<RelayEvent, { type: 'record' }>): Promise<void> {
    const { heard, sent } = this.state
    if (event.n <= heard.record || this.held.some((held) => held.n === event.n)) return
    if (event.n === sent?.n && event.mark !== sent.mark) {
      // Another record has the number the relay gave one of this computer's: it lost that one.
      this.reread()
      return
    }
    this.held.push({
      n: event.n,
      mark: event.mark,
      envelope: event.envelope,
      sealed: new Uint8Array(Buffer.from(event.bytes, 'base64')),
      ...(event.covers === undefined ? {} : { covers: event.covers }),
    })
    await this.drain()
    this.host.pump(this)
  }

  /** Whether records wait for a key: no checkpoint is written over them. */
  get waiting(): boolean {
    return this.held.length > 0
  }

  /**
   * Takes the waiting records in order, up to the first whose key is still missing. A node open in the index takes
   * them in a turn of the write line, with what the index changed written into the document first (`translate.ts`).
   */
  private async drain(): Promise<void> {
    const { state } = this
    let took = false
    if (state.stage === 'joining') took = this.openHeld()
    else
      await this.rows.take(() => {
        took = this.openHeld()
        return took
      })
    if (!took) return
    this.document.save()
    this.saveSoon()
    if (state.stage === 'joining') await this.host.land(this)
  }

  /** The waiting records opened and taken into the document, in order, up to the first whose key is still missing: whether any was. */
  private openHeld(): boolean {
    let took = false
    for (let record = this.held[0]; record !== undefined; record = this.held[0]) {
      const opened = this.openOne(record)
      if (!opened.ok && (opened.reason === 'no-key' || opened.reason === 'no-roster')) {
        if (this.passCovered(record.n)) continue
        break
      }
      this.held.shift()
      const lost = opened.ok && this.apply(opened, record)
      if (!opened.ok) this.host.note('record', opened.reason)
      took = true
      if (lost) {
        this.reread()
        break
      }
      this.heardRecord(record.n, record.mark)
    }
    return took
  }

  /** One record through its checks, at its own place in the room's log. */
  private openOne(record: HeldRecord): TakenRecord {
    const { room, controls, peers } = this.state
    const removals = this.host.removals()
    return checkAndOpen(record, { room, controls, keys: this.keys.epochs, peers }, this.rosters.at(room, controls, record.n, removals), removals)
  }

  /**
   * Passes over the waiting records that a checkpoint behind them covers, when it opens: a room heard from its start
   * holds records from before this person was given a key, which no wrap will ever bring. Whether any was passed over.
   */
  private passCovered(n: number): boolean {
    const over = this.held.find((later) => later.covers !== undefined && later.covers >= n && this.openOne(later).ok)
    if (over?.covers === undefined) return false
    while ((this.held[0]?.n ?? Infinity) <= over.covers) this.held.shift()
    return true
  }

  /** The room asked for from its start, on a line that follows it already: a checkpoint showed that the relay lost what this computer holds (`checkpointLacks`). */
  private reread(): void {
    beginMend(this)
    this.seen = 0
    this.rereading = true
    this.follow()
  }

  /** A checked record taken into the document, written toward the index and shown to the windows. Whether it is a checkpoint that lacks what it covers, which the relay lost. */
  private apply(record: Extract<TakenRecord, { ok: true }>, { n, sealed, covers }: HeldRecord): boolean {
    const { state, document } = this
    const before = document.version()
    const lost = record.kind === 'checkpoint' && checkpointLacks(this, record.bytes, covers)
    let ids: string[]
    try {
      ids = document.take(record.bytes)
    } catch {
      // why: bytes Loro can't read change nothing; the record is passed over as a refused one is.
      this.host.note('record', 'unreadable')
      return false
    }
    if (state.mending !== undefined) countSpans(state.mending.room, record.bytes)
    // The signer's person was checked with the record; a checkpoint's table is another member's word, for devices never heard.
    const persons = (state.persons ??= {})
    persons[record.device] = record.author
    if (record.kind === 'update') {
      state.peers[record.peer] ??= record.device
      if (record.device !== this.host.actor.device) this.host.overtaken(this, n)
      state.since.records += 1
      state.since.bytes += sealed.length
    } else {
      for (const [peer, device] of Object.entries(record.peers)) state.peers[peer] ??= device
      for (const [device, person] of Object.entries(record.persons)) persons[device] ??= person
      state.since = { records: 0, bytes: 0 }
      // A snapshot this computer was cutting covers no more than the checkpoint just heard.
      this.away.drop()
    }
    if (!document.gainedSince(before)) return lost
    // A node still joining has no rows in the index: they are made from the document whole, once it holds them (`join.ts`).
    // An open one's rows are the take's to write (`translate.ts`), and their text the projection's.
    document.structureTaken()
    if (state.stage !== 'joining') this.projection.mark(ids)
    // What the document gained, which can be more than this record: operations that waited for the ones it brought
    // (a member's peers arrive as records of their own, in no order between them) land with it.
    if (this.windows.size > 0) this.show(document.updatesSince(before), null)
    return lost
  }

  /** An update sent to each window that shows the node, but the one it came from. */
  show(update: Uint8Array, from: number | null): void {
    const to = [...this.windows].filter((id) => id !== from)
    if (to.length > 0) this.host.emit({ kind: 'update', node: this.id, update, to })
  }

  /** A relay's answer to this computer's own record: its number was heard, when nothing waits before it. */
  acked({ n, mark }: { n: number; mark: string | null }, size: number): void {
    this.seen = Math.max(this.seen, n)
    this.state.sent = { n, mark }
    // One that came before the room's replay stands among records still to be heard.
    if (this.held.length === 0 && !this.rereading) this.heardRecord(n, mark)
    this.state.since.records += 1
    this.state.since.bytes += size
    this.saveSoon()
  }

  /** Edits another path made, merged into the document (D42): they are this computer's own operations, shown and sent as a window's are. */
  private merged(peers: readonly string[], update: Uint8Array): void {
    for (const peer of peers) this.own(peer)
    this.document.save()
    this.save()
    this.show(update, null)
    this.unsent.note(peers, this.document.counters(), this.state.own)
    this.host.pump(this)
  }

  /**
   * A member's card written into the document, so every member reads their name: this computer's own operation, which the
   * member's later edits stand on. A window without it would hold them back.
   */
  writeCard(card: SignedProfile): void {
    const before = this.document.version()
    this.document.setMember(card)
    this.document.save()
    this.show(this.document.updatesSince(before), null)
  }

  /** Names `peer` as this computer's own, before any of its operations is kept. */
  own(peer: string): void {
    this.state.own[peer] ??= 0
    const { actor } = this.host
    this.state.peers[peer] ??= actor.device
    const persons = (this.state.persons ??= {})
    persons[actor.device] = actor.person
  }

  /** The state written now. */
  save(): void {
    this.cancelSave?.()
    this.cancelSave = null
    writeNodeState(this.dir, this.state)
  }

  /** The state written within a second: the numbers heard, which a start that reads older ones only hears again. */
  saveSoon(): void {
    if (this.cancelSave !== null || this.stopped) return
    this.cancelSave = this.host.wait(STATE_WAIT_MS, () => {
      this.cancelSave = null
      this.save()
    })
  }

  /** The last write of the rows, the document and the state, then nothing more runs. */
  async stop(index: boolean): Promise<void> {
    await this.line
    // The lists that wait are settled while the node still takes its own changes.
    if (index)
      await this.rows.stop().catch(() => {
        this.host.note('rows', 'failed')
      })
    this.stopped = true
    this.unsent.stop()
    if (index)
      await this.projection.stop().catch(() => {
        this.host.note('projection', 'failed')
      })
    this.host.client(this.state.relay).unfollow(this.state.room)
    this.away.drop()
    this.save()
    this.document.close()
    for (const key of this.keys.epochs.values()) key.fill(0)
    this.keys.node?.fill(0)
  }
}
