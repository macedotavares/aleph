// What this computer does for a shared node's other members
// (docs/plans/shared-node.md, D18, D26, D32, D33):
//
//   a request to join   the owner's computer, which holds the node's key,
//                       checks it against the invitation it names. A valid
//                       one is answered with the person's grant and the
//                       content key wrapped for their person key and for the
//                       device that asked, and their card joins `members`.
//                       An invitation answers one request, within seven days
//                       of its making. A request whose proof holds for an
//                       invitation that was used, cancelled or ended is
//                       turned away: a join answer the node's key signs, with
//                       the owner's card sealed for the device that asked, so
//                       the joiner's window says so and names who to ask. A
//                       request naming an invitation this computer didn't
//                       make is left to the owner's computer that made it.
//   a missing wrap      any member's device that holds the epoch's key wraps
//                       it for a member's device the relay says lacks one.
//   presence            another member's caret and selection, sealed as a
//                       record's bytes are and never stored, handed to the
//                       windows that show the node.
//
// And what an owner's computer takes for itself (D23): an owner wrap, the
// node's key in a sealed box for the owner's person key or for one of the
// owner's computers, which the relay hands to the owner's devices alone. A
// computer of the owner's that holds no key of the node opens the wrap made
// for it, or the one for the person's key where it holds that key, and keeps
// the node's key beside the content keys. From then on it invites and
// removes as the computer that shared does.
//
// Presence travels in a frame of this service's own, inside the seal: four
// bytes, the length of a JSON head, big-endian; the head, the sender's proof
// (its device key and the statement that vouches for it); then the bytes the
// sender's window made. The proof is how a member's caret gets a name: the
// relay names a device, and a card names a person.

import { randomBytes } from 'node:crypto'
import { checkJoinRequest, checkOwnerWrap, checkSignedProfile, makeJoinAnswer, makeMemberGrant, roleOf, verifyStatement } from '@aleph/identity'
import {
  formatInviteLink,
  formatNodeLink,
  type DeviceStatement,
  type JoinAnswerReason,
  type JoinCheck,
  type OwnerWrap,
  type PublicKeyHex,
  type RoomControl,
  type SharedInvitation,
} from '@aleph/shared'
import { headedFrame, openPresence, readHeadedFrame, sealPresence } from './envelope.js'
import type { LiveNode } from './node.js'
import { writeNodeKeys, type KeptInvitation } from './node-store.js'
import type { RelayEvent } from './relay-client.js'

/** How long an invitation works (D33). */
export const INVITATION_MS = 7 * 24 * 60 * 60 * 1000

/**
 * How long an invitation and its secret are kept from its making: its own seven days, then the
 * seven days a request made on its last day waits, so every request still waiting has its proof
 * checked before it is answered, and only someone who holds the link learns the owner's name.
 */
const KEPT_MS = 2 * INVITATION_MS

