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
import type { DeviceRemoval, KeyWrap, MemberRole, PublicKeyHex, RelayLimits, Roster, SharedNodePresence } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import type { Ctx } from '../services/context.js'
import type { WorkspaceJobs } from '../workspace-jobs.js'
import { checkAndOpen, controlOf, Rosters, type TakenRecord } from './envelope.js'
import { setSharedNode } from './manifest.js'
import { writeNodeKeys, writeNodeState, type NodeKeys, type NodeState } from './node-store.js'
import { Projection } from './projection.js'
import { CheckpointAway } from './checkpoint-away.js'
import { KeptSeed } from './seed-cut.js'
import { UnsentChanges } from './unsent.js'
import type { RelayClient, RelayEvent, Wait } from './relay-client.js'
import { LastRelease } from './last-release.js'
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
  /** `person`'s Aleph said the node is theirs, or asked whose it is (`accepted.ts`). */
  here: (node: LiveNode, person: PublicKeyHex) => void
  /** A change of `person`'s arrived. */
  took: (node: LiveNode, person: PublicKeyHex) => void
  /** A joined node's document holds its rows: they are made in the index (`join.ts`). */
  land: (node: LiveNode) => Promise<void>
  /** The node ended here (`LiveNode.end`): one nobody placed goes. */
  ended: (node: LiveNode) => void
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
/** How long after a removal is read a grant may still follow it in a replay of the log. */
const REPLAY_MS = 400

export class LiveNode {
  readonly rosters = new Rosters()
  readonly windows = new Set<number>()
  readonly projection: Projection
  /** The records that wait for a content key, in the relay's order. */
  private readonly held: HeldRecord[] = []
  /** The highest record number the relay named to this computer, taken or not. */
  seen: number
  /** The relay refused a checkpoint for a reason another try meets again: none is written until the next start. */
  checkpointRefused = false
  /** A join's rows could not be made in this run: the next start tries again (`join.ts`). */
  landRefused = false
  /** The relay refused an owner wrap for a reason another try meets again: none is sent until the next start (`node-send.ts`). */
  ownerWrapsRefused = false
  /** This computer said on this line that the node is here (`accepted.ts`). */
  greeted = false
  /** The pass that sends what the node holds, while one runs (`node-send.ts`). */
  sending: Promise<void> = Promise.resolve()
  /** The rows the node was shared with as the jobs process cut them, while its first checkpoint isn't written (`seed-cut.ts`). */
  readonly seed: KeptSeed
  /** A later checkpoint's snapshot, while the jobs process cuts it and until it is sent (`checkpoint-away.ts`). */
  readonly away: CheckpointAway
  /** What someone who came by a view link sees: the last release (`last-release.ts`). */
  readonly release: LastRelease
  /** This computer's changes that wait for the relay, for the "not yet sent" mark. */
  readonly unsent: UnsentChanges
  private line: Promise<void> = Promise.resolve()
  private cancelEnd: (() => void) | null = null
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
    this.release = new LastRelease(dir, state, document, host.actor.person)
    this.unsent = new UnsentChanges({
      clock: host.clock,
      wait: host.wait,
      moved: () => {
        host.emit({ kind: 'changed' })
      },
    })
    state.own[document.peer] ??= 0
    state.peers[document.peer] ??= host.actor.device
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

  /** The epoch the room is in and its content key, when this person edits and this computer holds the key. */
  writing(): { epoch: number; key: Uint8Array } | null {
    const roster = this.roster()
    if (roster === null || roleOf(roster, this.host.actor.person) !== 'edit') return null
    const key = this.keys.epochs.get(roster.epoch)
    return key === undefined ? null : { epoch: roster.epoch, key }
  }

  client(): RelayClient {
    return this.host.client(this.state.relay)
  }

  /** Follows the room where the relay holds it, and sends what waits. */
  start(): void {
    const client = this.host.client(this.state.relay)
    if (this.state.opened && this.state.ended === undefined) client.follow(this.state.room, () => this.state.heard)
    client.start()
    // What a quit or a crash left unsent counts as one change, from now.
    this.unsent.note(Object.keys(this.state.own), this.document.counters(), this.state.own)
    this.host.pump(this)
  }

  /** A message of this room from its relay. */
  hear(event: RelayEvent): void {
    if (event.type === 'record') this.seen = Math.max(this.seen, event.n)
    void this.enqueue(() => this.take(event))
  }

