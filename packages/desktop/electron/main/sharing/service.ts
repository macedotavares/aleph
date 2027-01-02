// The sharing service (docs/plans/shared-node.md, step 6): what a window
// calls to share a node, invite to it, join one, and edit one with other
// people, and what keeps this computer's copy of each shared node in step
// with its relay while the workspace is open.
//
// The service follows the open workspace: a shared node's files are kept
// under that workspace's folder in app data, so its nodes go live when the
// workspace opens and stop when it closes (`settle`). It follows the
// identity too: with no identity that can sign, nothing is live and every
// call answers why.
//
// No key, secret or link leaves this folder but through `invite`'s answer,
// which is the link the person copies (D31). What this file notes on the
// console is a step's name and a reason's name, never a text, a key or a
// link.

import {
  isRelayUrl,
  parseInviteLink,
  type MemberRole,
  type NetworkAction,
  type NetworkAnswer,
  type PublicKeyHex,
  type RelayReach,
  type SharedInvitation,
  type SharedJoin,
  type SharedNodeDetails,
  type SharingProfile,
  type SharingResult,
  type SharingState,
} from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import type { Actor } from '../identity/actor.js'
import type { Ctx } from '../services/context.js'
import { sharedNodeOf } from '../services/shared-guard.js'
import { unsharedElsewhere } from './unshared.js'
import { settleAudience } from './audience.js'
import { Endings, readNotices } from './endings.js'
import { heldStay, sharedCopyOf } from '../db/shared-rows.js'
import { Inbox } from './inbox.js'
import { Joins, landJoin, lostRows } from './join.js'
import { cantServe } from './link-instance.js'
import { lookAgain, wroteNear } from './link-behind.js'
import { chooseLink, linkSettled, releaseToLink } from './link-open.js'
import { forgetLink, settleLink } from './link.js'
import { LineWatch } from './line-watch.js'
import { adoptOwnNodes, awaitedNodes, foundNodes, isEnded, settleSharedNodes, unadoptedNodes, writeManifests } from './manifest.js'
import { Network } from './network.js'
import { shownNode, titleOf } from './shown.js'
import { cancelInvitation, duty, makeInvitation, sendPresence } from './node-duties.js'
import { greet, pump, recordBytes } from './node-send.js'
import {
  BIG_NODE_ROWS,
  documentPath,
  keptNodes,
  keptAsTheirs,
  nodeDir,
  readNodeKeys,
  readNodeState,
  removeNodeFiles,
  type NodeKeys,
  type NodeState,
} from './node-store.js'
import { LiveNode, type NodeHost } from './node.js'
import { People } from './people.js'
import { timer, webSocket, type RelayClient, type RelayEvent, type Wait } from './relay-client.js'
import { overtaken, resumeReading } from './reading.js'
import { RelayLines } from './relay-lines.js'
import { holdsBlock, isSharedNode } from './rows.js'
import type { SharingDeps } from './service-deps.js'
import { seedFromIndex, shareNode, type BigShare } from './share.js'
import { standing } from './standing.js'
import { openSharedDocument, peersIn } from './shared-document.js'
import { watchTouched, type Touched } from './touched.js'
import { laterBy, offerVersions } from './versions.js'

export type { SharingEvent } from './node.js'
export type { SharingDeps } from './service-deps.js'

/** How long the removals this computer knows are read once for. */
const REMOVALS_MS = 10_000

/** The open workspace, as the service holds on to it. */
interface Attached {
  indexDir: string
  db: Database
  actor: Actor
  touched: Touched
  nodes: Map<string, LiveNode>
  joins: Joins
  /** The person's other computers as the identity listed them at the last settle (D23). */
  devices: readonly PublicKeyHex[]
  /** The manifests this computer wrote, or found written, each by its node and what it holds (`writeManifests`). */
  manifests: Set<string>
  people: People
  network: Network
  /** This person's inbox, and the invitations they leave in other people's (`inbox.ts`). */
  inbox: Inbox
}

const off = <T>(reason: 'off' | 'no-identity' | 'no-workspace'): SharingResult<T> => ({ ok: false, reason })

/** Whether the windows are shown anything of `attached`: a node, a request to join, or someone this person knows. A workspace with neither tells them nothing as it opens or closes. */
const shows = (attached: Attached): boolean =>
  attached.nodes.size > 0 || attached.joins.list().length > 0 || attached.people.all().length > 0 || readNotices(attached.indexDir).length > 0

