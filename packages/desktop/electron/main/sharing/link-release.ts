// The release a shared node's link for viewing opens (docs/plans/network-2-links.md, 2b, A release for the link). One
// of the owner's computers makes it from the blocks a public release would hold, seals it under a key of its own and
// sends it to the owner's instance, and only then says its answer in the room's log. So an answer in the log is one
// whose bytes the instance has been given, and a stop in between is made good by the next look, on either computer: it
// finds the answer at the instance and says it in the log.
//
//   the instance holds an answer that holds over the log's    it is said in the log
//   the link views since before, by a reset or said again     the release it had, sealed again under a new key
//   the instance still opens the node by an older audience    it is closed there first
//   no release, or one the instance lacks                     a new one
//
// The release carried over a reset goes to the instance in the write that ends the old link, so no moment passes in
// which a stop would lose it. What changed in the node since then stays unreleased.

import { answerFits, canonicalJson, linkKeysOf, linkSecretOf, packLinkRelease, sealForLink, sealLinkRelease, unsealLinkRelease } from '@aleph/identity'
import type { LinkAnswer, PublishFailure } from '@aleph/shared'
import { eachInUnits } from '../published/units.js'
import { answerThere, isRelease, keepThere, releaseThere, type LinkDeps } from './link-instance.js'
import {
  answerIn,
  answerWaits,
  lastReleaseIn,
  linked,
  passedBy,
  sayAnswer,
  signAnswer,
  staysInView,
  type Comparing,
  type Linked,
  type Step,
} from './link-log.js'
import { carryReleased, digestsOf, madeRelease, releasing } from './link-behind.js'
import { say } from './owner-word.js'
import type { LiveNode } from './node.js'

/** A release ready to seal: compressed, with its number. */
interface Packed {
  packed: Uint8Array
  number: number
  /** What it holds: each block by its digest, or the sealed release it is carried over from. */
  holds: ReadonlyMap<string, string> | string
}

/** The reasons a node gives no release that a later try would meet again. */
const NO_RELEASE: ReadonlySet<PublishFailure> = new Set(['not-publishable'])

/** The key that seals a release's key for the node's link number `number`. */
const releaseKeyOf = (node: LiveNode, seed: Uint8Array, number: number): Uint8Array => linkKeysOf(linkSecretOf(seed, number), node.room).release

/** A new release of the node as it stands, `away` where it can't be read now, or null where it can't be released. */
async function newRelease(node: LiveNode, deps: LinkDeps, number: number): Promise<Packed | 'away' | null> {
  releasing(node, deps)
  const read = (await deps.publicNodes?.release(node.id)) ?? { ok: false as const, reason: 'off' as const }
  if (!read.ok) {
    node.host.note('link', read.reason)
    return NO_RELEASE.has(read.reason) ? null : 'away'
  }
  const texts: string[] = []
  await eachInUnits(read.value, (block) => texts.push(canonicalJson(block)))
  const [first] = read.value
  if (first === undefined) return null
  return { packed: await packLinkRelease({ number, released_at: first.published_at }, texts), number, holds: await digestsOf(read.value) }
}

/** The release `there` opens, as the instance serves it, to be sealed again. Null where it can't be read. */
async function lastRelease(node: LiveNode, deps: LinkDeps, there: LinkAnswer): Promise<Packed | 'away' | null> {
  if (!isRelease(there) || node.keys.node === null) return null
  const sealed = await releaseThere(node, deps)
  if (sealed === null || sealed === 'away') return sealed
  const packed = unsealLinkRelease(there, sealed, releaseKeyOf(node, node.keys.node, there.link.number))
  return typeof packed === 'string' ? null : { packed, number: there.release, holds: there.digest }
}

/** A look at a link that views: the audience and the answer the log held as it began, and the answer at the instance. */
interface Look {
  roster: Linked
  held: LinkAnswer | null
  there: LinkAnswer | null
}

/**
 * Seals `release`, sends it with its answer, and says the answer in the log once the instance holds both. Nothing is
 * signed when the log heard another answer since the look began: the owner's other computer made the release meanwhile.
 */
