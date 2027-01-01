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
import type { DeviceRemoval, KeyWrap, MemberRole, PublicKeyHex, RelayLimits, Roster, RoomControl, SharedNodePresence, SignedProfile } from '@aleph/shared'
import { sharedNodeOf } from '../db/shared-rows.js'
import type { Actor } from '../identity/actor.js'
import type { Ctx } from '../services/context.js'
import type { WorkspaceJobs } from '../workspace-jobs.js'
import { checkAndOpen, controlOf, Rosters, type TakenRecord } from './envelope.js'
import { stayOf } from './kept-copy-id.js'
import { setSharedNode } from './manifest.js'
import { writeNodeKeys, writeNodeState, type NodeKeys, type NodeState } from './node-store.js'
import type { Place } from './place.js'
import { Projection } from './projection.js'
import { Rows } from './translate.js'
import { CheckpointAway } from './checkpoint-away.js'
import { KeptSeed } from './seed-cut.js'
import { UnsentChanges } from './unsent.js'
import type { RelayClient, RelayEvent, Wait } from './relay-client.js'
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
  /** What a device does for the room's other members (`node-duties.ts`). */
  duty: (node: LiveNode, event: RelayEvent) => Promise<void>
  /** Where this person stands in the room after what was heard, and what the owner's computer owes it (`standing.ts`). `refused`: the relay turned this computer's follow away. */
  stand: (node: LiveNode, refused: boolean) => Promise<void>
  /** A joined node's document holds its rows: they are made in the index (`join.ts`). */
  land: (node: LiveNode) => Promise<void>
  /** The jobs process's host, null where there is none: every node's work is then done here. */
  jobs: () => WorkspaceJobs | null
  /** The rows from which a node's whole-document work runs in the jobs process or in slices (`BIG_NODE_ROWS`, fewer in a test). */
  bigFrom: number
}

/** A record as it waits for its turn: the relay's number, the envelope, the sealed bytes. */
interface HeldRecord {
  n: number
  envelope: unknown
  sealed: Uint8Array
}

const STATE_WAIT_MS = 1000

