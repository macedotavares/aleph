// Taking people out of a shared node, on its owner's computer (docs/plans/shared-node.md, SN4 step 3, D27).
//
// The owner's Aleph signs a removal for each person, starts the next epoch, and wraps that epoch's new content key
// for everyone who stays: each person's own key, and this computer's. The removals and the epoch take the next
// numbers of the node's key, the epoch's the highest, so each removal holds over every statement about its person
// that this computer knows (docs/formats/shared-node.md, The numbers of the node's key). All of it is queued in one
// write of the node's state, the removals first, so a stop at any point leaves either nothing changed or the whole
// change waiting to be sent. A member's Aleph wraps the new key for a device only when the owner wrapped it for that device's person
// (`node-duties.ts`, `mayHaveKey`), so a relay that keeps a removal from a member gets no key out of them for whoever was removed.
//
// The new key is written to this computer's sealed keys after the state. A stop between the two, or a key store
// that can't seal then, leaves the key in the log all the same, wrapped for this computer: `recoverKeys` opens it at
// the next start, and whenever the node's own documents were sent.
//
// Someone who leaves (`leave.ts`) held the key of the epoch they left in. The owner's Aleph starts a new one when
// it next reads the log to its end (`rekeyIfOwed`), and so it does after a removal that reached the relay with no
// epoch after it, which a second computer of the owner's can cause by starting an epoch at the same moment.

import { makeEpoch, makeMemberRemoval, newEpochKey, roleOf } from '@aleph/identity'
import type { KeyWrap, PublicKeyHex, RoomControl } from '@aleph/shared'
import { controlOf } from './envelope.js'
import { membersNow, signedNext } from './owner-word.js'
import { writeNodeKeys } from './node-store.js'
import type { LiveNode } from './node.js'

const wrapOf = (control: RoomControl): KeyWrap['wrap'] | null => ('wrap' in control ? control.wrap : null)
const epochOf = (control: RoomControl): number | null => ('purpose' in control && control.purpose === 'epoch' ? control.epoch : null)
/** The person a control document ends the membership of: a removal's subject, or a leave's own person. */
const endedBy = (control: RoomControl): PublicKeyHex | null => {
  if ('leave' in control) return control.leave.person
  return 'purpose' in control && control.purpose === 'member-removal' ? control.subject : null
}

/** Every control document the node holds: the room's log as heard, then what this computer still has to send. */
const everyControl = (node: LiveNode): RoomControl[] => [...node.log.map(({ control }) => control), ...node.state.pending]

/** The wraps of `control`'s key among `pending`, where it starts an epoch: they go to the relay with it, in one write. */
export function wrapsWith(control: RoomControl, pending: readonly RoomControl[]): KeyWrap[] {
  const epoch = epochOf(control)
  return epoch === null ? [] : pending.filter((waiting): waiting is KeyWrap => wrapOf(waiting)?.epoch === epoch)
}

/** The epoch after the last one any document started, heard or waiting. */
const nextEpoch = (node: LiveNode): number => Math.max(0, ...everyControl(node).map((control) => epochOf(control) ?? 0)) + 1

/**
 * `gone` taken out of the node, and a new epoch started for those who stay, in one write (D27). With nobody in
 * `gone` it starts the epoch alone, after someone left. False when this computer can't act for the owner now.
 */
export async function removeMembers(node: LiveNode, gone: readonly PublicKeyHex[]): Promise<boolean> {
  const { keys, state, host } = node
  const seed = keys.node
  if (seed === null) return false
  const staying = membersNow(node)
    .map(({ person }) => person)
    .filter((person) => !gone.includes(person))
  const epoch = nextEpoch(node)
  const epochKey = newEpochKey()
  const wrap = { room: state.room, epoch, epochKey }
  const wraps: KeyWrap[] = []
  for (const to of staying) wraps.push(await host.actor.wrap({ ...wrap, to, kind: 'person' }))
  wraps.push(await host.actor.wrap({ ...wrap, to: host.actor.device, kind: 'device' }))
  const { seq, at } = signedNext(node)
  const removals = gone.map((person, nth) => makeMemberRemoval(seed, { person, seq: seq + nth, at }))
  // The removals, the epoch and the wraps are one write: a stop between them would leave a member who can read nothing, or someone removed who still can.
  state.pending.push(...removals, makeEpoch(seed, { epoch, seq: seq + removals.length, at }), ...wraps)
  // The members' copies start from a checkpoint under the new key (D27).
  state.rekeyed = epoch
  node.save()
  keys.epochs.set(epoch, epochKey)
  if (!(await writeNodeKeys(node.dir, host.actor, keys))) host.note('keys', 'key-store')
  host.emit({ kind: 'changed' })
  host.pump(node)
  return true
}

