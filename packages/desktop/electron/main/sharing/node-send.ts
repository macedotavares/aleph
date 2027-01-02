// What a shared node sends to its relay (docs/plans/shared-node.md, D7,
// D22 to D28), one request at a time, each after the relay answered the one
// before:
//
//   1. the control documents that wait, the room's open first. The rest
//      waits until the relay said `caught-up` on the line: before it this
//      computer holds a part of the room's log, and can't tell its person's
//      place (docs/formats/shared-node.md, The line to a relay);
//   1b. on a computer that holds the node's key, that key wrapped for the
//      owner's person key and for each of the owner's other computers the
//      relay holds no owner wrap for (D23), so the recovery sheet and those
//      computers can invite and remove;
//   2. each of this computer's Loro peers' operations the relay hasn't
//      acknowledged, as records that each name one peer (D7, D29);
//   3. a checkpoint, when the records since the last pass 2 MiB or 5,000
//      (D28), and once after the owner's Aleph sent the rows a node was
//      shared with, so a member who joins starts from one (D6);
//   4. this person's accept of a node someone else shared with them, once,
//      when the room's log doesn't hold one that counts (`accepted.ts`).
//
// A node of many rows was built in the jobs process, which left its rows cut
// into records and its snapshot beside the document (`seed-cut.ts`): those
// records are sent first, read from their files, and the first checkpoint is
// that snapshot, covering exactly them. Cut from the document here, they held
// the main process for hundreds of milliseconds each at 10,000 rows.
//
// A later checkpoint of a large node is cut in the jobs process too
// (`checkpoint-away.ts`): the pass that finds it due asks for it and ends,
// records go on being taken and sent, and the pass the job's answer starts
// sends the snapshot, which covers the records heard when it was asked for.
//
// A request waits in the relay client's outbox through a line that is down,
// so typing offline queues here as counters and nowhere else: a record is cut
// from the document when its turn comes, and holds everything typed since.
//
// What an answer changes is written on the node's own line (`enqueue`), after
// whatever the relay sent before that answer.
//
// Each acknowledgement takes off the changes it covers from the node's count
// of what waits (`unsent.ts`), for the "not yet sent" mark.

import { makeMemberGrant, makeOwnerWrap, nextSeq } from '@aleph/identity'
import type { MemberGrant, PublicKeyHex, RelayLimits, RoomControl, RoomOpen } from '@aleph/shared'
import { sayAccepted } from './accepted.js'
import { checkpointFrame, sealRecord } from './envelope.js'
import { keepJoined } from './audience.js'
import { countSpans, endMend, lowerOwn, putLogBack, roomLacks } from './mend.js'
import { epochRefused, wrapsWith } from './removal.js'
import type { LiveNode } from './node.js'
import { dropped, typed } from './reading.js'
import type { RelayAnswer, RelayClient } from './relay-client.js'

/** The records since the last checkpoint that make the next one due (D28). */
const CHECKPOINT_RECORDS = 5000
const CHECKPOINT_BYTES = 2 * 1024 * 1024

/** A record's sealed bytes when the relay hasn't said its limit, and what a seal adds to its bytes. */
const RECORD_BYTES = 256 * 1024
const SEAL_ROOM = 64

/** The most bytes of operations one record carries to a relay with these limits, or with none said yet. */
export const recordBytes = (limits: RelayLimits | null): number => (limits?.record ?? RECORD_BYTES) - SEAL_ROOM

const isOpen = (control: RoomControl): control is RoomOpen => (control as { purpose?: unknown }).purpose === 'room-open'

/** The answers after which a request is asked again later, unchanged. */
const later = (answer: RelayAnswer): boolean => !answer.ok && (answer.code === 'closed' || answer.code === 'internal')

/** Names someone again whom a grant would have added, and who had come by the link meanwhile: their stay goes on. */
function grantAgain(node: LiveNode, { subject, role }: MemberGrant): void {
  const came = node.said()?.members.find(({ person, by_link }) => person === subject && by_link === true)
  if (came === undefined || node.keys.node === null) return
  const seq = nextSeq(node.roster(), node.state.pending)
  node.state.pending.push(makeMemberGrant(node.keys.node, { person: subject, role, changes: came.seq, seq, at: node.host.clock() }))
}