  private async take(event: RelayEvent): Promise<void> {
    if (event.type === 'control') await this.takeControl(event)
    else if (event.type === 'record') await this.takeRecord(event)
    else if (event.type === 'error') {
      // A member the owner removed while this computer was away hears it as a refusal to follow.
      if (event.code === 'not-allowed') this.end()
      this.host.note('relay', event.code)
    } else await this.host.duty(this, event)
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

  /** This person's role and the owner, as the roster gives them, written where the index and the windows read them. */
  settleRole(): void {
    const roster = this.roster()
    if (roster === null) return
    const mine = roleOf(roster, this.host.actor.person)
    const role: MemberRole = mine ?? 'view'
    if (mine === null) {
      if (this.state.member === true) this.endSoon()
    } else {
      this.state.member = true
      if (this.state.ended !== undefined) this.resume()
    }
    if (this.state.role === role && this.state.owner === roster.owner) return
    this.state.role = role
    this.state.owner = roster.owner
    this.settleIndex()
    this.host.emit({ kind: 'changed' })
  }

  /**
   * Ends the node when this person is still out of it in a moment. A replay of the room's log passes a removal
   * on its way to the grant that came after it, and nothing marks where a replay ends.
   */
  private endSoon(): void {
    this.cancelEnd ??= this.host.wait(REPLAY_MS, () => {
      this.cancelEnd = null
      const roster = this.roster()
      if (!this.stopped && roster !== null && roleOf(roster, this.host.actor.person) === null) this.end()
    })
  }

  /** The owner stopped sharing the node with this person, or they left: it stays as it is, and is followed no more. */
  end(): void {
    const { state, host } = this
    if (state.ended !== undefined || state.owner === host.actor.person) return
    state.ended = new Date(host.clock()).toISOString()
    state.role = 'view'
    host.client(state.relay).unfollow(state.room)
    this.save()
    this.settleIndex()
    host.emit({ kind: 'changed' })
    host.ended(this)
  }

  /** The owner shares the node with this person once more: it is live again. */
  resume(): void {
    const { state, host } = this
    if (state.ended === undefined) return
    delete state.ended
    this.save()
    host.client(state.relay).follow(state.room, () => state.heard)
    host.emit({ kind: 'changed' })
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
      state: state.owner === this.host.actor.person ? 'open' : 'theirs',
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

  /** Takes the waiting records in order, up to the first whose key is still missing. */
  private async drain(): Promise<void> {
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
    if (!took) return
    this.document.save()
    this.saveSoon()
    if (state.stage === 'joining') await this.host.land(this)
  }

  /** A checked record taken into the document, written toward the index and shown to the windows. */
  private apply(record: Extract<TakenRecord, { ok: true }>, size: number): void {
    const { state, document } = this
    const before = document.version()
    let ids: string[]
    try {
      const { at } = this.release
      const bytes = this.release.pass(record.bytes)
      ids = bytes === null ? [] : document.take(bytes)
      // The windows say which release they show, or that this person is in the node now.
      if (this.release.at !== at) this.host.emit({ kind: 'changed' })
    } catch {
      // why: bytes Loro can't read change nothing; the record is passed over as a refused one is.
      this.host.note('record', 'unreadable')
      return
    }
    if (record.kind === 'update') {
      state.peers[record.peer] ??= record.device
      state.since.records += 1
      state.since.bytes += size
    } else {
      for (const [peer, device] of Object.entries(record.peers)) state.peers[peer] ??= device
      state.since = { records: 0, bytes: 0 }
      // A snapshot this computer was cutting covers no more than the checkpoint just heard.
      this.away.drop()
    }
    this.host.took(this, record.author)
    if (!document.gainedSince(before)) return
    // A node still joining has no rows in the index: they are made from the document whole, once it holds them (`join.ts`).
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

  /** Names `peer` as this computer's own, before any of its operations is kept. */
  own(peer: string): void {
    this.state.own[peer] ??= 0
    this.state.peers[peer] ??= this.host.actor.device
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
    this.stopped = true
    this.unsent.stop()
    this.cancelEnd?.()
    if (index)
      await this.projection.stop().catch(() => {
        this.host.note('projection', 'failed')
      })
    this.host.client(this.state.relay).unfollow(this.state.room)
    this.away.drop()
    this.save()
    this.release.stop()
    this.document.close()
    for (const key of this.keys.epochs.values()) key.fill(0)
    this.keys.node?.fill(0)
  }
}