export class SharingService {
  private attached: Attached | null = null
  private readonly relays = new RelayLines({
    dial: (url) => (this.deps.dial ?? webSocket)(url),
    wait: (ms, then) => this.wait(ms, then),
    hello: async (challenge, relay) => (await this.attached?.actor.hello({ challenge, relay })) ?? null,
    on: (relay, event) => {
      this.route(relay, event)
    },
    up: (relay) => {
      for (const node of this.attached?.nodes.values() ?? [])
        if (node.state.relay === relay) {
          forgetLink(node)
          greet(node)
        }
      this.attached?.joins.lineUp(relay)
      // A line that came up says the network is back: what waits for an instance is tried now.
      this.attached?.inbox.wake()
      this.deps.emit({ kind: 'changed' })
    },
    down: () => {
      this.attached?.inbox.moved()
      this.deps.emit({ kind: 'changed' })
    },
    apart: () => {
      this.deps.emit({ kind: 'changed' })
    },
    stranded: () => {
      this.lines?.stranded()
    },
    asked: (relay) => this.probing.size > 0 && relay === this.deps.relayUrl(),
  })
  /** The windows that asked whether the relay new nodes go through answers (`reach`). */
  private readonly probing = new Set<number>()
  /** Stops hearing what the index was written. */
  private readonly unhear: (() => void) | undefined
  private settling: Promise<void> = Promise.resolve()
  private removals: { at: number; known: ReturnType<Actor['removalsFor']> } | null = null
  private cancelTouched: (() => void) | null = null
  private stopped = false
  /** The nodes a share is making now, which may take seconds for one of many rows. */
  private readonly sharing = new Set<string>()
  private readonly clock: () => number
  private readonly wait: Wait
  private readonly lines: LineWatch | null

  private readonly endings = new Endings({
    nodes: () => this.attached?.nodes ?? new Map<string, LiveNode>(),
    ctx: () => (this.deps.getCtx()?.indexDir === this.attached?.indexDir ? this.deps.getCtx() : null),
    release: (node, how) => {
      if (this.attached?.nodes.delete(node.id) !== true) return false
      // A node that goes from this computer takes back the invitations it left (a held stop, once it goes), and whoever waits for it is told.
      if (how !== 'held') this.attached.inbox.sender.letGo(node)
      this.attached.inbox.moved(node.room)
      return true
    },
    reopen: (ctx, id) => (this.attached === null ? Promise.resolve() : this.openKept(ctx, this.attached, id)),
    sender: () => this.attached?.inbox.sender ?? null,
    unused: (relay) => {
      this.dropUnused(relay)
    },
    changed: () => {
      this.deps.announce()
      this.deps.emit({ kind: 'changed' })
    },
    note: (what, code) => {
      this.note(what, code)
    },
    deps: () => this.deps,
    indexDir: () => this.attached?.indexDir ?? null,
    client: (relay) => this.relays.to(relay),
    people: () => this.attached?.people ?? null,
  })

  constructor(private readonly deps: SharingDeps) {
    this.clock = deps.clock ?? Date.now
    this.wait = deps.wait ?? timer
    const lines = (): RelayClient[] => this.relays.all()
    // An inbox is on an instance, and someone with no shared node has no line to hear the network's return on: a wake reads it.
    this.unhear = deps.onChange?.((set) => {
      wroteNear(set, this.deps)
    })
    this.lines = deps.system === undefined ? null : new LineWatch(deps.system, lines, this.wait, () => this.attached?.inbox.wake())
  }

  /** Which of this person's nodes are public moved: what a release to a link holds may read otherwise now, since a mention of a private node does. */
  publicMoved(): void {
    lookAgain(this.deps)
  }

  private note(what: string, code: string): void {
    const line = `[sharing] ${what}: ${code}`
    if (this.deps.log !== undefined) this.deps.log(line)
    else console.warn(line)
  }

  // --- the workspace ---------------------------------------------------------------

  /**
   * Brings the service in line with the workspace and the identity as they
   * are now: called at the start, when a workspace opens, closes or is read
   * again, and before every call that reads the nodes. One runs at a time.
   */
  settle(): Promise<void> {
    const run = this.settling.then(() => this.settleNow())
    this.settling = run.catch((error: unknown) => {
      this.note('settle', error instanceof Error ? error.name : 'failed')
    })
    return this.settling
  }

  private async settleNow(): Promise<void> {
    if (!this.deps.on || this.stopped) return
    const ctx = this.deps.getCtx()
    const actor = await this.deps.actor()
    await this.letGoOfOther(ctx, actor)
    const folder = this.deps.folder()
    if (ctx === null || actor === null || ctx.indexDir === undefined || folder === null) return
    await this.settleRooms(ctx, folder, ctx.indexDir, actor)
    if (this.attached === null) {
      const made = await this.attach(ctx, ctx.indexDir, actor)
      if (shows(made)) this.deps.emit({ kind: 'changed' })
    } else if (this.attached.db !== ctx.db) this.rebind(this.attached, ctx)
    const attached = this.attached
    if (attached === null) return
    // A mark a take brought is stamped or judged against its node's document before the ending reads the marks.
    for (const node of attached.nodes.values()) await node.rows.marksTaken()
    await this.endings.settle(ctx)
    this.settleManifests(attached)
    this.settleDevices(attached, actor)
    this.followFound(attached, ctx)
    attached.inbox.reader.check()
    for (const node of attached.nodes.values()) void settleAudience(node, this.deps.publicNodes)
  }