const stamp = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19)}Z`

/** An invitation as the Share window lists it. */
export const shownInvitation = (kept: KeptInvitation): SharedInvitation => ({
  id: kept.id,
  made_at: kept.made_at,
  ends_at: stamp(Date.parse(kept.made_at) + INVITATION_MS),
})

/** The invitations of `node` that still work at `now`. */
export function openInvitations(node: LiveNode, now: number): KeptInvitation[] {
  return node.state.invitations.filter(
    (kept) =>
      kept.link !== true &&
      kept.cancelled !== true &&
      kept.used_by === undefined &&
      node.keys.invitations.has(kept.id) &&
      now <= Date.parse(kept.made_at) + INVITATION_MS,
  )
}

/** Keeps the node's secrets as memory holds them now. False when the key store can't seal. */
async function keepKeys(node: LiveNode): Promise<boolean> {
  const kept = await writeNodeKeys(node.dir, node.host.actor, node.keys)
  if (!kept) node.host.note('keys', 'key-store')
  return kept
}

/** Drops the invitations made longer ago than `KEPT_MS`, with their secrets. */
function dropOldInvitations(node: LiveNode, now: number): void {
  const { state, keys } = node
  const old = new Set(state.invitations.filter((kept) => kept.link !== true && now > Date.parse(kept.made_at) + KEPT_MS).map((kept) => kept.id))
  if (old.size === 0) return
  for (const id of old) keys.invitations.delete(id)
  state.invitations = state.invitations.filter((kept) => !old.has(kept.id))
}

/** A new invitation by link, from the owner's computer (D32): its link is the answer, and is kept nowhere. Null when the key store can't keep its secret. */
export async function makeInvitation(node: LiveNode): Promise<{ link: string; invitation: SharedInvitation } | null> {
  const { state, keys, host } = node
  dropOldInvitations(node, host.clock())
  const kept: KeptInvitation = { id: randomBytes(16).toString('hex'), made_at: stamp(host.clock()) }
  const secret = randomBytes(32).toString('hex')
  keys.invitations.set(kept.id, secret)
  if (!(await keepKeys(node))) {
    keys.invitations.delete(kept.id)
    return null
  }
  state.invitations.push(kept)
  node.save()
  return { link: formatInviteLink({ relay: state.relay, node: state.room, invite: kept.id, secret }), invitation: shownInvitation(kept) }
}

/** The node's one link, made at the first ask and the same from then on. */
export async function linkOf(node: LiveNode, page: string): Promise<string | null> {
  const { state, keys, host } = node
  let kept = state.invitations.find((held) => held.link === true)
  if (kept === undefined) {
    kept = { id: randomBytes(16).toString('hex'), made_at: stamp(host.clock()), link: true }
    keys.invitations.set(kept.id, randomBytes(32).toString('hex'))
    if (!(await keepKeys(node))) return null
    state.invitations.push(kept)
    node.save()
  }
  const secret = keys.invitations.get(kept.id)
  return secret === undefined ? null : formatNodeLink({ relay: state.relay, node: state.room, invite: kept.id, secret }, page)
}

/** The node's link stops working for good: the next one asked for is another. */
export async function resetLink(node: LiveNode): Promise<boolean> {
  const { state, keys } = node
  const kept = state.invitations.find((held) => held.link === true)
  if (kept === undefined) return true
  keys.invitations.delete(kept.id)
  if (!(await keepKeys(node))) return false
  state.invitations = state.invitations.filter((held) => held !== kept)
  node.save()
  return true
}

/** An invitation cancelled: a request that names it is turned away, as one that names a used invitation is. */
export function cancelInvitation(node: LiveNode, id: string): boolean {
  const kept = node.state.invitations.find((held) => held.id === id)
  if (kept === undefined || kept.used_by !== undefined || kept.cancelled === true) return false
  kept.cancelled = true
  node.save()
  return true
}

/** The wraps the room's log or this computer's outbox holds already, as `<device or person>:<epoch>`. */
function wrapped(node: LiveNode): Set<string> {
  const out = new Set<string>()
  const add = (control: RoomControl): void => {
    const wrap = (control as { wrap?: { to?: unknown; epoch?: unknown } }).wrap
    if (wrap !== undefined) out.add(`${String(wrap.to)}:${String(wrap.epoch)}`)
  }
  for (const held of node.state.controls) add(held.control)
  for (const control of node.state.pending) add(control)
  return out
}

/** Why `kept` can't take a request from `person` at `now`: null when it can, `theirs` when it answered this person already. */
function refusalOf(node: LiveNode, kept: KeptInvitation, person: PublicKeyHex, now: number): JoinAnswerReason | 'theirs' | null {
  if (kept.link === true) {
    const roster = node.roster()
    if (roster !== null && roleOf(roster, person) !== null) return 'theirs'
    return node.document.audience() === 'link-edit' || node.document.audience() === 'link-view' ? null : 'used'
  }
  if (kept.used_by !== undefined) return kept.used_by === person ? 'theirs' : 'used'
  if (kept.cancelled === true) return 'used'
  return now > Date.parse(kept.made_at) + INVITATION_MS ? 'ended' : null
}

type Asked = Extract<JoinCheck, { ok: true }>

/**
 * A request its invitation can't take, turned away (D33): the node's key signs why, and the
 * owner's card rides sealed for the device that asked. The relay keeps the answer in the
 * knock's place for that person alone. An answer the relay doesn't take now is made again at
 * the next follow, when the relay hands this computer the knock again.
 */
function turnAway(node: LiveNode, kept: KeptInvitation, asked: Asked, answer: JoinAnswerReason): void {
  const { state, keys, host } = node
  if (keys.node === null) return
  const doc = makeJoinAnswer(keys.node, { person: asked.person, device: asked.device, invite: kept.id, answer, card: host.actor.card(), at: host.clock() })
  void host
    .client(state.relay)
    .request({ type: 'turn-away', room: state.room, answer: doc })
    .then((said) => {
      if (!said.ok && said.code !== 'closed') host.note('join', said.code)
    })
}

/**
 * A request to join, answered when this computer holds the node's key and made the invitation
 * the request names: with the grant when the invitation still works, turned away when it was
 * used, cancelled or ended. Either way only once the request's proof holds.
 */
async function answerKnock(node: LiveNode, request: unknown): Promise<void> {
  const { state, keys, host } = node
  const named = (request as { request?: { invite?: unknown } } | null)?.request?.invite
  const kept = state.invitations.find((held) => held.id === named)
  const secret = kept === undefined ? undefined : keys.invitations.get(kept.id)
  if (keys.node === null || kept === undefined || secret === undefined) return
  const check = checkJoinRequest(request, { node: state.room, invite: kept.id, secret }, { removals: host.removals() })
  if (!check.ok) {
    host.note('join', check.reason)
    return
  }
  const refusal = refusalOf(node, kept, check.person, host.clock())
  if (refusal === 'theirs') return
  if (refusal !== null) turnAway(node, kept, check, refusal)
  else await admit(node, kept, check)
}

/** A request for an invitation that still works, answered with the person's grant and the content key wrapped for them (D32). */
async function admit(node: LiveNode, invitation: KeptInvitation, check: Asked): Promise<void> {
  const { state, keys, host, document } = node
  const writing = node.writing()
  if (keys.node === null || writing === null) return
  // The card rides sealed in the request: it is the person's own only when their device signed it.
  const card = checkSignedProfile(check.card, { removals: host.removals() })
  if (!card.ok || check.card.profile.author !== check.person) {
    host.note('join', 'bad-card')
    return
  }
  const wrap = { room: state.room, epoch: writing.epoch, epochKey: writing.key }
  const forPerson = await host.actor.wrap({ ...wrap, to: check.person, kind: 'person' })
  const forDevice = await host.actor.wrap({ ...wrap, to: check.device, kind: 'device' })
  // An invitation answers one request (D33): it is spent in the write that queues its grant.
  if (invitation.link === true) (state.byLink ??= []).push(check.person)
  else invitation.used_by = check.person
  const role = invitation.link === true && document.audience() === 'link-view' ? 'view' : 'edit'
  state.pending.push(makeMemberGrant(keys.node, { person: check.person, role, at: host.clock() }), forPerson, forDevice)
  const before = document.version()
  document.setMember(check.card)
  if (invitation.link !== true) document.name(check.person)
  document.save()
  node.save()
  // The card is this computer's own operation, and the member's later edits stand on it: a window without it would hold them back.
  node.show(document.updatesSince(before), null)
  host.emit({ kind: 'changed' })
  host.pump(node)
}

/** The content key wrapped for each member's device the relay says lacks it (D26), when this computer holds that epoch's key. */
async function answerNeedsWrap(node: LiveNode, epoch: number, devices: readonly DeviceStatement[]): Promise<void> {
  const { state, keys, host } = node
  const roster = node.roster()
  const key = keys.epochs.get(epoch)
  if (roster === null || key === undefined || roleOf(roster, host.actor.person) === null) return
  const have = wrapped(node)
  const removed = new Set(host.removals().map((removal) => removal.subject))
  let any = false
  for (const statement of devices) {
    // The statements come from the relay: each is read as a device's only once its form and signature hold.
    if (!verifyStatement(statement) || (statement as { purpose: unknown }).purpose !== 'device') continue
    const { issuer: person, subject: device } = statement
    if (roleOf(roster, person) === null) continue
    if (removed.has(device) || have.has(`${device}:${String(epoch)}`)) continue
    state.pending.push(await host.actor.wrap({ room: state.room, to: device, kind: 'device', epoch, epochKey: key }))
    have.add(`${device}:${String(epoch)}`)
    any = true
  }
  if (!any) return
  node.save()
  host.pump(node)
}

/** The devices whose proof was checked, each with its person, by the statement's signature. */
const vouched = new Map<string, PublicKeyHex>()

/** The person the frame's proof shows `device` signs for, and the window's bytes; null for a frame or a proof that doesn't hold. */
function readPresence(frame: Uint8Array, device: PublicKeyHex): { person: PublicKeyHex; bytes: Uint8Array } | null {
  const read = readHeadedFrame(frame)
  if (read === null) return null
  const { head } = read
  // The head comes from another member's device: it is read as a proof only once each part holds.
  const proof = (typeof head === 'object' && head !== null ? head : {}) as {
    device?: unknown
    statement?: { subject?: unknown; purpose?: unknown; sig?: unknown; issuer?: unknown }
  }
  const statement = proof.statement
  if (proof.device !== device || typeof statement !== 'object' || statement.subject !== device || statement.purpose !== 'device') return null
  const key = `${device}:${String(statement.sig)}`
  let person = vouched.get(key)
  if (person === undefined) {
    if (!verifyStatement(statement) || typeof statement.issuer !== 'string') return null
    if (vouched.size > 256) vouched.clear()
    person = statement.issuer
    vouched.set(key, person)
  }
  return { person, bytes: read.rest }
}

/** Another device's presence, opened and handed to the windows that show the node, when its device is a member's. */
function takePresence(node: LiveNode, event: Extract<RelayEvent, { type: 'presence' }>): void {
  const { state, keys, host } = node
  const key = keys.epochs.get(event.epoch)
  const roster = node.roster()
  if (key === undefined || roster === null) return
  const frame = openPresence({ room: state.room, device: event.device, epochKey: key }, event.bytes)
  const read = frame === null ? null : readPresence(frame, event.device)
  if (read === null || roleOf(roster, read.person) === null) return
  if (host.removals().some((removal) => removal.subject === event.device)) return
  if (read.bytes.length === 0) {
    host.here(node, read.person)
    return
  }
  // Someone reading a release sees nobody write, and nobody sees them.
  if (node.windows.size === 0 || node.release.reading) return
  host.emit({ kind: 'presence', presence: { node: node.id, person: read.person, device: event.device, bytes: read.bytes }, to: [...node.windows] })
}

/** A window's presence sealed and sent to the room (D18). It is dropped while the relay is away, and never stored. False with no key to seal it. */
export function sendPresence(node: LiveNode, bytes: Uint8Array): boolean {
  const { state, keys, host } = node
  const roster = node.roster()
  const key = roster === null ? undefined : keys.epochs.get(roster.epoch)
  if (roster === null || key === undefined || !state.opened || node.release.reading) return false
  const sealed = sealPresence({ room: state.room, device: host.actor.device, epochKey: key }, headedFrame(host.actor.proof, bytes))
  host.client(state.relay).presence(state.room, roster.epoch, sealed)
  return true
}

/**
 * An owner wrap the relay handed over (D23). It counts only when the node's key signed it:
 * the key it is for is noted, so no computer wraps for it again, and a computer of the owner's
 * that holds no key of the node opens it when it is for this device or for the person's key.
 * What opens is the node's key or nothing (`openOwnerWrap` in `@aleph/identity`).
 */
async function takeOwnerWrap(node: LiveNode, wrap: OwnerWrap): Promise<void> {
  const { state, keys, host } = node
  const check = checkOwnerWrap(wrap, state.room)
  if (!check.ok) {
    host.note('owner-wrap', check.reason)
    return
  }
  const keyed = (state.keyed ??= [])
  if (!keyed.includes(check.to)) {
    keyed.push(check.to)
    node.saveSoon()
  }
  if (keys.node !== null || state.owner !== host.actor.person) return
  if (check.to !== (check.kind === 'device' ? host.actor.device : host.actor.person)) return
  const seed = await host.actor.openOwnerWrap(wrap, state.room)
  if (seed === null) return
  keys.node = seed
  // A key store that can't seal now leaves the key in memory for this run: the relay hands the wrap over again at the next start.
  await keepKeys(node)
  host.emit({ kind: 'changed' })
  host.pump(node)
}

/** What the relay sent that asks this computer to act for another member, or that is for an owner's computer alone. */
export async function duty(node: LiveNode, event: RelayEvent): Promise<void> {
  if (event.type === 'knock') await answerKnock(node, event.request)
  else if (event.type === 'needs-wrap') await answerNeedsWrap(node, event.epoch, event.devices)
  else if (event.type === 'presence') takePresence(node, event)
  else if (event.type === 'owner-wrap') await takeOwnerWrap(node, event.wrap)
}
