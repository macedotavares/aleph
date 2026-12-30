// Joining a shared node by an invitation's link (docs/plans/shared-node.md,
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
// page, then its home moved to the Shared node (D34). A node shared by name
// is made under the Shared node alone, in no place.
//
// A node of `BIG_NODE_ROWS` rows or more lands as a large write (step 6 of
// the plan, `../services/write-line.ts`): its rows are made in slices, the
// window shut behind its status line, in one transaction, so a stop midway
// leaves an index without the node and a document that holds it, and the
// next start makes the rows. Made in one turn, 5,000 rows held the main
// process 4.7 s. Nobody at this computer asked for it at that moment, so it
// has no Cancel: a join rolled back would only start again.
//
// A shared node the folder's files hold, which this computer keeps no
// document of, needs no request (`find`): this person is a member already,
// on another computer of theirs or before a recovery, and the node's
// manifest names its room and its relay (D9, D11). The room is followed
// once, and again at each welcome as every followed room is. Its first
// document makes the node live in the stage `joining` as a request's answer
// does, and `landJoin` finds the rows in the index, which the files gave it.
// A relay that refuses, because this person is no member of that room, is
// asked again at the next welcome and no sooner.
//
// A node shared with this person by name is followed the same way once they
// accept it (`arrival.ts`): the invitation in their inbox names the room, its
// relay, the node's block and who shares it, and the room's first document is
// held to all three. A relay that refuses such a room is asked no more: the
// person is told, and the invitation stays theirs to decline.
//
// A request the owner hasn't answered after seven days reads `ended` (D33).
// One whose invitation was used, cancelled or ended is turned away by the
// owner's Aleph: an answer the node's key signs, which the relay keeps for
// this person and hands over whenever this computer asks again. It reads
// `used` or `ended`, with the name on the owner's card it carries, and the
// asking stops.