  /**
   * The index's rows for the shared nodes brought in line with what it holds (`settleSharedNodes`), and a node the
   * workspace's document names as shared that the index holds as the person's own given its home under the Shared
   * node: an index built again from files written before the node was shared, on a computer that doesn't write them.
   * The document's applier does the same as a take lands (`../document/applier.ts`); a workspace where neither has
   * anything to do reads two statements. Someone else's node is left out: its rows are made from its document (`lostRows`).
   */
  private async settleRooms(ctx: Ctx, folder: string, indexDir: string, actor: Actor): Promise<void> {
    settleSharedNodes(ctx.db, folder)
    const ids = unadoptedNodes(ctx.db).filter((id) => !keptAsTheirs(indexDir, id, actor.person))
    if (ids.length === 0) return
    const adopt = (): void => {
      adoptOwnNodes(ctx.db, ids, this.deps.asNoWindow)
      ctx.requestOrgSync()
    }
    if (ctx.line === undefined) adopt()
    else await ctx.line.turn(adopt)
    this.deps.announce()
  }

  /** Each manifest written from the index's row, where this computer writes the folder's files (D11). */
  private settleManifests(attached: Attached): void {
    const [ctx, folder] = [this.deps.getCtx(), this.deps.folder()]
    if (ctx === null || folder === null || ctx.indexDir !== attached.indexDir) return
    writeManifests(ctx.db, folder, this.deps.writesFiles(), attached.manifests)
  }

  /**
   * The person's other computers, as the identity lists them now: one approved since the last
   * settle is given the key of each node this computer holds the key of (D23, `sendOwnerWraps`).
   */
  private settleDevices(attached: Attached, actor: Actor): void {
    if (actor.devices.length === attached.devices.length && actor.devices.every((device, i) => device === attached.devices[i])) return
    attached.devices = actor.devices
    for (const node of attached.nodes.values()) if (node.keys.node !== null) pump(node)
    attached.inbox.reader.passOn()
  }

  /**
   * The shared nodes whose room the index names and this computer keeps no document of (`foundNodes`): each room is
   * followed with no request, since this person is a member already (`Joins.find`). The index learns of a room from
   * the workspace's document, which the person's other computers write (`shared_stays`), or from the manifest in the
   * folder at an open. It is how a person's other computer takes the relay's changes into its own index (D11), and
   * how an owner's other computer, or one set up from the recovery sheet, comes to hold the node's key (D23). A
   * workspace with no such node reads one statement and no file.
   */
  private followFound(attached: Attached, ctx: Ctx): void {
    const found = foundNodes(ctx.db).filter(({ node }) => !attached.nodes.has(node) && !this.sharing.has(node))
    if (found.length === 0) return
    const kept = new Set(keptNodes(attached.indexDir))
    for (const { node, room, relay } of found) {
      // A node this computer keeps files for is opened from them, or noted when they don't open: it is never joined a second time.
      // One this person left, whose leave the relay doesn't hold yet, is not asked for again.
      if (kept.has(node) || this.endings.owes(room)) continue
      attached.joins.find(node, room, relay)
    }
  }

  /**
   * Detaches from what is held when it is another workspace's or another identity's, its sheet confirmed since, or when no key can act now.
   * The windows ask again whenever nodes this computer follows come or go: a workspace opened or closed, a key opened or locked.
   */
  private async letGoOfOther(ctx: Ctx | null, actor: Actor | null): Promise<void> {
    const held = this.attached
    if (held === null) return
    // The actor is held as the identity gave it: a sheet confirmed since makes it another, which can share.
    const same =
      ctx !== null &&
      actor !== null &&
      ctx.indexDir === held.indexDir &&
      actor.device === held.actor.device &&
      actor.person === held.actor.person &&
      actor.sheetConfirmed === held.actor.sheetConfirmed
    if (same) return
    await this.detach(ctx !== null && ctx.db === held.db)
    if (shows(held)) this.deps.emit({ kind: 'changed' })
  }

  private async attach(ctx: Ctx, indexDir: string, actor: Actor): Promise<Attached> {
    const people = this.peopleOf(actor)
    const inbox = this.inboxOf(actor, people, () => attached)
    const attached: Attached = {
      people,
      inbox,
      network: this.networkOf(actor, people, inbox),
      indexDir,
      db: ctx.db,
      actor,
      touched: watchTouched(ctx.db, () => {
        this.touchedSoon()
      }),
      nodes: new Map(),
      devices: actor.devices,
      manifests: new Set(),
      joins: new Joins({
        indexDir,
        person: actor.person,
        answerCard: (answer) => actor.answerCard(answer),
        clock: this.clock,
        wait: this.wait,
        client: (relay) => this.relays.to(relay),
        follows: (room) => this.nodeOfRoom(room) !== null,
        adopt: (dir, state) => {
          // One this person asked for with a link is theirs from then on, and its owner is someone they know (docs/plans/network.md, rule 22).
          if (state.owner !== actor.person && attached.joins.has(state.room)) people.note(state.owner, { known: true, blocked: false })
          const node = this.goLive(dir, state, { node: null, epochs: new Map(), invitations: new Map() })
          inbox.moved(state.room)
          return node
        },
        note: (what, code) => {
          this.note(what, code)
        },
        changed: () => {
          this.deps.emit({ kind: 'changed' })
        },
        ended: (node, room, controls) => void this.endings.found(node, room, controls),
        held: (node, room) => heldStay(attached.db, node, room),
        refused: (room) => {
          inbox.refused(room)
        },
      }),
    }
    this.attached = attached
    await this.endings.finish(ctx, indexDir)
    offerVersions(attached)
    // A node whose share runs now is no leftover of a stop: its share makes it live.
    for (const id of keptNodes(indexDir)) if (!this.sharing.has(id) && !isEnded(ctx.db, id)) await this.openKept(ctx, attached, id)
    attached.joins.start()
    this.endings.start()
    inbox.start()
    return attached
  }