export class LiveNode {
  readonly rosters = new Rosters()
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
    return this.rosters.now(this.state.room, this.state.controls, this.host.removals())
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
    if (this.state.opened) client.follow(this.state.room, () => this.state.heard)
    client.start()
    // What a quit or a crash left unsent counts as one change, from now.
    this.unsent.note(Object.keys(this.state.own), this.document.counters(), this.state.own)
    // A key a stop left in the log alone is opened before anything is sealed.
    void this.enqueue(() => this.host.stand(this, false))
    this.host.pump(this)
  }

  /** The line to the relay came up, and the room is followed again on it: the log counts as whole once the relay says so there. */
  lineUp(): void {
    this.lineNo += 1
    this.caughtUp = false
    this.place = null
  }

  /** Whether the line to the relay is up, the log on it is whole, and this computer holds its stay there (R6 of docs/plans/accepted-stay.md). */
  get settled(): boolean {
    return this.place === 'holds' && this.caughtUp && this.host.client(this.state.relay).online
  }

  /** A message of this room from its relay. */
  hear(event: RelayEvent): void {
    if (event.type === 'record') this.seen = Math.max(this.seen, event.n)
    const line = this.lineNo
    void this.enqueue(() => this.take(event, line))
  }

  private async take(event: RelayEvent, line: number): Promise<void> {
    if (event.type === 'control') await this.takeControl(event)
    else if (event.type === 'caught-up') await this.takeCaughtUp(line)
    else if (event.type === 'record') await this.takeRecord(event)
    else if (event.type === 'error') {
      this.host.note('relay', event.code)
      // A follow the relay refused: what it handed over before says whether this person was taken out.
      if (event.code === 'not-allowed') await this.host.stand(this, true)
    } else await this.host.duty(this, event)
  }

  /**
   * The relay said on the line `line` that it sent every control document it holds: this person's place is judged
   * (`standing.ts`), and what it decides goes.
   */
  private async takeCaughtUp(line: number): Promise<void> {
    if (line !== this.lineNo) return
    this.caughtUp = true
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
    this.addControl(event.n, event.records, event.control)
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
  addControl(n: number, records: number, control: NodeState['controls'][number]['control']): void {
    const { controls, heard } = this.state
    if (controls.some((held) => held.n === n)) return
    let at = controls.length
    while (at > 0 && (controls[at - 1]?.n ?? 0) > n) at--
    controls.splice(at, 0, { n, records, control })
    heard.control = Math.max(heard.control, n)
    this.state.opened = true
    this.host.emit({ kind: 'changed' })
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
    return stayOf(this.state.controls, this.host.actor.person, holds) ?? 0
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
    if (event.n <= this.state.heard.record || this.held.some((held) => held.n === event.n)) return
    this.held.push({ n: event.n, envelope: event.envelope, sealed: new Uint8Array(Buffer.from(event.bytes, 'base64')) })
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
    const { state } = this
    let took = false
    for (let record = this.held[0]; record !== undefined; record = this.held[0]) {
      const roster = this.rosters.at(state.room, state.controls, record.n, this.host.removals())
      const opened = checkAndOpen(
        record,
        { room: state.room, controls: state.controls, keys: this.keys.epochs, peers: state.peers },
        roster,
        this.host.removals(),
      )
      if (!opened.ok && (opened.reason === 'no-key' || opened.reason === 'no-roster')) break
      this.held.shift()
      if (opened.ok) this.apply(opened, record.sealed.length)
      else this.host.note('record', opened.reason)
      state.heard.record = Math.max(state.heard.record, record.n)
      took = true
    }
    return took
  }

  /** A checked record taken into the document, written toward the index and shown to the windows. */
  private apply(record: Extract<TakenRecord, { ok: true }>, size: number): void {
    const { state, document } = this
    const before = document.version()
    let ids: string[]
    try {
      ids = document.take(record.bytes)
    } catch {
      // why: bytes Loro can't read change nothing; the record is passed over as a refused one is.
      this.host.note('record', 'unreadable')
      return
    }
    // The signer's person was checked with the record; a checkpoint's table is another member's word, for devices never heard.
    const persons = (state.persons ??= {})
    persons[record.device] = record.author
    if (record.kind === 'update') {
      state.peers[record.peer] ??= record.device
      state.since.records += 1
      state.since.bytes += size
    } else {
      for (const [peer, device] of Object.entries(record.peers)) state.peers[peer] ??= device
      for (const [device, person] of Object.entries(record.persons)) persons[device] ??= person
      state.since = { records: 0, bytes: 0 }
      // A snapshot this computer was cutting covers no more than the checkpoint just heard.
      this.away.drop()
    }
    if (!document.gainedSince(before)) return
    // A node still joining has no rows in the index: they are made from the document whole, once it holds them (`join.ts`).
    // An open one's rows are the take's to write (`translate.ts`), and their text the projection's.
    document.structureTaken()
    if (state.stage !== 'joining') this.projection.mark(ids)
    // What the document gained, which can be more than this record: operations that waited for the ones it brought
    // (a member's peers arrive as records of their own, in no order between them) land with it.
    if (this.windows.size > 0) this.show(document.updatesSince(before), null)
  }

  /** An update sent to each window that shows the node, but the one it came from. */
  show(update: Uint8Array, from: number | null): void {
    const to = [...this.windows].filter((id) => id !== from)
    if (to.length > 0) this.host.emit({ kind: 'update', node: this.id, update, to })
  }

  /** A relay's answer to this computer's own record: its number was heard, when nothing waits before it. */
  acked(n: number, size: number): void {
    this.seen = Math.max(this.seen, n)
    if (this.held.length === 0) this.state.heard.record = Math.max(this.state.heard.record, n)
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