/**
 * The content keys this computer is owed and doesn't hold, opened from the wraps the node holds for it: what a stop
 * between a new key's wraps and the key's own write left, and the key of an epoch another of the owner's computers
 * started in place of this one's.
 */
export async function recoverKeys(node: LiveNode): Promise<void> {
  const { keys, host } = node
  let any = false
  for (const control of everyControl(node)) {
    const wrap = wrapOf(control)
    if (wrap === null || keys.epochs.has(wrap.epoch)) continue
    if (wrap.to !== (wrap.kind === 'device' ? host.actor.device : host.actor.person)) continue
    const check = controlOf(control, node.room, host.removals())
    const roster = node.roster()
    // A wrap this computer made itself is its own word; another's counts when a member's device signed it.
    const own = node.state.pending.includes(control)
    if (!own && (!check.ok || check.person === null || roster === null || roleOf(roster, check.person) === null)) continue
    const key = await host.actor.openWrap(control as KeyWrap)
    if (key === null) continue
    keys.epochs.set(wrap.epoch, key)
    any = true
  }
  if (any && !(await writeNodeKeys(node.dir, host.actor, keys))) host.note('keys', 'key-store')
}

/**
 * An epoch document of this computer's that the relay refused: another of the owner's computers started that epoch
 * first. What this one made for it goes, its key and its wraps, and the key the other made is opened from the log.
 */
export async function epochRefused(node: LiveNode, epoch: number): Promise<void> {
  const { state, keys } = node
  state.pending = state.pending.filter((control) => wrapOf(control)?.epoch !== epoch)
  keys.epochs.get(epoch)?.fill(0)
  keys.epochs.delete(epoch)
  if (state.rekeyed === epoch) delete state.rekeyed
  await recoverKeys(node)
}

/**
 * Whether the key of the epoch the room is in was given to who may no longer read: sealed for a link that doesn't
 * open the live node now, or wrapped for someone who came by a link and whose place ended with an audience, which no
 * removal says. What this computer said and still has to send counts, so an epoch it started is not started twice.
 */
function givenToAnother(node: LiveNode): boolean {
  const said = node.said()
  if (said?.audience === undefined || said.audience.last_link === 0) return false
  const controls = everyControl(node)
  const open = said.audience.audience === 'link-edit' ? said.audience.link?.public : undefined
  const members = new Set(said.members.map(({ person }) => person))
  const joined = new Set(controls.flatMap((control) => ('join' in control ? [control.join.person] : [])))
  return controls.some((control) => {
    if ('purpose' in control && control.purpose === 'link-answer')
      return control.opens === 'live' && control.epoch === said.epoch && control.link.public !== open
    const wrap = wrapOf(control)
    return wrap?.kind === 'person' && wrap.epoch === said.epoch && joined.has(wrap.to) && !members.has(wrap.to)
  })
}

/**
 * Whether the room's log ends someone's membership with no epoch after it: someone left, or a removal landed after
 * the epoch that was meant to follow it. A document sent twice counts where it first stands, and one about someone
 * the owner let back in counts for nothing, so a relay that repeats an old removal starts no epoch. Who is a member
 * is the roster's word, by the numbers. Whether a key came after someone went is read from the order the relay
 * stored the documents in: a leave has no number of its own, and an epoch another of the owner's computers numbered
 * higher may have been signed before it heard of the removal.
 */
function rekeyOwed(node: LiveNode): boolean {
  if (givenToAnother(node)) return true
  const roster = node.roster()
  if (roster === null || roster.members.length < 2) return false
  const members = new Set(roster.members.map(({ person }) => person))
  const seen = new Set<string>()
  let owed = false
  for (const control of everyControl(node)) {
    if (seen.has(control.sig)) continue
    seen.add(control.sig)
    if (epochOf(control) !== null) owed = false
    const person = endedBy(control)
    if (person !== null && !members.has(person) && controlOf(control, node.room, node.host.removals()).ok) owed = true
  }
  return owed
}

/** Starts a new epoch where the log owes one, on a computer that holds the node's key and has read the log to its end. */
export async function rekeyIfOwed(node: LiveNode): Promise<void> {
  // A node that mends has yet to put back what ends this question: it is asked again once it has (`mend.ts`).
  if (node.keys.node === null || !node.caughtUp || node.state.mending !== undefined || !rekeyOwed(node)) return
  await removeMembers(node, [])
}