/** What follows a control document of this computer's that the relay refused, where something does. `joins` is how many joins an audience was sent with. */
async function controlRefused(node: LiveNode, control: RoomControl, code: string, joins: number): Promise<void> {
  node.host.note('control', code)
  if (!('purpose' in control)) return
  // An epoch the relay refused was started first by another of the owner's computers (`removal.ts`).
  if (control.purpose === 'epoch') await epochRefused(node, control.epoch)
  if (control.purpose === 'node-audience' && code === 'more-joined') keepJoined(node, control, joins)
  if (control.purpose === 'member-grant' && code === 'already-member') grantAgain(node, control)
}

/**
 * The relay answered this person's join by the node's link, with no number taken from it: the room is heard from its
 * start, where the join has its own place. Someone who is a member already needs none, as one the owner named is.
 * After any other refusal the node gives up here (`link-arrive.ts`).
 */
function joinAnswered(node: LiveNode, answer: RelayAnswer): void {
  const code = answer.ok || answer.code === 'already-member' ? null : answer.code
  // `later` keeps a join whose line dropped from getting here.
  const refusal = code === 'closed' ? 'internal' : code
  if (refusal === null) {
    node.state.opened = true
    node.follow()
  } else node.host.note('join', refusal)
  node.host.joined(node, refusal)
}

/** Sends the control documents that wait, in order. False when one must be asked again later. */
async function sendControls(node: LiveNode, client: RelayClient): Promise<boolean> {
  const { state } = node
  for (;;) {
    const control = state.pending[0]
    if (control === undefined) return true
    if (node.closed) return false
    const opening = isOpen(control)
    const heard = state.joins_heard?.[control.sig]
    const wraps = wrapsWith(control, state.pending)
    const beside = { ...(heard === undefined ? {} : { joins: heard }), ...(wraps.length === 0 ? {} : { wraps }) }
    const answer = await client.request(opening ? { type: 'open', room: state.room, control } : { type: 'put-control', room: state.room, control, ...beside })
    if (later(answer)) return false
    await node.enqueue(async () => {
      if (state.pending[0] === control) state.pending.shift()
      delete state.joins_heard?.[control.sig]
      if ('join' in control) joinAnswered(node, answer)
      else if (answer.ok) {
        node.addControl(answer, node.seen, control)
        if ('purpose' in control && (control.purpose === 'epoch' || control.purpose === 'node-audience')) dropped(node)
        // The relay stored an epoch's wraps with it, and hands each back with its place in the log.
        state.pending = state.pending.filter((waiting) => !wraps.some(({ sig }) => sig === waiting.sig))
      } else if (!(opening && answer.code === 'room-exists')) await controlRefused(node, control, answer.code, heard ?? 0)
      if (opening) {
        // An open the relay holds already was this computer's own, sent before a line dropped: the follow brings it back with its number.
        state.opened = true
        node.follow()
        node.host.emit({ kind: 'changed' })
      }
      node.settleRole()
      node.save()
      // A document of this computer's own took its place in the log, as one heard does: a removal that landed after another computer's epoch is owed a key of its own (`standing.ts`).
      await node.host.stand(node, false)
    })
  }
}

/**
 * Sends the node's key wrapped for each key of its owner's the relay holds no owner wrap for
 * (D23): the owner's person key, which a recovery sheet brings back, and each of the owner's
 * other computers as the identity lists them now. Only a computer that holds the node's key
 * makes one, since the node's key signs it. False when one must be asked again later.
 */