import { existsSync } from 'node:fs'
import type { Database } from 'better-sqlite3'
import { join } from 'node:path'
import { checkJoinAnswer } from '@aleph/identity'
import type { JoinAnswer, JoinRequest, MemberLeave, MemberRemoval, PublicKeyHex, RoomControl, RoomOpen, SharedJoin, SignedProfile } from '@aleph/shared'
import { sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import type { Ctx, WriteLinePort, WriteSteps } from '../services/context.js'
import { asSharing } from '../services/shared-guard.js'
import { controlOf } from './envelope.js'
import { INVITATION_MS } from './node-duties.js'
import { makeNodeDir, nodeDir, readJoins, writeJoins, writeNodeState, type KeptJoin, type NodeState } from './node-store.js'
import type { LiveNode } from './node.js'
import { nextTask, recordWritten } from './projection.js'
import { FIRST_WAIT_MS, LONGEST_WAIT_MS, type RelayClient, type RelayEvent, type Wait } from './relay-client.js'
import { holdsBlock, isSharedNode, isStub, makeRows, makeRowsSteps, settleRows, type Landing } from './rows.js'

const stamp = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19)}Z`

export interface JoinsHost {
  indexDir: string
  /** The person this computer acts for, whom an owner's answer must name. */
  person: PublicKeyHex
  /** The owner's card an answer carries, opened with this device's key; null for none. */
  answerCard: (answer: JoinAnswer) => Promise<SignedProfile | null>
  clock: () => number
  wait: Wait
  client: (relay: string) => RelayClient
  /** Whether a live node follows `room` already. */
  follows: (room: PublicKeyHex) => boolean
  /** The owner answered: the node whose files `dir` holds goes live, in the stage `joining`. */
  adopt: (dir: string, state: NodeState) => LiveNode | null
  note: (what: string, code: string) => void
  changed: () => void
  /**
   * The node `node`, which the folder's files hold and this computer keeps no document of, is no longer shared with
   * this person: the relay refused its room and handed over what ended their time in it (`endings.ts`).
   */
  ended: (node: string) => void
  /** The room an invitation named gave no node: its relay refused it, or its first document is another node's or another owner's. */
  refused: (room: PublicKeyHex) => void
}

/** A room followed with no request: its relay, its block, and for one an invitation named, who shares it. */
interface Found {
  relay: string
  node: string
  owner?: PublicKeyHex
}

/**
 * Why a room's open isn't the one a found room was followed for, or null. A manifest names its node by its file's
 * name, and an invitation names its block: a room opened for another block is not theirs. An invitation is held to the
 * room's owner too, who is its sender (docs/formats/shared-node.md, Opening one).
 */
function misfit(found: Found, open: RoomOpen): 'bad-node' | 'bad-owner' | null {
  if (found.node !== open.node) return 'bad-node'
  return found.owner !== undefined && found.owner !== open.subject ? 'bad-owner' : null
}

/** The requests to join that wait for their owners, and the asking that goes with each. */
export class Joins {
  private kept: KeptJoin[]
  /** Each waiting room's next ask, to cancel. */
  private readonly asking = new Map<PublicKeyHex, () => void>()
  /** The rooms followed with no request, of the shared nodes the files hold and of the invitations this person accepted (`find`). */
  private readonly found = new Map<PublicKeyHex, Found>()
  private stopped = false

  constructor(private readonly host: JoinsHost) {
    this.kept = readJoins(host.indexDir)
  }

  private ended(kept: KeptJoin): boolean {
    return this.host.clock() > Date.parse(kept.requested_at) + INVITATION_MS
  }

  /** The requests as the Join window lists them. */
  list(): SharedJoin[] {
    return this.kept.map((kept) => ({
      room: kept.room,
      relay: kept.relay,
      requested_at: kept.requested_at,
      state: kept.answer ?? (this.ended(kept) ? 'ended' : 'waiting'),
      ...(kept.inviter === undefined ? {} : { inviter: kept.inviter }),
    }))
  }

  /** Whether `kept` still waits for its owner: not turned away, and younger than seven days. */
  private waits(kept: KeptJoin): boolean {
    return kept.answer === undefined && !this.ended(kept)
  }

  /** Whether a request that still waits, or a found node's room, goes through the relay at `relay`. */
  uses(relay: string): boolean {
    return this.kept.some((kept) => kept.relay === relay && this.waits(kept)) || [...this.found.values()].some((found) => found.relay === relay)
  }

  /**
   * Follows the room of a shared node the folder's files hold, with no request: `node` is its
   * block, and `room` and `relay` are what its manifest names. Once for a room. With `owner`,
   * the room is one an invitation in this person's inbox names, shared by `owner`.
   */
  find(node: string, room: PublicKeyHex, relay: string, owner?: PublicKeyHex): void {
    if (this.stopped || this.found.has(room) || this.host.follows(room)) return
    this.found.set(room, { relay, node, ...(owner === undefined ? {} : { owner }) })
    const client = this.host.client(relay)
    client.start()
    client.follow(room, () => ({ control: 0, record: 0 }))
  }

  /** Stops following a found room nothing came of. */
  forget(room: PublicKeyHex): void {
    const found = this.found.get(room)
    if (found === undefined) return
    this.found.delete(room)
    this.host.client(found.relay).unfollow(room)
  }

  /** The room an invitation named gives no node: it is followed no more, and whoever waits for it is told. */
  private refuse(room: PublicKeyHex, code: string): null {
    this.host.note('join', code)
    this.forget(room)
    this.host.refused(room)
    return null
  }

  /** Whether `room` is followed for an invitation this person accepted, with no request of theirs waiting for it. */
  private invited(room: PublicKeyHex | undefined): room is PublicKeyHex {
    return room !== undefined && this.found.get(room)?.owner !== undefined && !this.has(room)
  }

  /** Whether a request for `room` waits. */
  has(room: PublicKeyHex): boolean {
    return this.kept.some((kept) => kept.room === room)
  }

  /** Asks again for each request that still waits: at a launch, and when a workspace opens. */
  start(): void {
    for (const kept of this.kept) if (this.waits(kept) && !this.host.follows(kept.room)) this.ask(kept, FIRST_WAIT_MS)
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
      // The relay keeps one request a person for a room: a newer one replaces the one waiting, so a fresh link works at once.
      void client.request({ type: 'knock', room: kept.room, request: kept.request }).then((answer) => {
        if (!answer.ok && answer.code !== 'closed') this.host.note('join', answer.code)
      })
    }
    client.follow(kept.room, () => ({ control: 0, record: 0 }))
    this.asking.set(
      kept.room,
      this.host.wait(delay, () => {
        this.asking.delete(kept.room)
        if (this.kept.includes(kept) && !this.host.follows(kept.room) && this.waits(kept)) this.ask(kept, Math.min(delay * 2, LONGEST_WAIT_MS))
      }),
    )
  }

  /**
   * What the relay sent of a room this computer asked to join. The room's
   * first document, its open, makes the node live: the node, or null for
   * anything else, and for an open that doesn't hold.
   */
  hear(event: RelayEvent): LiveNode | null {
    if (event.type === 'turned-away') {
      void this.turnedAway(event.room, event.answer)
      return null
    }
    // A relay that lets this person into no room an invitation named: the owner took them out since, or the room is elsewhere.
    if (event.type === 'error') return event.code === 'not-allowed' && this.invited(event.room) ? this.refuse(event.room, 'not-allowed') : null
    if (event.type !== 'control') return null
    const { room } = event
    const kept = this.kept.find((held) => held.room === room)
    const found = kept === undefined ? this.found.get(room) : undefined
    const relay = kept?.relay ?? found?.relay
    if (relay === undefined) return null
    const check = controlOf(event.control, room, [])
    if (!check.ok) return null
    // A found room whose first word is this person's removal or leave: the relay hands it over as it refuses the follow.
    if (found !== undefined && this.endsHere(check.purpose, event.control)) return this.endFound(room, found)
    if (check.purpose !== 'room-open') return null
    const open = event.control as RoomOpen
    const wrong = found === undefined ? null : misfit(found, open)
    return wrong === null ? this.make(room, relay, open, found) : this.giveUp(room, found, wrong)
  }

  /** The room a found node's files name is no longer this person's. One an invitation named gives no node; the copy of any other is marked. */
  private endFound(room: PublicKeyHex, found: Found): null {
    if (found.owner !== undefined) return this.refuse(room, 'ended')
    this.found.delete(room)
    this.host.ended(found.node)
    return null
  }

  /** A room's open that makes no node here: a room an invitation named is given up, and any other is noted and goes on waiting. */
  private giveUp(room: PublicKeyHex, found: Found | undefined, code: string): null {
    if (found?.owner !== undefined) return this.refuse(room, code)
    this.host.note('join', code)
    return null
  }

  /** The node of a room whose open arrived, made in app data in the stage `joining` and handed to the service. */
  private make(room: PublicKeyHex, relay: string, open: RoomOpen, found: Found | undefined): LiveNode | null {
    let dir: string
    try {
      dir = nodeDir(this.host.indexDir, open.node)
    } catch {
      // why: a room whose open names no block's id names no folder; a request for it stays, and is never answered.
      return this.giveUp(room, found, 'bad-node')
    }
    // Another room's node holds this block's folder.
    if (existsSync(join(dir, 'state.json'))) return this.giveUp(room, found, 'node-exists')
    const state: NodeState = {
      v: 1,
      node: open.node,
      room,
      relay,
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
    this.asking.get(room)?.()
    this.asking.delete(room)
    this.found.delete(room)
    return this.host.adopt(dir, state)
  }

  /** Whether the checked control `doc` ends this person's time in its room: a removal of them the node's key signed, or a leave of their own. */
  private endsHere(purpose: string, doc: RoomControl): boolean {
    if (purpose === 'member-removal') return (doc as MemberRemoval).subject === this.host.person
    return purpose === 'member-leave' && (doc as MemberLeave).leave.person === this.host.person
  }

  /**
   * The owner's answer to the request for `room`. It arrives through the relay, so it counts only
   * when the node's key signed it, for this person and the invitation this computer asked with.
   */
  private async turnedAway(room: PublicKeyHex, answer: JoinAnswer): Promise<void> {
    const kept = this.kept.find((held) => held.room === room)
    if (kept === undefined || kept.answer !== undefined) return
    const check = checkJoinAnswer(answer, room)
    if (!check.ok || check.person !== this.host.person || check.invite !== kept.request.request.invite) {
      this.host.note('join', check.ok ? 'answer-not-ours' : check.reason)
      return
    }
    const card = await this.host.answerCard(answer).catch((): null => {
      // why: a key store that can't open the card now; the answer stands, and the request reads without the inviter's name.
      return null
    })
    // The request may have been dismissed or replaced while the card was opened.
    if (this.stopped || !this.kept.includes(kept)) return
    kept.answer = check.answer
    if (card?.profile.name !== undefined) kept.inviter = card.profile.name
    writeJoins(this.host.indexDir, this.kept)
    this.asking.get(room)?.()
    this.asking.delete(room)
    this.host.changed()
  }

  stop(): void {
    this.stopped = true
    for (const cancel of this.asking.values()) cancel()
    this.asking.clear()
  }
}

/** The rows whose record a join writes beside the document between two turns of the event loop. */
const RECORD_ROWS = 1000

/** How a join landed: its rows were made now, the index held them already, or it didn't. */
export type Landed = 'made' | 'held' | false

/** The rows of a node of many made as a large write of the line. Null when it was stopped or a step refused: nothing changed. */
async function makeInSlices(node: LiveNode, ctx: Ctx, line: WriteLinePort, how: Landing, wrap: <T>(fn: () => T) => T): Promise<Map<string, string> | null> {
  const { state, document, host } = node
  const write: WriteSteps<Map<string, string>> = { kind: 'join', total: document.size(), steps: steps() }
  function* steps(): Generator<number, Map<string, string>, void> {
    const made = yield* makeRowsSteps(ctx, document, state.node, roomOf(state, host.actor.person), how)
    // The count the line ends on is the rows made: the document may hold records of rows no list places.
    write.total = made.size
    return made
  }
  try {
    return await line.long(ctx.db, write, wrap)
  } catch {
    // why: the write rolled back, at a stop or a refused step; the node stays as it was, and the next start lands it.
    node.landRefused = true
    host.note('join', 'rows')
    return null
  }
}

/** Records each row a join made as written, `RECORD_ROWS` at a time, and with the last that the index was given every text. */
async function recordMade(node: LiveNode, made: ReadonlyMap<string, string>): Promise<void> {
  const rows = [...made]
  for (let from = 0; from < rows.length; from += RECORD_ROWS) {
    const last = from + RECORD_ROWS >= rows.length
    recordWritten(node.document, rows.slice(from, from + RECORD_ROWS), last)
    if (!last) await nextTask()
  }
}

/** A node's room as its state names it, for the index's row, with whose the node is for this computer's `person`. */
const roomOf = (state: NodeState, person: PublicKeyHex): SharedRoom => ({
  room: state.room,
  relay: state.relay,
  openedAt: state.opened_at,
  owner: state.owner,
  theirs: state.owner !== person,
})

/**
 * Whether the index lost the rows of a node this computer opened: someone
 * else's node, which no file holds until it is placed (docs/plans/network.md,
 * rule 13), in an index built again from the files. Its rows are in its
 * document, and `landJoin` makes them again.
 */
export function lostRows(db: Database, state: NodeState, person: PublicKeyHex): boolean {
  return state.stage === 'open' && state.owner !== person && (!isSharedNode(db, state.node) || isStub(db, state.node))
}

/** Whether a landing makes the node's rows: the index holds no block of its id, or, where it lost the node's rows, the stub a load made for a link to the node. */
const makesRows = (db: Database, node: string, again: boolean): boolean => !holdsBlock(db, node) || (again && isStub(db, node))

/**
 * A joined node's rows made in the index, once its document holds the node
 * (D34). Answers how the node landed: false while the document is still
 * empty, for a block this index holds already as something else, and for
 * rows that could not be made.
 *
 * A node this index holds already (the files gave it its rows, or it kept
 * them when the workspace's document named the node as shared) has its lists
 * brought in line with the document's (`settleRows`), which writes nothing
 * where they read alike.
 *
 * `today` puts a node made here on today's page, as a link's node lands
 * (D34); without it the node is made in no place, under its home alone, and
 * no file holds it until this person places it (docs/plans/network.md, rule
 * 13). A node this computer opened before whose rows its index lost
 * (`lostRows`) lands again, in no place. The stub such an index holds under
 * the node's id, made for a link to it, is filled then; at a first landing a
 * block of that id is refused, as a node carrying the id of a row this person
 * has must be.
 */
export async function landJoin(node: LiveNode, ctx: Ctx, asNoWindow: <T>(fn: () => T) => T, today: boolean): Promise<Landed> {
  const { state, document, host } = node
  const again = lostRows(ctx.db, state, host.actor.person)
  if ((state.stage !== 'joining' && !again) || node.landRefused || !document.has(state.node)) return false
  const wrap = <T>(fn: () => T): T => asNoWindow(() => asSharing(ctx.db, fn))
  const { line } = ctx
  let landed: Landed = 'held'
  if (makesRows(ctx.db, state.node, again)) {
    const awaited = sharedRoomOf(ctx.db, state.node) !== null
    const landing: Landing = { today: today && !again }
    const make = (): Map<string, string> => wrap(() => makeRows(ctx, document, state.node, roomOf(state, host.actor.person), landing))
    const made = line === undefined ? make() : document.size() < host.bigFrom ? await line.turn(make) : await makeInSlices(node, ctx, line, landing, wrap)
    if (made === null) return false
    await recordMade(node, made)
    landed = 'made'
    // Its places in the outline wait in the workspace's document for the block just made.
    if (awaited) host.placed()
  } else if (!isSharedNode(ctx.db, state.node)) {
    host.note('join', 'block-exists')
    return false
  } else if (!(await settleHeld(node, ctx, wrap))) return false
  state.stage = 'open'
  node.save()
  return landed
}

/** The lists of a node this index holds already brought in line with its document's (`settleRows`); false when they could not be. */
async function settleHeld(node: LiveNode, ctx: Ctx, wrap: <T>(fn: () => T) => T): Promise<boolean> {
  const { state, document, host } = node
  const settle = (): Map<string, string> => wrap(() => settleRows(ctx, document, state.node))
  try {
    const made = ctx.line === undefined ? settle() : await ctx.line.turn(settle)
    if (made.size > 0) recordWritten(document, made, false)
    // The lists read alike on both sides now, and are kept so (`translate.ts`).
    document.keepLists()
    return true
  } catch {
    // why: the lists stay as the index holds them; the note names the step, and the next start of a node still joining tries again.
    node.landRefused = true
    host.note('join', 'rows')
    return false
  }
}
