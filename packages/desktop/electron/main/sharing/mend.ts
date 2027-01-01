// A shared node whose relay was put back to an older copy of its database (docs/plans/relay-went-back.md, backlog
// #2417). The relay says so at the follow (`went-back`), or this computer reads it from a checkpoint that lacks what
// it covers. The node then mends, on its own line and in its own state, so a quit anywhere goes on at the next start:
//
//   1. what it held of the room's log is set aside (`before`), and the room is heard from its start, as at a first
//      follow. The rows, the document and the keys stay as they are, and typing goes on;
//   2. once the log it was sent is whole, each document set aside that the relay lacks is put back;
//   3. once the last record is taken, each of this computer's own peers counts as acknowledged only as far as the
//      room goes, so the pass that sends (`node-send.ts`) sends the rest again;
//   4. what the document still holds beyond the room is other people's. A computer that can edit writes it into a
//      checkpoint, and one that can only view leaves it to another.
//
// Who is in the node is read from both logs together all along (`knownControls`), so someone taken out after the copy
// was made is a member here at no moment.

import { roleOf } from '@aleph/identity'
import { PUT_BACK_MOST, type PublicKeyHex, type RoomControl, type RoomOpen, type Roster } from '@aleph/shared'
import { writeNodeKeys, type HeardControl, type NodeKeys, type NodeState } from './node-store.js'
import type { RelayClient } from './relay-client.js'
import { spansIn, type SharedDocument } from './shared-document.js'
import type { Actor } from '../identity/actor.js'

/** What mending needs of a live node (`LiveNode` in `node.ts`, which imports this file). */
interface MendingNode {
  readonly dir: string
  readonly room: PublicKeyHex
  readonly state: NodeState
  readonly keys: NodeKeys
  readonly document: SharedDocument
  readonly host: { readonly actor: Actor; client(relay: string): RelayClient; note(operation: string, reason: string): void }
  readonly seed: { remove(): void }
  readonly away: { drop(): void }
  readonly unsent: { note(peers: readonly string[], counters: ReadonlyMap<string, number>, own: Record<string, number>): void }
  readonly closed: boolean
  readonly caughtUp: boolean
  readonly waiting: boolean
  readonly upTo: number | null
  logBack: 'taken' | 'refused' | null
  enqueue(work: () => void | Promise<void>): Promise<void>
  roster(): Roster | null
  forgetRosters(): void
  settleRole(): void
  save(): void
  startOver(): void
  firstRefusal(): boolean
  follow(): void
}

/**
 * The log of the room as far as this computer knows it: what it heard, and while it mends, what it held before, with
 * what it heard since after it. The older log goes first, since a roster starts at the room's open and a computer whose
 * follow was refused is sent a part of the log without it.
 */
export function knownControls(state: NodeState): readonly HeardControl[] {
  const { controls, mending } = state
  return mending === undefined ? controls : [...mending.before, ...lacking(mending.before, controls)]
}

/** The documents of `others` that `log` lacks, each by its signature. */
function lacking(log: readonly HeardControl[], others: readonly HeardControl[]): HeardControl[] {
  const held = new Set(log.map(({ control }) => control.sig))
  return others.filter(({ control }) => !held.has(control.sig))
}

/** The node starts to mend, or starts over: its room is heard from the start. */
export function beginMend(node: MendingNode): void {
  const { state } = node
  state.mending = { before: [...knownControls(state)], room: {} }
  state.controls = []
  state.heard = { control: 0, record: 0 }
  state.since = { records: 0, bytes: 0 }
  // The owner wraps went with the rest: the relay names those it holds, and the others are sent again.
  delete state.marks
  delete state.sent
  delete state.keyed
  // What was cut for a checkpoint covers records by numbers the relay no longer gives them.
  node.seed.remove()
  node.away.drop()
  node.startOver()
  node.save()
}

/** Counts into `room` the operations `bytes` bring, each peer's as far as they join on to what the room held of it. */
export function countSpans(room: Record<string, number>, bytes: Uint8Array): void {
  for (const [peer, { from, end }] of spansIn(bytes)) {
    const held = room[peer] ?? 0
    if (from <= held) room[peer] = Math.max(held, end)
  }
}

