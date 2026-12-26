// Joining a shared node by an invitation's link (docs/plans/shared-node-live.md,
// D32 to D34): the request this computer sends, the wait for the owner's
// Aleph, and the rows made in the index once it answers.
//
// A request is signed by this device, carries a proof made from the link's
// secret and the person's card sealed for the owner, and is kept in
// `joins.json` as it was sent. The link and its secret are kept nowhere: the
// request alone is what a later launch sends again.
//
// The relay tells a device that isn't a member nothing about a room, so this
// computer asks to follow the room again and again, after a wait that doubles
// from 1 s to 30 s, until the owner's grant makes it a member and the relay
// answers with the room's documents. The room's first document names the
// shared node's block, which names the folder its files are kept in. From
// there the node is a live one in the stage `joining`: its wraps bring the
// content key, its checkpoint and the records after it bring the rows, and
// `landJoin` makes them in the index: the node as the last row of today's
// page, then its home moved to the Shared node (D34).
//
// A request the owner hasn't answered after seven days reads `ended` (D33).

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { JoinRequest, PublicKeyHex, RoomOpen, SharedJoin } from '@aleph/shared'
import type { Ctx } from '../services/context.js'
import { asSharing } from '../services/shared-guard.js'
import { controlOf } from './envelope.js'
import { INVITATION_MS } from './node-duties.js'
import { makeNodeDir, nodeDir, readJoins, writeJoins, writeNodeState, type KeptJoin, type NodeState } from './node-store.js'
import type { LiveNode } from './node.js'
import { recordWritten } from './projection.js'
import { FIRST_WAIT_MS, LONGEST_WAIT_MS, type RelayClient, type RelayEvent, type Wait } from './relay-client.js'
import { holdsBlock, isSharedNode, makeRows, storedTexts } from './rows.js'