async function offer(node: LiveNode, deps: LinkDeps, { roster, held }: Look, of: Comparing, release: Packed): Promise<Step> {
  const sealed = sealLinkRelease(release.packed)
  const answer = await node.run<LinkAnswer | 'heard' | null>(() => {
    const [now, seed] = [linked(node), node.keys.node]
    const link = now?.audience.link
    if (now?.audience.digest !== roster.audience.digest || link === undefined || seed === null || answerWaits(node)) return Promise.resolve(null)
    if (answerIn(node, now)?.sig !== held?.sig) return Promise.resolve('heard')
    const box = sealForLink(releaseKeyOf(node, seed, link.number), sealed.key)
    return Promise.resolve(signAnswer(node, now, { opens: 'release', link, release: release.number, digest: sealed.digest, box }, of.over))
  })
  sealed.key.fill(0)
  if (answer === null) return 'waiting'
  if (answer === 'heard') return 'changed'
  const kept = await keepThere(node, deps, answer, sealed)
  if (kept.is === 'past') return passedBy(node, of, answer, kept.at)
  if (kept.is === 'away') return 'away'
  if (kept.is !== 'held') {
    of.refused = roster.audience.digest
    of.why = kept.is === 'refused' ? kept.why : 'refused'
    of.wanted = false
    return 'settled'
  }
  of.why = null
  of.wanted = false
  if (typeof release.holds === 'string') carryReleased(node, release.holds, sealed.digest)
  else madeRelease(node, sealed.digest, release.holds)
  return hear(node, roster, of, answer)
}

/** Says in the log an answer the instance holds, unless the audience changed meanwhile. */
async function hear(node: LiveNode, roster: Linked, of: Comparing, answer: LinkAnswer): Promise<Step> {
  await node.enqueue(() => {
    if (linked(node)?.audience.digest !== roster.audience.digest) return
    of.settled = answer.sig
    say(node, answer)
  })
  return 'waiting'
}

/** Ends what the instance opens by an older audience, before a new release is made, which can take a while. */
async function close(node: LiveNode, deps: LinkDeps, roster: Linked, of: Comparing, held: LinkAnswer | null): Promise<Step> {
  const say = (): LinkAnswer | null =>
    linked(node)?.audience.digest === roster.audience.digest ? sayAnswer(node, roster, { opens: 'nothing' }, of.over) : null
  const answer = held ?? (await node.run(() => Promise.resolve(say())))
  if (answer === null) return 'waiting'
  const kept = await keepThere(node, deps, answer)
  if (kept.is === 'past') return passedBy(node, of, answer, kept.at)
  if (kept.is === 'away') return 'away'
  return kept.is === 'held' ? 'changed' : 'settled'
}

/** The release the log's answer opens, at the instance: where that came to, or null where the instance needs another. */
async function keepHeld(node: LiveNode, deps: LinkDeps, of: Comparing, held: LinkAnswer): Promise<Step | null> {
  if (held.sig === of.settled) return 'settled'
  const kept = await keepThere(node, deps, held)
  if (kept.is === 'lacks') return null
  if (kept.is === 'away') return 'away'
  if (kept.is === 'past') {
    const step = await passedBy(node, of, held, kept.at)
    return step === 'changed' ? null : step
  }
  of.settled = held.sig
  of.why = null
  return 'settled'
}

/** Seals and sends the release the link opens next: the one it had where it views since before, and a new one otherwise. */
async function release(node: LiveNode, deps: LinkDeps, look: Look, of: Comparing): Promise<Step> {
  const { roster, held, there } = look
  const older = there !== null && !answerFits(there, roster)
  const last = older && !of.wanted && staysInView(node, roster) ? await lastRelease(node, deps, there) : null
  if (last === null && older && !isRelease(held)) return close(node, deps, roster, of, held)
  const next = last ?? (await newRelease(node, deps, Math.max(lastReleaseIn(node), isRelease(there) ? there.release : 0) + 1))
  if (next === 'away') return 'away'
  if (next !== null) return offer(node, deps, look, of, next)
  of.refused = roster.audience.digest
  of.why = 'refused'
  of.wanted = false
  return 'settled'
}

/** One look at a link that views: the release it opens, in the log and at the instance, with the first thing missing added. */
export async function viewStep(node: LiveNode, deps: LinkDeps, roster: Linked, of: Comparing): Promise<Step> {
  if (of.refused === roster.audience.digest && !of.wanted) return 'settled'
  const held = answerIn(node, roster)
  const kept = isRelease(held) && !of.wanted ? await keepHeld(node, deps, of, held) : null
  if (kept !== null) return kept
  const there = await answerThere(node, deps)
  if (there === 'away') return 'away'
  const heard = isRelease(there) && !of.wanted && there.sig !== held?.sig && answerIn(node, roster, there) === there
  return heard ? hear(node, roster, of, there) : release(node, deps, { roster, held, there }, of)
}