/** How far this computer knows the room to have gone for the Loro peer `peer`: while it mends, by the records it was sent since and those it sent once it knew what was lost. */
function roomHeld({ state }: MendingNode, peer: string, counter: number): number {
  const { mending, own } = state
  if (mending === undefined) return own[peer] ?? counter
  return Math.max(mending.room[peer] ?? 0, mending.lowered === true ? (own[peer] ?? 0) : 0)
}

/**
 * Whether a checkpoint lacks operations that went into records it says it covers: every one this computer took, where
 * `heard` is the last record it did, and every one of its own the relay acknowledged. The relay then lost them, and a
 * device that stopped behind that checkpoint has no mark left to tell it by. One that mends may find it too, where the
 * relay went back a second time.
 */
export function checkpointLacks(node: MendingNode, snapshot: Uint8Array, covers: number | undefined): boolean {
  const { state, document } = node
  if (covers === undefined || covers < Math.max(state.heard.record, state.sent?.n ?? 0)) return false
  const ends = spansIn(snapshot)
  return [...document.counters()].some(([peer, counter]) => (ends.get(peer)?.end ?? 0) < roomHeld(node, peer, counter))
}

const epochOf = (control: RoomControl): number | null => ('purpose' in control && control.purpose === 'epoch' ? control.epoch : null)

/**
 * The log names an epoch this computer knew another document for: the relay lost that one, and another of the owner's
 * computers started the epoch again. The one the log holds stands, so the lost one goes with its wraps and its key, and
 * what was written under it goes into the room again under the key that stands.
 */
export async function dropLostEpoch(node: MendingNode, control: RoomControl): Promise<void> {
  const { state, keys, host } = node
  const { mending } = state
  const epoch = epochOf(control)
  if (mending === undefined || epoch === null) return
  if (!mending.before.some((held) => epochOf(held.control) === epoch && held.control.sig !== control.sig)) return
  mending.before = mending.before.filter((held) => epochOf(held.control) !== epoch && !('wrap' in held.control && held.control.wrap.epoch === epoch))
  node.forgetRosters()
  keys.epochs.get(epoch)?.fill(0)
  keys.epochs.delete(epoch)
  if (state.rekeyed === epoch) delete state.rekeyed
  if (!(await writeNodeKeys(node.dir, host.actor, keys))) host.note('keys', 'key-store')
}

/** `controls` in the order to put them back: what the node's key signed about `person` first, since it lets them in, then the rest it signed by its numbers, then what devices signed. */
function inOrder(controls: readonly HeardControl[], person: PublicKeyHex): RoomControl[] {
  const place = (control: RoomControl): number => {
    if (!('purpose' in control)) return Infinity
    return 'subject' in control && control.subject === person ? control.seq - Number.MAX_SAFE_INTEGER : control.seq
  }
  return controls
    .map(({ control }) => control)
    .filter((control) => !('purpose' in control && control.purpose === 'room-open'))
    .map((control) => ({ control, at: place(control) }))
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))
    .map(({ control }) => control)
}

/** Sends `controls` to the relay as documents it lost, a message at a time: `later` with no answer, and its refusal otherwise. */
async function sendBack(node: MendingNode, client: RelayClient, controls: readonly RoomControl[]): Promise<'taken' | 'refused' | 'later'> {
  for (let from = 0; from < controls.length; from += PUT_BACK_MOST) {
    if (node.closed) return 'later'
    const answer = await client.request({ type: 'put-back', room: node.room, controls: controls.slice(from, from + PUT_BACK_MOST) })
    if (answer.ok) continue
    if (answer.code === 'closed' || answer.code === 'internal') return 'later'
    node.host.note('put-back', answer.code)
    return 'refused'
  }
  return 'taken'
}

/**
 * Puts back the documents the relay lost, once on each line, when the log it sent is whole. False while nothing else
 * may be sent. A relay that refuses them, for a full room, is sent the rest all the same: a checkpoint frees what it
 * covers, and the next line tries again.
 */