  private inboxOf(actor: Actor, people: People, attached: () => Attached): Inbox {
    const { dir, home, held, hold, fetch } = this.deps.people
    return new Inbox({
      actor,
      people,
      dir,
      folder: this.deps.folder,
      devices: () => attached().devices,
      home,
      held,
      hold,
      fetch,
      clock: this.clock,
      wait: this.wait,
      nodes: () => this.attached?.nodes ?? new Map<string, LiveNode>(),
      joins: () => attached().joins,
      roomOf: (node) => {
        const held = sharedCopyOf(attached().db, node)
        return held === null ? null : { ...held, ended: held.ended || this.endings.runs(node) }
      },
      discard: (node) => this.endings.takeOff(node, false),
      title: (node) => titleOf(attached().db, node),
      reached: (relay) => this.relays.reached(relay),
      whyAway: (relay) => this.relays.whyAway(relay),
      online: (relay) => this.relays.online(relay),
      unused: (relay) => {
        this.dropUnused(relay)
      },
      changed: () => {
        this.deps.emit({ kind: 'changed' })
      },
      note: (what, code) => {
        this.note(what, code)
      },
    })
  }

  private peopleOf(actor: Actor): People {
    const { people, folder, writesFiles } = this.deps
    return new People({
      ...people,
      you: actor.person,
      clock: this.clock,
      folder,
      writesFiles,
      changed: () => {
        this.deps.emit({ kind: 'changed' })
      },
      note: (what, code) => {
        this.note(what, code)
      },
    })
  }

  private networkOf(actor: Actor, people: People, inbox: Inbox): Network {
    return new Network({
      nodes: () => this.attached?.nodes ?? new Map<string, LiveNode>(),
      people,
      you: actor.person,
      share: (node) => this.share(node),
      inbox: inbox.reader,
      take: (invited) => inbox.take(invited),
      invite: (node, person, domain) => {
        inbox.sender.invite(node, person, domain)
      },
      invited: (node) => {
        inbox.sender.settle(node)
      },
      end: (action) => this.endings.act(action),
      link: (node, choice) => chooseLink(node, this.deps, choice),
      cantLink: async (node) => {
        const why = await cantServe(this.deps)
        if (why !== null || node === undefined || (await this.relays.reached(node.state.relay))) return why
        return this.relays.whyAway(node.state.relay)
      },
      linkSettled: (node) => linkSettled(node, this.deps),
      release: (node) => releaseToLink(node, this.deps),
      changed: () => {
        this.deps.emit({ kind: 'changed' })
      },
    })
  }

  /** What the Share window and Network ask for (`network.ts`). */
  async network(action: NetworkAction): Promise<NetworkAnswer> {
    const ready = await this.ready()
    return ready.ok ? ready.attached.network.act(action) : ready
  }

  /** A node this computer keeps files for, made live. One a stop left half shared is finished or removed first (`share.ts`). */
  private async openKept(ctx: Ctx, attached: Attached, id: string): Promise<void> {
    const dir = nodeDir(attached.indexDir, id)
    const state = readNodeState(dir)
    // A share that stopped before its write landed left an index that never shared the node: its files go, whatever they hold.
    // So did a node another of this person's computers un-shared while this one was off (`unshared.ts`).
    if (state !== null && ((state.stage === 'sharing' && !isSharedNode(ctx.db, id)) || unsharedElsewhere(ctx.db, state, attached.actor.person))) {
      removeNodeFiles(dir)
      return
    }
    const keys = state === null ? null : await readNodeKeys(dir, attached.actor)
    if (state === null || keys === null) {
      this.note('open', state === null ? 'no-state' : 'no-keys')
      return
    }
    const node = this.goLive(dir, state, keys)
    if (node === null || state.stage !== 'sharing') return
    const card = attached.actor.card()
    if (node.document.rows().length === 0 && card !== null) {
      // The rows are built again, as another Loro peer's: what was cut of an earlier build is no part of this document.
      node.seed.remove()
      seedFromIndex(ctx, node.document, id, card)
    }
    state.stage = 'open'
    node.settleIndex()
    node.save()
  }

  /**
   * A node's document opened and the node started. Null when its document
   * doesn't open. `built`: the document was built from the index a moment
   * ago, so its rows are not checked against it.
   */
  private goLive(dir: string, state: NodeState, keys: NodeKeys, built = false): LiveNode | null {
    const attached = this.attached
    if (attached === null) return null
    let node: LiveNode
    try {
      node = new LiveNode(dir, state, keys, openSharedDocument(documentPath(dir)), this.hostOf(attached))
    } catch (error) {
      // why: a document that doesn't open leaves the node as it is on disk; the note names the error's kind alone, since its text may hold a path.
      this.note('open', error instanceof Error ? error.name : 'failed')
      return null
    }
    attached.nodes.set(state.node, node)
    const lost = attached.db.open && lostRows(attached.db, state, attached.actor.person)
    if (state.stage !== 'joining' && !lost) this.watch(attached, node, !built)
    // A join a stop cut after its document was whole lands now, and so does a node whose rows the index lost: nothing more may come from the relay to start it.
    else void node.enqueue(() => node.host.land(node))
    node.start()
    return node
  }

