// What this computer does for a shared node's other members
// (docs/plans/shared-node-live.md, D18, D26, D32, D33):
//
//   a request to join   the owner's computer, which holds the node's key,
//                       checks it against the invitation it names. A valid
//                       one is answered with the person's grant and the
//                       content key wrapped for their person key and for the
//                       device that asked, and their card joins `members`.
//                       An invitation answers one request, within seven days
//                       of its making.
//   a missing wrap      any member's device that holds the epoch's key wraps
//                       it for a member's device the relay says lacks one.
//   presence            another member's caret and selection, sealed as a
//                       record's bytes are and never stored, handed to the
//                       windows that show the node.
//
// Presence travels in a frame of this service's own, inside the seal: four
// bytes, the length of a JSON head, big-endian; the head, the sender's proof
// (its device key and the statement that vouches for it); then the bytes the
// sender's window made. The proof is how a member's caret gets a name: the
// relay names a device, and a card names a person.

import { randomBytes } from 'node:crypto'
import { checkJoinRequest, checkSignedProfile, makeMemberGrant, roleOf, verifyStatement } from '@aleph/identity'
import { formatInviteLink, type DeviceStatement, type PublicKeyHex, type RoomControl, type SharedInvitation } from '@aleph/shared'
import { headedFrame, openPresence, readHeadedFrame, sealPresence } from './envelope.js'
import type { LiveNode } from './node.js'
import { writeNodeKeys, type KeptInvitation } from './node-store.js'
import type { RelayEvent } from './relay-client.js'

/** How long an invitation works (D33). */
export const INVITATION_MS = 7 * 24 * 60 * 60 * 1000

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
    (kept) => kept.cancelled !== true && kept.used_by === undefined && node.keys.invitations.has(kept.id) && now <= Date.parse(kept.made_at) + INVITATION_MS,
  )
}

/** Keeps the node's secrets as memory holds them now. False when the key store can't seal. */
async function keepKeys(node: LiveNode): Promise<boolean> {
  const kept = await writeNodeKeys(node.dir, node.host.actor, node.keys)
  if (!kept) node.host.note('keys', 'key-store')
  return kept
}

/** A new invitation by link, from the owner's computer (D32): its link is the answer, and is kept nowhere. Null when the key store can't keep its secret. */
export async function makeInvitation(node: LiveNode): Promise<{ link: string; invitation: SharedInvitation } | null> {
  const { state, keys, host } = node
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

/** An invitation cancelled: its secret is dropped, and a request that names it is never answered. */
export async function cancelInvitation(node: LiveNode, id: string): Promise<boolean> {
  const kept = node.state.invitations.find((held) => held.id === id)
  if (kept === undefined || kept.used_by !== undefined) return false
  kept.cancelled = true
  node.keys.invitations.delete(id)
  node.save()
  await keepKeys(node)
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

/** A request to join, answered when this computer holds the node's key and the request holds for an invitation that still works. */
async function answerKnock(node: LiveNode, request: unknown): Promise<void> {
  const { state, keys, host, document } = node
  const writing = node.writing()
  const named = (request as { request?: { invite?: unknown } } | null)?.request?.invite
  const invitation = openInvitations(node, host.clock()).find((kept) => kept.id === named)
  const secret = invitation === undefined ? undefined : keys.invitations.get(invitation.id)
  if (keys.node === null || writing === null || invitation === undefined || secret === undefined) return
  const check = checkJoinRequest(request, { node: state.room, invite: invitation.id, secret }, { removals: host.removals() })
  if (!check.ok) {
    host.note('join', check.reason)
    return
  }
  // The card rides sealed in the request: it is the person's own only when their device signed it.
  const card = checkSignedProfile(check.card, { removals: host.removals() })
  if (!card.ok || check.card.profile.author !== check.person) {
    host.note('join', 'bad-card')
    return
  }
  const wrap = { room: state.room, epoch: writing.epoch, epochKey: writing.key }
  const forPerson = await host.actor.wrap({ ...wrap, to: check.person, kind: 'person' })
  const forDevice = await host.actor.wrap({ ...wrap, to: check.device, kind: 'device' })
  // An invitation answers one request (D33): it is spent before its grant leaves.
  invitation.used_by = check.person
  keys.invitations.delete(invitation.id)
  if (!(await keepKeys(node))) return
  state.pending.push(makeMemberGrant(keys.node, { person: check.person, role: 'edit', at: host.clock() }), forPerson, forDevice)
  document.setMember(check.card)
  document.save()
  node.save()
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
  if (key === undefined || roster === null || node.windows.size === 0) return
  const frame = openPresence({ room: state.room, device: event.device, epochKey: key }, event.bytes)
  const read = frame === null ? null : readPresence(frame, event.device)
  if (read === null || roleOf(roster, read.person) === null) return
  if (host.removals().some((removal) => removal.subject === event.device)) return
  host.emit({ kind: 'presence', presence: { node: node.id, person: read.person, device: event.device, bytes: read.bytes }, to: [...node.windows] })
}

/** A window's presence sealed and sent to the room (D18). It is dropped while the relay is away, and never stored. */
export function sendPresence(node: LiveNode, bytes: Uint8Array): void {
  const { state, keys, host } = node
  const roster = node.roster()
  const key = roster === null ? undefined : keys.epochs.get(roster.epoch)
  if (roster === null || key === undefined || !state.opened) return
  const sealed = sealPresence({ room: state.room, device: host.actor.device, epochKey: key }, headedFrame(host.actor.proof, bytes))
  host.client(state.relay).presence(state.room, roster.epoch, sealed)
}

/** What the relay sent that asks this computer to act for another member. */
export async function duty(node: LiveNode, event: RelayEvent): Promise<void> {
  if (event.type === 'knock') await answerKnock(node, event.request)
  else if (event.type === 'needs-wrap') await answerNeedsWrap(node, event.epoch, event.devices)
  else if (event.type === 'presence') takePresence(node, event)
}