async function sendOwnerWraps(node: LiveNode, client: RelayClient): Promise<boolean> {
  const { state, keys, host } = node
  const seed = keys.node
  if (seed === null || node.ownerWrapsRefused) return true
  const owed: Array<{ to: PublicKeyHex; kind: 'person' | 'device' }> = [
    { to: host.actor.person, kind: 'person' },
    ...host.devices().map((to) => ({ to, kind: 'device' as const })),
  ]
  for (const target of owed) {
    // A stopped node's key is wiped: nothing is made from it after.
    if (node.closed) return false
    if (state.keyed?.includes(target.to) === true) continue
    const wrap = makeOwnerWrap(seed, { ...target, at: host.clock() })
    const answer = await client.request({ type: 'put-owner-wrap', room: state.room, wrap })
    if (later(answer)) return false
    await node.enqueue(() => {
      if (!answer.ok) {
        // A relay that refuses one refuses it again at every try: this run sends no other.
        node.ownerWrapsRefused = true
        host.note('owner-wrap', answer.code)
        return
      }
      const keyed = (state.keyed ??= [])
      if (!keyed.includes(target.to)) keyed.push(target.to)
      node.save()
    })
    if (!answer.ok) return true
  }
  return true
}

/** Sends one peer's operations the relay hasn't acknowledged, a record at a time. False when the relay refused one or the line closed. */
async function sendPeer(node: LiveNode, client: RelayClient, peer: string, end: number): Promise<boolean> {
  const { state, document, host } = node
  const most = recordBytes(host.limits(state.relay))
  for (;;) {
    const acked = state.own[peer]
    const writing = node.writing()
    if (node.closed) return false
    if (acked === undefined || writing === null) return true
    const cut = node.seed.span(peer, acked, most)
    const span = cut ?? document.ownSince(peer, acked, most, end)
    if (span === null) return true
    const sealed = await sealRecord(host.actor, { room: state.room, epoch: writing.epoch, kind: 'update', peer, bytes: span.bytes }, writing.key)
    const answer = await client.request({ type: 'put-record', room: state.room, envelope: sealed.envelope, bytes: sealed.bytes })
    if (!answer.ok) {
      if (!later(answer)) host.note('record', answer.code)
      return false
    }
    await node.enqueue(() => {
      state.own[peer] = Math.max(state.own[peer] ?? 0, span.end)
      node.acked(answer, sealed.size)
      typed(node, answer.n)
      if (cut !== null) node.seed.acked(span.end, answer, state.since)
      node.unsent.settle(state.own)
    })
  }
}

/** Sends each of this computer's peers' operations the relay hasn't acknowledged, the cut rows' peer first. False when the relay refused one or the line closed. */
async function sendRecords(node: LiveNode, client: RelayClient): Promise<boolean> {
  const first = node.seed.peer
  const peers = [...node.document.counters()].sort(([a], [b]) => Number(b === first) - Number(a === first))
  for (const [peer, end] of peers) {
    if (node.state.own[peer] !== undefined && !(await sendPeer(node, client, peer, end))) return false
  }
  return true
}

/** Whether every operation of this computer's own that the document holds was acknowledged. */
function allSent(node: LiveNode): boolean {
  const counters = node.document.counters()
  return Object.entries(node.state.own).every(([peer, acked]) => (counters.get(peer) ?? 0) <= acked)
}

/**
 * Whether a checkpoint is due: the records since the last passed D28's sizes, the owner's first hasn't been written, or
 * the relay lost rows that this document alone may hold. None is written while operations wait for ones they build on
 * (`incomplete`): the snapshot would lack them, and the relay drops the record that brought them.
 */
function checkpointDue(node: LiveNode): boolean {
  if (node.waiting || node.checkpointRefused || !allSent(node)) return false
  return checkpointOwed(node) && !node.document.incomplete
}

function checkpointOwed(node: LiveNode): boolean {
  const { state, keys } = node
  if (roomLacks(node)) return true
  if (keys.node !== null && !state.seeded) return true
  // A new epoch's checkpoint, once the room is in it (D27).
  if (state.rekeyed !== undefined && node.writing()?.epoch === state.rekeyed) return true
  return state.since.records >= CHECKPOINT_RECORDS || state.since.bytes >= CHECKPOINT_BYTES
}

/**
 * A large node's snapshot asked of the jobs process, for the checkpoint that
 * is due (`checkpoint-away.ts`). True when it is being cut there: the pass
 * ends, and the one the job's answer starts sends it. False for a node small
 * enough to export here, and where there is no jobs process.
 */