  /**
   * The triggers that watch for other paths' writes, installed with the first
   * node whose rows the index holds, and that node's rows checked once, in
   * slices on its own line. With `check` false they are not: a share built
   * the document from them, or a join made them from it, in the write that
   * just ended, and recorded each as written.
   */
  private watch(attached: Attached, node: LiveNode, check = true): void {
    attached.touched.install()
    node.settleRole()
    node.settleIndex()
    if (!check) {
      node.projection.trust()
      return
    }
    // The lists first: a row the document holds that the index doesn't is made before its text is asked about.
    void node.enqueue(() => node.rows.check())
    void node.enqueue(() => node.projection.reconcile(null))
  }

  private hostOf(attached: Attached): NodeHost {
    const ctx = (): Ctx => {
      const now = this.deps.getCtx()
      if (now?.indexDir !== attached.indexDir) throw new Error('The workspace of this shared node is closed.')
      return now
    }
    const stand = standing(this.endings)
    return {
      actor: attached.actor,
      clock: this.clock,
      wait: this.wait,
      ctx,
      manifests: () => {
        this.settleManifests(attached)
      },
      placed: () => {
        this.deps.placed?.()
      },
      asNoWindow: this.deps.asNoWindow,
      announce: this.deps.announce,
      touched: () => attached.touched,
      client: (relay) => this.relays.to(relay),
      limits: (relay) => this.relays.limits(relay),
      emit: this.deps.emit,
      removals: () => this.knownRemovals(attached.actor),
      devices: () => attached.devices,
      note: (what, code) => {
        this.note(what, code)
      },
      pump,
      overtaken,
      duty,
      stand: async (node, refused) => {
        await stand(node, refused)
        // Who the room's log names changed, maybe: an invitation is left once its grant is there, and taken back at an accept.
        attached.inbox.sender.settle(node)
        // An invitation for the node is answered once this computer holds its stay on a line that is up (`inbox.ts`).
        attached.inbox.moved(node.room)
        void settleAudience(node, this.deps.publicNodes)
        if (!node.caughtUp) return
        void settleLink(node, this.deps)
        resumeReading(node)
      },
      land: (node) => this.land(attached, node, ctx()),
      jobs: () => this.deps.jobs?.() ?? null,
      bigFrom: this.deps.bigFrom ?? BIG_NODE_ROWS,
    }
  }

  private knownRemovals(actor: Actor): ReturnType<Actor['removalsFor']> {
    const now = this.clock()
    if (this.removals === null || now - this.removals.at > REMOVALS_MS || now < this.removals.at)
      this.removals = { at: now, known: actor.removalsFor(actor.proof) }
    return this.removals.known
  }

  private async land(attached: Attached, node: LiveNode, ctx: Ctx): Promise<void> {
    const landed = await landJoin(node, ctx, this.deps.asNoWindow)
    // Whoever accepted the node hears how its landing went, and an invitation it answers is deleted (`inbox.ts`).
    if (landed === false) {
      if (node.landRefused) attached.inbox.moved(node.room)
      return
    }
    this.watch(attached, node, landed !== 'made')
    attached.joins.remove(node.state.room)
    attached.inbox.moved(node.room)
    this.deps.announce()
    this.deps.emit({ kind: 'changed' })
  }

  /** The index was opened again under the same workspace (a reload, a swap): the triggers go on the new connection, and every row is checked. */
  private rebind(attached: Attached, ctx: Ctx): void {
    attached.db = ctx.db
    offerVersions(attached)
    attached.touched = watchTouched(ctx.db, () => {
      this.touchedSoon()
    })
    for (const node of attached.nodes.values()) {
      if (lostRows(ctx.db, node.state, attached.actor.person)) void node.enqueue(() => node.host.land(node))
      else if (node.state.stage === 'open') this.watch(attached, node)
    }
  }

  /** The workspace's nodes stopped. `index`: its index is still open, so the rows that wait are written first. */
  private async detach(index: boolean): Promise<void> {
    const attached = this.attached
    if (attached === null) return
    this.endings.letHeldGo()
    this.attached = null
    this.cancelTouched?.()
    this.cancelTouched = null
    attached.joins.stop()
    attached.inbox.stop()
    for (const node of attached.nodes.values()) await node.stop(index)
    if (index) attached.touched.uninstall()
    this.relays.stopAll()
  }

  // --- the relay -------------------------------------------------------------------

  /** Stops the line to `relay` when no live node, no request to join and no window's question uses it. */
  private dropUnused(relay: string): void {
    const attached = this.attached
    const used =
      this.probing.size > 0 ||
      [...(attached?.nodes.values() ?? [])].some((node) => node.state.relay === relay) ||
      attached?.joins.uses(relay) === true ||
      this.sharing.size > 0 ||
      this.endings.uses(relay)
    if (used) return
    this.relays.stop(relay)
  }

