// The owner's choice of who can open a shared node by its link (docs/plans/network-2-links.md, 2b, What step 5 does):
// it is said in the room's log as the node's audience, and `link.ts` brings the relay and the owner's instance in step
// with it. A reset is the same choice said under the next link's number, which ends the link before it.
//
// Opening needs both servers to answer first, since an opening nobody can use yet would read as done. Closing never
// waits: it is signed at once, and goes to whichever server is away as soon as it answers.

import { linkPartOf, makeLinkAnswer, makeNodeAudience, nodeLinkOf, nextTurn, rosterOf, type AudienceInput } from '@aleph/identity'
import {
  addressOf,
  type LinkKeep,
  type LinkSetting,
  type LinkWait,
  type NetworkAnswer,
  type NetworkFailure,
  type NodeMember,
  type PublicKeyHex,
  type RoomControl,
  type RoomOpen,
  type Roster,
  type SharedNodeDetails,
} from '@aleph/shared'
import { sayOpens } from './audience.js'
import type { LinkDeps } from './link-instance.js'
import { behindOf } from './link-behind.js'
import { forgetRelease, linkStands, releaseAgain, releaseStands, settleLink } from './link.js'
import type { LiveNode } from './node.js'

/** How long a choice waits for both servers before the window is told what it still waits for. */
const SETTLE_MS = 15_000
/** How long an opening waits for the room's log. */
const LOG_MS = 5_000
const LOOK_MS = 50
/** How long a release may take to be read, sealed and sent: a long one on a slow line takes a minute or two. */
const RELEASE_MS = 180_000

/** What the owner chose: who the link lets in, who stays of those who came by it, and whether it is a new link. */
export interface LinkChoice {
  to: LinkSetting
  keep: readonly PublicKeyHex[]
  reset: boolean
}

const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason })

/** The number of the node's link: the highest the log names, and 1 for a node whose link was never opened. */
const linkNumber = (roster: Roster | null): number => Math.max(1, roster?.audience?.last_link ?? 0)

/** Who the log, with what waits to be sent, lets in by the link now. */
function settingOf(node: LiveNode): LinkSetting {
  const audience = node.said()?.audience?.audience
  return audience === 'link-view' || audience === 'link-edit' ? audience : 'people'
}

/** Says `choice` in the node's log. False where it is what the log says already. */
function choose(node: LiveNode, { to, keep, reset }: LinkChoice): boolean {
  const [seed, roster] = [node.keys.node, node.said()]
  if (seed === null) return false
  const number = linkNumber(roster) + (reset ? 1 : 0)
  const came = (roster?.members ?? []).filter((member) => member.by_link === true).map(({ person }) => person)
  const keeps = came.filter((person) => keep.includes(person))
  if (!reset && to === settingOf(node) && keeps.length === came.length) return false
  const opens: AudienceInput = to === 'people' ? { audience: to } : { audience: to, link: nodeLinkOf(seed, number) }
  sayOpens(node, seed, opens, { ...nextTurn(roster), keeps })
  return true
}

/** Says that the node has a new link, which keeps everyone who came by the one before but `without`. What it lets people do stays. */
export const resetLink = (node: LiveNode, without: PublicKeyHex): Promise<boolean | null> =>
  node.run(() => {
    const keep = (node.said()?.members ?? []).map(({ person }) => person).filter((person) => person !== without)
    return Promise.resolve(choose(node, { to: settingOf(node), keep, reset: true }))
  })

/** Resolves once `done` holds, the node stops or the time is over; answers whether it held. */
async function within(node: LiveNode, ms: number, done: () => boolean): Promise<boolean> {
  const until = performance.now() + ms
  while (!done()) {
    if (performance.now() >= until || node.closed) return false
    await new Promise<void>((resolve) => {
      node.host.wait(LOOK_MS, resolve)
    })
  }
  return true
}

/** Resolves once both servers stand where the log does, once they can't without the person, or after `SETTLE_MS`. */
export async function linkSettled(node: LiveNode, deps: LinkDeps): Promise<void> {
  void settleLink(node, deps)
  await within(node, SETTLE_MS, () => linkStands(node) !== 'relay' && linkStands(node) !== 'instance')
}

/**
 * Opens, closes or resets the node's link. Answers once both servers have it, or once the wait for them is over: the
 * node's details say what is still waited for (`linkWaits`).
 */
export async function chooseLink(node: LiveNode, deps: LinkDeps, choice: LinkChoice): Promise<NetworkAnswer> {
  if (node.keys.node === null) return refused('not-owner')
  // A node shared a moment ago has yet to read its room's log.
  if (choice.to !== 'people' && !(await within(node, LOG_MS, () => node.caughtUp && node.state.opened))) return refused('unreachable')
  const said = await node.run(() => Promise.resolve(choose(node, choice)))
  if (said === null) return refused('failed')
  if (said) await linkSettled(node, deps)
  return { ok: true, node: node.id }
}