export async function putLogBack(node: MendingNode, client: RelayClient): Promise<boolean> {
  const { state, host } = node
  if (state.mending === undefined || node.logBack !== null) return true
  if (!node.caughtUp) return false
  const sent = await sendBack(node, client, inOrder(lacking(state.controls, state.mending.before), host.actor.person))
  if (sent === 'later') return false
  await node.enqueue(() => {
    node.logBack = sent
  })
  return true
}

/**
 * Lowers what counts as acknowledged of this computer's own changes to where the room goes, once every record the relay
 * named was taken. False while one is still to come.
 */
export async function lowerOwn(node: MendingNode): Promise<boolean> {
  const { state } = node
  if (state.mending === undefined) return true
  await node.enqueue(() => {
    const { mending } = state
    if (mending === undefined || mending.lowered === true || node.waiting || node.upTo === null || state.heard.record < node.upTo) return
    for (const [peer, acked] of Object.entries(state.own)) state.own[peer] = Math.min(acked, mending.room[peer] ?? 0)
    mending.lowered = true
    node.unsent.note(Object.keys(state.own), node.document.counters(), state.own)
    node.save()
  })
  // Read from the node anew: the pass above ran after the check on top.
  return node.state.mending?.lowered === true
}

/** Whether the document holds other people's operations that no record of the room does, while the node mends. */
export function roomLacks(node: MendingNode): boolean {
  const { mending, own } = node.state
  if (mending?.lowered !== true) return false
  return [...node.document.counters()].some(([peer, end]) => own[peer] === undefined && end > (mending.room[peer] ?? 0))
}

/** The node has mended, when the log is back and the room holds what this computer may bring it: it is as any other again, and `stand` judges this person's place in it. */
export async function endMend(node: MendingNode, allSent: () => boolean, stand: () => Promise<unknown>): Promise<void> {
  const { state, host } = node
  await node.enqueue(async () => {
    if (state.mending?.lowered !== true || node.logBack !== 'taken') return
    const roster = node.roster()
    const edits = roster !== null && roleOf(roster, host.actor.person) === 'edit'
    if (edits && (!allSent() || roomLacks(node))) return
    delete state.mending
    node.forgetRosters()
    node.settleRole()
    node.save()
    await stand()
  })
}

/** Puts the whole log back on a relay that refused a member, whose grant it may have lost. Whether to follow again. */
async function letInAgain(node: MendingNode, client: RelayClient): Promise<boolean> {
  const { state, host } = node
  const { person } = host.actor
  const roster = node.roster()
  if (roster === null || roleOf(roster, person) === null) return false
  return (await sendBack(node, client, inOrder(knownControls(state), person))) === 'taken' && !node.closed
}

/** Opens a room the relay lost again, on a computer of its owner's, with the open it had. Whether to follow again. */
async function openAgain(node: MendingNode, client: RelayClient): Promise<boolean> {
  const { state, host } = node
  const open = knownControls(state).find(({ control }) => 'purpose' in control && control.purpose === 'room-open')?.control as RoomOpen | undefined
  if (open?.subject !== host.actor.person) return false
  const answer = await client.request({ type: 'open', room: state.room, control: open })
  if (answer.ok || answer.code === 'room-exists') return !node.closed
  if (answer.code !== 'closed') host.note('open-again', answer.code)
  return false
}

/**
 * The relay refused this computer's follow. It may have lost the grant that lets this person in, which this computer
 * holds: the log goes back and the room is followed again. Or it may have lost the room, which one of its owner's
 * computers opens again. Once on each line, so a relay that goes on refusing is asked no more.
 */
export async function afterRefusal(node: MendingNode, code: string): Promise<void> {
  const { state, host } = node
  if (node.closed || !state.opened || !node.firstRefusal()) return
  const client = host.client(state.relay)
  const again = code === 'not-allowed' ? await letInAgain(node, client) : await openAgain(node, client)
  if (again) node.follow()
}