  private nodeOfRoom(room: string | undefined): LiveNode | null {
    for (const node of this.attached?.nodes.values() ?? []) if (node.state.room === room) return node
    return null
  }

  private route(relay: string, event: RelayEvent): void {
    // A relay's word that this person was named in a room: a reason to read their inbox, or to follow a room the index holds (`inbox.ts`).
    if (event.type === 'granted') {
      const { inbox, actor } = this.attached ?? {}
      if (actor === undefined) return
      void this.endings.named(event, relay, actor.person).then((news) => news && inbox?.granted(event, relay))
      return
    }
    const node = this.endings.live(this.nodeOfRoom(event.room)) ?? this.attached?.joins.hear(event) ?? null
    node?.hear(event)
  }

  // --- other paths' writes (D42) ---------------------------------------------------

  private touchedSoon(): void {
    if (this.cancelTouched !== null) return
    this.cancelTouched = this.wait(0, () => {
      this.cancelTouched = null
      this.mergeTouched()
    })
  }

  /** The rows another path wrote since the last look, each merged into its node's document. */
  private mergeTouched(): void {
    const attached = this.attached
    if (attached === null) return
    const byNode = new Map<LiveNode, string[]>()
    for (const id of attached.touched.drain()) {
      const node = attached.nodes.get(sharedNodeOf(attached.db, id) ?? '')
      if (node !== undefined) byNode.set(node, [...(byNode.get(node) ?? []), id])
    }
    for (const [node, ids] of byNode) void node.enqueue(() => node.projection.reconcile(ids))
    // The lists a gesture changed in the index, each settled with its node's document (`translate.ts`).
    const lists = new Map<LiveNode, string[]>()
    for (const id of attached.touched.drainLists()) {
      const node = attached.nodes.get(sharedNodeOf(attached.db, id) ?? '')
      if (node !== undefined) lists.set(node, [...(lists.get(node) ?? []), id])
    }
    for (const [node, ids] of lists) node.rows.mark(ids)
  }

  // --- what a window calls ---------------------------------------------------------

  /** Why no call can work now, or the open workspace and this computer's actor. */
  private async ready(): Promise<{ ok: true; attached: Attached; ctx: Ctx } | { ok: false; reason: 'off' | 'no-identity' | 'no-workspace' }> {
    if (!this.deps.on || this.stopped) return { ok: false, reason: 'off' }
    await this.settle()
    const ctx = this.deps.getCtx()
    if (this.attached === null || ctx === null) return { ok: false, reason: ctx === null ? 'no-workspace' : 'no-identity' }
    return { ok: true, attached: this.attached, ctx }
  }

  /** This person and this run, for the Share and Join windows. */
  async profile(): Promise<SharingProfile> {
    const actor = this.deps.on ? await this.deps.actor() : null
    return { ready: actor !== null, name: actor?.card()?.profile.name ?? null, relay: this.deps.relayUrl() }
  }

  /** Signs and keeps the person's profile card with `name`, as others see it. */
  async setName(name: string): Promise<SharingResult> {
    const actor = this.deps.on ? await this.deps.actor() : null
    if (actor === null) return off(this.deps.on ? 'no-identity' : 'off')
    try {
      await actor.setName(name)
    } catch {
      // why: a name the card's rules refuse, or a key store that can't sign now; the window says the name wasn't kept.
      return { ok: false, reason: 'failed' }
    }
    this.deps.emit({ kind: 'changed' })
    return { ok: true }
  }

  /** Shares the node `nodeId`: this person becomes its owner (D23). */
  async share(nodeId: string): Promise<SharingResult> {
    const ready = await this.ready()
    if (!ready.ok) return ready
    const { attached, ctx } = ready
    const { actor } = attached
    const relay = this.deps.relayUrl()
    const card = actor.card()
    if (!actor.sheetConfirmed) return { ok: false, reason: 'sheet-unconfirmed' }
    if (card?.profile.name === undefined) return { ok: false, reason: 'no-name' }
    if (relay === null || !isRelayUrl(relay)) return { ok: false, reason: 'no-relay' }
    if (!holdsBlock(ctx.db, nodeId)) return { ok: false, reason: 'not-found' }
    if (sharedNodeOf(ctx.db, nodeId) !== null) return { ok: false, reason: 'already-shared' }
    // A node is shared only once its relay answers: one shared while it can't would have no link to give.
    if (!(await this.relays.reached(relay))) {
      const reason = this.relays.whyAway(relay)
      this.dropUnused(relay)
      return { ok: false, reason }
    }
    let dir: string
    try {
      dir = nodeDir(attached.indexDir, nodeId)
    } catch {
      // why: an id that names no file is a node the index refuses to share too.
      return { ok: false, reason: 'not-shareable' }
    }
    const big = this.bigShare(attached.indexDir, relay)
    this.sharing.add(nodeId)
    const made = await shareNode({
      actor,
      ctx,
      dir,
      nodeId,
      relay,
      card,
      at: this.clock(),
      asNoWindow: this.deps.asNoWindow,
      ...(big === null ? {} : { big }),
    }).finally(() => {
      this.sharing.delete(nodeId)
    })
    if (!made.ok) return made
    // The workspace closed while a large node was built: its files stand, and its next open makes it live.
    if (this.attached?.indexDir !== attached.indexDir) return { ok: true }
    if (this.goLive(dir, made.shared.state, made.shared.keys, true) === null) return { ok: false, reason: 'failed' }
    this.deps.announce()
    this.deps.emit({ kind: 'changed' })
    return { ok: true }
  }