const stamp = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19)}Z`

export interface JoinsHost {
  indexDir: string
  clock: () => number
  wait: Wait
  client: (relay: string) => RelayClient
  /** Whether a live node follows `room` already. */
  follows: (room: PublicKeyHex) => boolean
  /** The owner answered: the node whose files `dir` holds goes live, in the stage `joining`. */
  adopt: (dir: string, state: NodeState) => LiveNode | null
  note: (what: string, code: string) => void
  changed: () => void
}

/** The requests to join that wait for their owners, and the asking that goes with each. */
export class Joins {
  private kept: KeptJoin[]
  /** Each waiting room's next ask, to cancel. */
  private readonly asking = new Map<PublicKeyHex, () => void>()
  private stopped = false

  constructor(private readonly host: JoinsHost) {
    this.kept = readJoins(host.indexDir)
  }

  private ended(kept: KeptJoin): boolean {
    return this.host.clock() > Date.parse(kept.requested_at) + INVITATION_MS
  }

  /** The requests as the Join window lists them. */
  list(): SharedJoin[] {
    return this.kept.map((kept) => ({ room: kept.room, relay: kept.relay, requested_at: kept.requested_at, state: this.ended(kept) ? 'ended' : 'waiting' }))
  }

  /** Whether a request for `room` waits. */
  has(room: PublicKeyHex): boolean {
    return this.kept.some((kept) => kept.room === room)
  }

  /** Asks again for each request that still waits: at a launch, and when a workspace opens. */
  start(): void {
    for (const kept of this.kept) if (!this.ended(kept) && !this.host.follows(kept.room)) this.ask(kept, FIRST_WAIT_MS)
  }

  /** A new request, kept and sent. One for the same room replaces the one before it. */
  add(relay: string, request: JoinRequest): void {
    const kept: KeptJoin = { relay, room: request.request.room, requested_at: stamp(this.host.clock()), request }
    this.kept = [...this.kept.filter((held) => held.room !== kept.room), kept]
    writeJoins(this.host.indexDir, this.kept)
    this.ask(kept, FIRST_WAIT_MS)
    this.host.changed()
  }

  /** A request taken off the list: its node landed, or the person dismissed it. */
  remove(room: PublicKeyHex): void {
    if (!this.has(room)) return
    this.asking.get(room)?.()
    this.asking.delete(room)
    this.kept = this.kept.filter((held) => held.room !== room)
    writeJoins(this.host.indexDir, this.kept)
    this.host.changed()
  }

  /** Sends the request, then asks to follow the room after each wait until the owner answered. */
  private ask(kept: KeptJoin, delay: number): void {
    if (this.stopped) return
    this.asking.get(kept.room)?.()
    const client = this.host.client(kept.relay)
    client.start()
    if (delay === FIRST_WAIT_MS) {
      // The relay keeps one request a person for a room: a second answers `knocked`, which is the first one still waiting.
      void client.request({ type: 'knock', room: kept.room, request: kept.request }).then((answer) => {
        if (!answer.ok && answer.code !== 'knocked' && answer.code !== 'closed') this.host.note('join', answer.code)
      })
    }
    client.follow(kept.room, () => ({ control: 0, record: 0 }))
    this.asking.set(
      kept.room,
      this.host.wait(delay, () => {
        this.asking.delete(kept.room)
        if (this.has(kept.room) && !this.host.follows(kept.room) && !this.ended(kept)) this.ask(kept, Math.min(delay * 2, LONGEST_WAIT_MS))
      }),
    )
  }

  /**
   * What the relay sent of a room this computer asked to join. The room's
   * first document, its open, makes the node live: the node, or null for
   * anything else, and for an open that doesn't hold.
   */
  hear(event: RelayEvent): LiveNode | null {
    const kept = event.type === 'control' ? this.kept.find((held) => held.room === event.room) : undefined
    if (event.type !== 'control' || kept === undefined) return null
    const check = controlOf(event.control, kept.room, [])
    if (!check.ok || check.purpose !== 'room-open') return null
    const open = event.control as RoomOpen
    let dir: string
    try {
      dir = nodeDir(this.host.indexDir, open.node)
    } catch {
      // why: a room whose open names no block's id names no folder; the request stays, and is never answered.
      this.host.note('join', 'bad-node')
      return null
    }
    if (existsSync(join(dir, 'state.json'))) {
      this.host.note('join', 'node-exists')
      return null
    }
    const state: NodeState = {
      v: 1,
      node: open.node,
      room: kept.room,
      relay: kept.relay,
      owner: open.subject,
      role: 'view',
      opened_at: open.issued_at,
      opened: true,
      controls: [],
      pending: [],
      heard: { control: 0, record: 0 },
      own: {},
      peers: {},
      invitations: [],
      since: { records: 0, bytes: 0 },
      seeded: true,
      stage: 'joining',
    }
    makeNodeDir(dir)
    writeNodeState(dir, state)
    this.asking.get(kept.room)?.()
    this.asking.delete(kept.room)
    return this.host.adopt(dir, state)
  }

  stop(): void {
    this.stopped = true
    for (const cancel of this.asking.values()) cancel()
    this.asking.clear()
  }
}

/**
 * A joined node's rows made in the index, once its document holds the node
 * (D34). Answers whether the node landed: false while the document is still
 * empty, and for a block this index holds already as something else.
 */
export async function landJoin(node: LiveNode, ctx: Ctx, asNoWindow: <T>(fn: () => T) => T): Promise<boolean> {
  const { state, document, host } = node
  if (state.stage !== 'joining' || !document.has(state.node)) return false
  if (!holdsBlock(ctx.db, state.node)) {
    const make = (): string[] => asNoWindow(() => asSharing(ctx.db, () => makeRows(ctx, document, state.node)))
    const made = ctx.line === undefined ? make() : await ctx.line.turn(make)
    recordWritten(document, storedTexts(ctx.db, made))
  } else if (!isSharedNode(ctx.db, state.node)) {
    host.note('join', 'block-exists')
    return false
  }
  state.stage = 'open'
  node.save()
  return true
}