function cutAway(node: LiveNode): boolean {
  const { state, document, host } = node
  const jobs = host.jobs()
  if (jobs === null || document.size() < host.bigFrom) return false
  // The job reads the node's store: it holds everything the snapshot covers before the job is asked.
  document.save()
  node.away.begin(jobs, document.point(), { covers: state.heard.record, mark: state.marks?.record ?? null, since: { ...state.since } }, (cut) => {
    void node.enqueue(() => {
      if (!cut) {
        // A snapshot that can't be cut is not cut here in its place, where it would hold this process: the records stay, and the next start tries again.
        node.checkpointRefused = true
        host.note('checkpoint', 'job')
      }
      host.pump(node)
    })
  })
  return true
}

/** Writes a checkpoint of everything this computer took, when one is due. */
async function sendCheckpoint(node: LiveNode, client: RelayClient): Promise<void> {
  const { state, keys, document, host } = node
  const writing = node.writing()
  if (writing === null || !checkpointDue(node)) return
  // The first checkpoint of a node built in the jobs process is the snapshot kept then, which covers the records it was cut into.
  // A later one of a large node is the snapshot the jobs process cut, which covers the records heard when it was asked for.
  const built = (keys.node !== null && !state.seeded ? node.seed.checkpoint(document) : null) ?? node.away.take()
  if (built === null && (node.away.making || cutAway(node))) return
  const covers = built?.covers ?? state.heard.record
  const mark = built === null ? (state.marks?.record ?? null) : built.mark
  const snapshot = built?.snapshot ?? document.snapshot()
  const frame = checkpointFrame(snapshot, state.peers, state.persons)
  const sealed = await sealRecord(host.actor, { room: state.room, epoch: writing.epoch, kind: 'checkpoint', peer: document.peer, bytes: frame }, writing.key)
  const answer = await client.request({ type: 'put-record', room: state.room, envelope: sealed.envelope, bytes: sealed.bytes, covers, covers_mark: mark })
  await node.enqueue(() => {
    if (!answer.ok) {
      if (answer.code === 'bad-covers') {
        // Another member's checkpoint came first. It is on its way here, and the next one due is cut from what it brings.
        node.seed.remove()
        node.away.drop()
        return
      }
      // A checkpoint the relay refuses for its size is refused again at every try: the records stay, and this run writes no other.
      if (!later(answer)) {
        node.checkpointRefused = true
        node.away.drop()
        host.note('checkpoint', answer.code)
      }
      return
    }
    // The records after the ones a built checkpoint covers still count toward the next.
    const after =
      built === null
        ? { records: 0, bytes: 0 }
        : { records: Math.max(0, state.since.records - built.since.records), bytes: Math.max(0, state.since.bytes - built.since.bytes) }
    state.seeded = true
    if (state.rekeyed !== undefined && state.rekeyed <= writing.epoch) delete state.rekeyed
    node.acked(answer, 0)
    if (state.mending !== undefined) countSpans(state.mending.room, snapshot)
    state.since = after
    node.seed.remove()
    node.away.drop()
    node.save()
  })
}

/** One pass of everything the node has to send. */
async function pass(node: LiveNode): Promise<void> {
  const client = node.host.client(node.state.relay)
  // After a relay was put back to an older copy, the log it lost goes before anything else.
  if (!(await putLogBack(node, client))) return
  if (!(await sendControls(node, client))) return
  // Until the relay said `caught-up`, this computer holds a part of the room's log: it sends nothing its person's place decides.
  if (!node.state.opened || !node.caughtUp || !(await lowerOwn(node))) return
  if (!(await sendOwnerWraps(node, client)) || !(await sendRecords(node, client))) return
  await sendCheckpoint(node, client)
  if (node.state.mending !== undefined)
    await endMend(
      node,
      () => allSent(node),
      () => node.host.stand(node, false),
    )
  await sayAccepted(node)
}

const running = new WeakMap<LiveNode, { again: boolean }>()

/** The line came up: the room's log counts as whole again once the relay says so on it, and what `node` holds goes. */
export function greet(node: LiveNode): void {
  node.lineUp()
  pump(node)
}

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