  /** What a share of many rows runs through, or null where there is no jobs process. */
  private bigShare(indexDir: string, relay: string): BigShare | null {
    const jobs = this.deps.jobs?.() ?? null
    if (jobs === null) return null
    const most = recordBytes(this.relays.limits(relay))
    return { jobs, indexDir, most, from: this.deps.bigFrom ?? BIG_NODE_ROWS }
  }

  private async owned(nodeId: string): Promise<SharingResult<{ node: LiveNode }>> {
    const ready = await this.ready()
    if (!ready.ok) return ready
    const node = ready.attached.nodes.get(nodeId)
    if (node?.state.stage !== 'open') return { ok: false, reason: 'not-shared' }
    if (node.keys.node === null) return { ok: false, reason: 'not-owner' }
    return { ok: true, node }
  }

  /** A new invitation to `nodeId` by link (D32). The link is in the answer and nowhere else. */
  async invite(nodeId: string): Promise<SharingResult<{ link: string; invitation: SharedInvitation }>> {
    const owned = await this.owned(nodeId)
    if (!owned.ok) return owned
    // A link names a room: it works once the relay holds the room's open.
    if (!owned.node.state.opened) return { ok: false, reason: 'no-relay' }
    const made = await owned.node.run(() => makeInvitation(owned.node))
    if (made === null) return { ok: false, reason: 'failed' }
    this.deps.emit({ kind: 'changed' })
    return { ok: true, ...made }
  }

  /** Cancels an invitation nobody used. */
  async cancelInvite(nodeId: string, id: string): Promise<SharingResult> {
    const owned = await this.owned(nodeId)
    if (!owned.ok) return owned
    const done = await owned.node.run(() => Promise.resolve(cancelInvitation(owned.node, id)))
    if (done === true) this.deps.emit({ kind: 'changed' })
    return done === true ? { ok: true } : { ok: false, reason: 'not-found' }
  }

  /** Asks to join the node an invitation's link names (D32). The link is used for the request and kept nowhere. */
  async join(link: string): Promise<SharingResult> {
    const ready = await this.ready()
    if (!ready.ok) return ready
    const { attached } = ready
    const parsed = parseInviteLink(link.trim())
    if (parsed === null) return { ok: false, reason: 'bad-link' }
    const card = attached.actor.card()
    if (card?.profile.name === undefined) return { ok: false, reason: 'no-name' }
    if (this.nodeOfRoom(parsed.node) !== null) return { ok: false, reason: 'already-member' }
    try {
      const request = await attached.actor.joinRequest({ link: { node: parsed.node, invite: parsed.invite, secret: parsed.secret }, card, at: this.clock() })
      attached.joins.add(parsed.relay, request)
    } catch {
      // why: a key store that can't sign now; the error's text is dropped, since a request is made from the link's secret.
      return { ok: false, reason: 'failed' }
    }
    return { ok: true }
  }

  /**
   * Whether the relay new nodes are shared through answers now, for a window
   * that shows a node not shared yet: the line to it is opened, or dialled at
   * once when it only waits, and kept while any window asks, and the window hears `changed` when it comes up or goes
   * down. No room is opened and no node changes.
   */
  async reach(windowId: number): Promise<SharingResult<RelayReach>> {
    const ready = await this.ready()
    if (!ready.ok) return ready
    const relay = this.deps.relayUrl()
    if (relay === null || !isRelayUrl(relay)) return { ok: false, reason: 'no-relay' }
    this.probing.add(windowId)
    const client = this.relays.to(relay)
    client.start()
    client.dialNow()
    return { ok: true, online: client.online, apart: client.apart }
  }

  /** A window no longer asks whether the relay answers: the line goes when nothing else uses it. */
  unreach(windowId: number): void {
    if (!this.probing.delete(windowId)) return
    const relay = this.deps.relayUrl()
    if (relay !== null) this.dropUnused(relay)
  }

  /** The requests to join that wait for their owners. */
  async joins(): Promise<SharedJoin[]> {
    return (await this.state()).joins
  }

  /** Takes a request to join off the list. */
  async dismissJoin(room: PublicKeyHex): Promise<void> {
    const ready = await this.ready()
    if (ready.ok) ready.attached.joins.remove(room)
  }

  private details(node: LiveNode, { people, actor }: Attached, ctx: Ctx): SharedNodeDetails {
    const { relay } = node.state
    const line = { online: this.relays.online(relay), apart: this.relays.apart(relay) }
    return shownNode(node, { db: ctx.db, people, you: actor.person, now: this.clock(), line })
  }

