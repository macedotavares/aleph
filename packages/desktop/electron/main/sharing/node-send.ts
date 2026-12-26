// What a shared node sends to its relay (docs/plans/shared-node-live.md, D7,
// D22 to D28), one request at a time, each after the relay answered the one
// before:
//
//   1. the control documents that wait, the room's open first;
//   2. each of this computer's Loro peers' operations the relay hasn't
//      acknowledged, as records that each name one peer (D7, D29);
//   3. a checkpoint, when the records since the last pass 2 MiB or 5,000
//      (D28), and once after the owner's Aleph sent the rows a node was
//      shared with, so a member who joins starts from one (D6).
//
// A request waits in the relay client's outbox through a line that is down,
// so typing offline queues here as counters and nowhere else: a record is cut
// from the document when its turn comes, and holds everything typed since.
//
// What an answer changes is written on the node's own line (`enqueue`), after
// whatever the relay sent before that answer.

import type { RoomControl, RoomOpen } from '@aleph/shared'
import { checkpointFrame, sealRecord } from './envelope.js'
import type { LiveNode } from './node.js'
import type { RelayAnswer, RelayClient } from './relay-client.js'

/** The records since the last checkpoint that make the next one due (D28). */
const CHECKPOINT_RECORDS = 5000
const CHECKPOINT_BYTES = 2 * 1024 * 1024

/** A record's sealed bytes when the relay hasn't said its limit, and what a seal adds to its bytes. */
const RECORD_BYTES = 256 * 1024
const SEAL_ROOM = 64

const isOpen = (control: RoomControl): control is RoomOpen => (control as { purpose?: unknown }).purpose === 'room-open'

/** The answers after which a request is asked again later, unchanged. */
const later = (answer: RelayAnswer): boolean => !answer.ok && (answer.code === 'closed' || answer.code === 'internal')

/** Sends the control documents that wait, in order. False when one must be asked again later. */
async function sendControls(node: LiveNode, client: RelayClient): Promise<boolean> {
  const { state } = node
  for (;;) {
    const control = state.pending[0]
    if (control === undefined) return true
    if (node.closed) return false
    const opening = isOpen(control)
    const answer = await client.request(opening ? { type: 'open', room: state.room, control } : { type: 'put-control', room: state.room, control })
    if (later(answer)) return false
    await node.enqueue(() => {
      if (state.pending[0] === control) state.pending.shift()
      if (answer.ok) node.addControl(answer.n, node.seen, control)
      else if (!(opening && answer.code === 'room-exists')) node.host.note('control', answer.code)
      if (opening) {
        // An open the relay holds already was this computer's own, sent before a line dropped: the follow brings it back with its number.
        state.opened = true
        client.follow(state.room, () => state.heard)
        node.host.emit({ kind: 'changed' })
      }
      node.settleRole()
      node.save()
    })
  }
}

/** Sends one peer's operations the relay hasn't acknowledged, a record at a time. False when the relay refused one or the line closed. */
async function sendPeer(node: LiveNode, client: RelayClient, peer: string, end: number): Promise<boolean> {
  const { state, document, host } = node
  const most = (host.limits(state.relay)?.record ?? RECORD_BYTES) - SEAL_ROOM
  for (;;) {
    const acked = state.own[peer]
    const writing = node.writing()
    if (node.closed) return false
    const span = acked === undefined || writing === null ? null : document.ownSince(peer, acked, most, end)
    if (span === null || writing === null) return true
    const sealed = await sealRecord(host.actor, { room: state.room, epoch: writing.epoch, kind: 'update', peer, bytes: span.bytes }, writing.key)
    const answer = await client.request({ type: 'put-record', room: state.room, envelope: sealed.envelope, bytes: sealed.bytes })
    if (!answer.ok) {
      if (!later(answer)) host.note('record', answer.code)
      return false
    }
    await node.enqueue(() => {
      state.own[peer] = Math.max(state.own[peer] ?? 0, span.end)
      node.acked(answer.n, sealed.size)
    })
  }
}

/** Sends each of this computer's peers' operations the relay hasn't acknowledged. False when the relay refused one or the line closed. */
async function sendRecords(node: LiveNode, client: RelayClient): Promise<boolean> {
  for (const [peer, end] of node.document.counters()) {
    if (node.state.own[peer] !== undefined && !(await sendPeer(node, client, peer, end))) return false
  }
  return true
}

/** Whether every operation of this computer's own that the document holds was acknowledged. */
function allSent(node: LiveNode): boolean {
  const counters = node.document.counters()
  return Object.entries(node.state.own).every(([peer, acked]) => (counters.get(peer) ?? 0) <= acked)
}

/** Whether a checkpoint is due: the records since the last passed D28's sizes, or the owner's first hasn't been written. */
function checkpointDue(node: LiveNode): boolean {
  const { state, keys } = node
  if (node.waiting || node.checkpointRefused || !allSent(node)) return false
  if (keys.node !== null && !state.seeded) return true
  return state.since.records >= CHECKPOINT_RECORDS || state.since.bytes >= CHECKPOINT_BYTES
}

/** Writes a checkpoint of everything this computer took, when one is due. */
async function sendCheckpoint(node: LiveNode, client: RelayClient): Promise<void> {
  const { state, document, host } = node
  const writing = node.writing()
  if (writing === null || !checkpointDue(node)) return
  const covers = state.heard.record
  const frame = checkpointFrame(document.snapshot(), state.peers)
  const sealed = await sealRecord(host.actor, { room: state.room, epoch: writing.epoch, kind: 'checkpoint', peer: document.peer, bytes: frame }, writing.key)
  const answer = await client.request({ type: 'put-record', room: state.room, envelope: sealed.envelope, bytes: sealed.bytes, covers })
  await node.enqueue(() => {
    if (!answer.ok) {
      // A checkpoint the relay refuses for its size is refused again at every try: the records stay, and this run writes no other.
      if (!later(answer)) {
        node.checkpointRefused = true
        host.note('checkpoint', answer.code)
      }
      return
    }
    state.seeded = true
    node.acked(answer.n, 0)
    state.since = { records: 0, bytes: 0 }
    node.save()
  })
}

/** One pass of everything the node has to send. */
async function pass(node: LiveNode): Promise<void> {
  const client = node.host.client(node.state.relay)
  if (!(await sendControls(node, client))) return
  if (!node.state.opened || !(await sendRecords(node, client))) return
  await sendCheckpoint(node, client)
}

const running = new WeakMap<LiveNode, { again: boolean }>()

/** Sends what `node` holds for its relay. A call made while a pass runs has the pass run once more after it. */
export function pump(node: LiveNode): void {
  const held = running.get(node)
  if (held !== undefined) {
    held.again = true
    return
  }
  const mine = { again: true }
  running.set(node, mine)
  const loop = async (): Promise<void> => {
    // `again` is set by a call made while a pass runs, which the reads below can't see from here.
    while (running.get(node)?.again === true) {
      mine.again = false
      await pass(node)
    }
  }
  node.sending = loop()
    .catch((error: unknown) => {
      node.host.note('send', error instanceof Error ? error.name : 'failed')
    })
    .finally(() => {
      running.delete(node)
    })
}