/**
 * Gives whoever reads by the link the node as it is now. Answers once they have it, or once the instance said it is too
 * long, which `linkWaits` tells. A release that couldn't go out is asked for again by the owner alone.
 */
export async function releaseToLink(node: LiveNode, deps: LinkDeps): Promise<NetworkAnswer> {
  if (node.keys.node === null) return refused('not-owner')
  if (settingOf(node) !== 'link-view') return refused('failed')
  void releaseAgain(node, deps)
  await within(node, RELEASE_MS, () => releaseStands(node) !== 'making')
  if (releaseStands(node) !== 'done') {
    forgetRelease(node)
    return refused('own-instance-away')
  }
  await linkSettled(node, deps)
  return { ok: true, node: node.id }
}

/** The node's link, which opens it for whoever has it. `handle` is the owner's, on the instance that serves the link. */
export function linkOf(node: LiveNode, { handle, domain }: { handle: string; domain: string }): string | null {
  return node.keys.node === null ? null : `${addressOf(domain, handle, node.id)}#${linkPartOf(node.keys.node, linkNumber(node.said()))}`
}

/** Everyone who was in the node since its link was made and isn't now. They may have kept the link. */
function leftSince(node: LiveNode): PublicKeyHex[] {
  const roster = node.said()
  const number = roster?.audience?.last_link ?? 0
  if (roster === null || number === 0) return []
  const controls = [...node.log.map(({ control }) => control), ...node.state.pending]
  const of = controls.flatMap((one) => ('purpose' in one && one.purpose === 'node-audience' && one.link?.number === number ? [one] : []))
  const made = { seq: Math.min(...of.map(({ seq }) => seq)), turn: Math.min(...of.map(({ turn }) => turn)) }
  const gone = controls.flatMap((one) => {
    if ('join' in one) return one.join.turn >= made.turn ? [one.join.person] : []
    return 'purpose' in one && one.purpose === 'member-removal' && one.seq > made.seq ? [one.subject] : []
  })
  const here = new Set(roster.members.map(({ person }) => person))
  return [...new Set(gone)].filter((person) => !here.has(person))
}

/** What the windows are told of the node's link: that it opens the node, and on the owner's computers what it waits for and who left since it was made. */
export function shownLink(
  node: LiveNode,
  called: (person: PublicKeyHex) => Omit<NodeMember, 'role'>,
): Pick<SharedNodeDetails, 'link' | 'linkWaits' | 'linkLeft' | 'linkBehind'> {
  const setting = settingOf(node)
  const link = setting === 'people' ? {} : { link: setting }
  if (node.keys.node === null) return link
  const [waits, left]: [LinkWait | null, PublicKeyHex[]] = [linkStands(node), leftSince(node)]
  const behind = behindOf(node)
  return {
    ...link,
    ...(waits === null ? {} : { linkWaits: waits }),
    ...(left.length === 0 ? {} : { linkLeft: left.map(called) }),
    ...(behind === null ? {} : { linkBehind: behind }),
  }
}

/**
 * What a stop of the node's sharing says of its link, numbered from `seq`: that it lets nobody in and keeps nobody who
 * came by it, with the write that closes it at the owner's instance. Without it, someone who has the link and never
 * joined could still open the node. Nothing for a node whose link is closed in both places already.
 */
export async function closing(
  node: LiveNode,
  { people }: LinkDeps,
  { seq, at }: { seq: number; at: number },
): Promise<{ controls: RoomControl[]; link?: LinkKeep }> {
  const [seed, said] = [node.keys.node, node.said()]
  if (seed === null || (said?.audience?.last_link ?? 0) === 0 || (settingOf(node) === 'people' && linkStands(node) === null)) return { controls: [] }
  const ends = makeNodeAudience(seed, { opens: { audience: 'people' }, ...nextTurn(said), keeps: [], seq, at })
  const controls = node.log.map(({ control }) => control)
  const to = rosterOf(node.room, [...controls, ...node.state.pending, ends], { removals: node.host.removals() })?.audience
  const open = controls.find((control): control is RoomOpen => 'purpose' in control && control.purpose === 'room-open')
  if (to === undefined || open === undefined || !people.held()) return { controls: [ends] }
  const answer = makeLinkAnswer(seed, { to, opens: { opens: 'nothing' }, seq: seq + 1, at })
  return { controls: [ends, answer], link: await node.host.actor.keepLink({ domain: people.home(), open, answer }) }
}