  /** The shared nodes this computer holds a document of, for the Share window and the rows' bullets. */
  async nodes(): Promise<SharedNodeDetails[]> {
    return (await this.state()).nodes
  }

  /** What the windows are told at each change (`SharingState`), with no member's name: the router adds them from each node's cards. */
  async state(): Promise<SharingState> {
    const ready = await this.ready()
    if (!ready.ok) return { nodes: [], joins: [], requests: [], people: [], ended: [] }
    const { attached, ctx } = ready
    const nodes = [...attached.nodes.values()].filter((node) => node.state.stage === 'open').map((node) => this.details(node, attached, ctx))
    const joins = attached.joins.list().map((join) => {
      const apart = this.relays.apart(join.relay)
      return apart === null ? join : { ...join, apart }
    })
    return { nodes, joins, requests: attached.network.requests(), people: attached.people.all(), ended: this.endings.list() }
  }

  /**
   * The shared nodes the index holds that this computer holds no document of yet: another of the person's computers
   * shared or joined each, and its room is being followed (`followFound`). The Share window waits with them.
   */
  async awaited(): Promise<string[]> {
    const ready = await this.ready()
    const ctx = this.deps.getCtx()
    if (!ready.ok || ctx?.indexDir !== ready.attached.indexDir) return []
    return awaitedNodes(ctx.db)
  }

  /** How many documents this computer signed to leave a node, or to stop sharing one, still wait for a relay. */
  async owed(): Promise<number> {
    return (await this.ready()).ok ? this.endings.owed() : 0
  }

  private liveNode(nodeId: string): LiveNode | null {
    const node = this.attached?.nodes.get(nodeId)
    return node?.state.stage !== 'open' || node.closed ? null : node
  }

  /** A window opens the node: the document to start its copy from, and what this person may do. Null for a node this computer holds no document of. */
  open(nodeId: string, windowId: number): { snapshot: Uint8Array; role: MemberRole } | null {
    const node = this.liveNode(nodeId)
    if (node === null) return null
    node.windows.add(windowId)
    return { snapshot: node.document.snapshot(), role: node.state.role }
  }

  /** A window stopped showing `nodeId`, or every node when none is named: it closed, or it reloaded. */
  release(windowId: number, nodeId?: string): void {
    for (const node of this.attached?.nodes.values() ?? []) if (nodeId === undefined || node.id === nodeId) node.windows.delete(windowId)
    if (nodeId === undefined) this.unreach(windowId)
  }

  /**
   * A window's edit of the node's document. The update must hold the
   * operations of Loro peers that are this computer's own or new: a peer
   * another device's record named is refused, since a record carries one
   * device's operations (D7, D29).
   */
  update(nodeId: string, windowId: number, bytes: Uint8Array): void {
    const node = this.liveNode(nodeId)
    if (node === null) return
    void node.enqueue(() => {
      const { state, document } = node
      const peers = peersIn(bytes)
      const device = node.host.actor.device
      if (state.role !== 'edit' || peers === null || peers.some((peer) => (state.peers[peer] ?? device) !== device)) {
        this.note('update', 'refused')
        return
      }
      const fresh = peers.filter((peer) => state.own[peer] === undefined)
      for (const peer of fresh) node.own(peer)
      // A new peer is named in the state before its operations are kept: a stop between the two leaves nothing unsent.
      if (fresh.length > 0) node.save()
      const ids = document.take(bytes)
      document.save()
      // A window writes a row's record and its text, never a list: the index's lists are the take's (`translate.ts`).
      document.structureTaken()
      node.projection.mark(ids)
      node.show(bytes, windowId)
      node.unsent.note(peers, document.counters(), state.own)
      pump(node)
    })
  }

  /** The people besides this one who changed one of `rows` of the node since a window's version `since` (D45, `laterBy`). */
  later(nodeId: string, since: Uint8Array, rows: readonly string[]): Promise<PublicKeyHex[]> {
    return laterBy(this.liveNode(nodeId), since, rows)
  }

  /** A window's caret and selection in the node, for the other members (D18). */
  presence(nodeId: string, bytes: Uint8Array): void {
    const node = this.liveNode(nodeId)
    if (node !== null) sendPresence(node, bytes)
  }

  /** Everything queued in every node has run: for a test, and before a quit. */
  async idle(): Promise<void> {
    await this.settling
    for (const node of this.attached?.nodes.values() ?? []) await node.idle()
  }

  /** This person's inbox read once more, and what is owed to an instance tried: for a test. */
  async inbox(): Promise<void> {
    await this.attached?.inbox.settled()
  }

  /** The live node of `nodeId`, for a test to read. */
  peek(nodeId: string): LiveNode | null {
    return this.attached?.nodes.get(nodeId) ?? null
  }

  /** Stops the service: the rows that wait are written, every document and state is saved, and every line closes. */
  async stop(): Promise<void> {
    if (this.stopped) return
    await this.settling
    this.stopped = true
    this.unhear?.()
    this.lines?.stop()
    const ctx = this.deps.getCtx()
    await this.detach(ctx !== null && this.attached !== null && ctx.db === this.attached.db)
  }
}
