// What a shared node's private link opens, kept in step by the owner's computers (docs/plans/network-2-links.md, 2b,
// The link's keys and documents). The owner says who can open the node in the room's log, and the link's answer
// carries the key that opens it, sealed for the link. The answer is in the log and at the owner's instance, which
// serves it while every computer of theirs is off.
//
// Nothing here is a list of things to do that a stop could break. A computer of the owner's that holds the node's key
// compares the log, its own keys and the instance each time it has read the log to its end and after each document of
// its own the relay took, and adds the one thing that is missing. The next comparison finds what is missing then. So
// a start on either of the owner's computers finishes what a stop left, and two that act at once end the same way:
//
//   the instance's answer is for another audience    it is sent the one that holds, or one that opens nothing
//   a key was given to who may no longer read        a new epoch (`removal.ts`, `rekeyOwed`)
//   the link edits, and no answer holds its key      a new answer, for an epoch the relay has acknowledged
//   the instance's answer isn't the one that holds   it is sent
//
// A link that views opens a release, which `link-release.ts` makes and keeps in step.

import { linkKeysOf, linkSecretOf, openLinkBox, sealForLink, type LinkOpensInput } from '@aleph/identity'
import type { LinkAnswer, LinkWait } from '@aleph/shared'
import { keepThere, opensByAnother, type LinkDeps } from './link-instance.js'
import { answerIn, answerWaits, linked, passedBy, sayAnswer, type Comparing, type Linked, type Step } from './link-log.js'
import { followBehind } from './link-behind.js'
import { viewStep } from './link-release.js'
import type { LiveNode } from './node.js'

/** How long after an instance couldn't be reached a node asks it again. */
const AGAIN_MS = 60_000
/** The most steps one comparison takes, so that an instance that never agrees is asked again later and not at once. */
const MOST_STEPS = 6

const comparing = new WeakMap<LiveNode, Comparing>()

/** Whether `answer` opens the live node under the content key this computer holds for the room's epoch. */
function opensNow(node: LiveNode, answer: LinkAnswer | null, key: Uint8Array): boolean {
  if (answer?.opens !== 'live' || node.keys.node === null) return false
  const keys = linkKeysOf(linkSecretOf(node.keys.node, answer.link.number), node.room)
  return Buffer.from(openLinkBox(keys.live, answer.box) ?? []).equals(Buffer.from(key))
}

/** What the link opens now, sealed for it: the live node for a link that edits, with the key of the room's epoch, and nothing otherwise. Null where that key isn't here. */
function opensOf(node: LiveNode, roster: Linked): LinkOpensInput | null {
  const { link, audience } = roster.audience
  if (audience !== 'link-edit' || link === undefined) return { opens: 'nothing' }
  const key = node.keys.epochs.get(roster.epoch)
  if (key === undefined || node.keys.node === null) return null
  const { live } = linkKeysOf(linkSecretOf(node.keys.node, link.number), node.room)
  return { opens: 'live', link, relay: node.state.relay, epoch: roster.epoch, box: sealForLink(live, key) }
}

/**
 * What the log lacks of the link's answer, said there once the relay holds the key it carries. True when something
 * was, or when what this computer said before still waits: it compares again once the relay took that.
 */
function sayMissing(node: LiveNode, roster: Linked): boolean {
  if (node.state.pending.length > 0) return true
  const held = answerIn(node, roster)
  const opens = opensOf(node, roster)
  if (opens === null || (opens.opens === 'nothing' && held !== null)) return false
  const key = node.keys.epochs.get(roster.epoch)
  if (opens.opens === 'live' && key !== undefined && opensNow(node, held, key)) return false
  sayAnswer(node, roster, opens)
  return true
}

/** Sends the instance `answer`, whose audience the log holds, and answers what came of it. */
async function keep(node: LiveNode, deps: LinkDeps, of: Comparing, answer: LinkAnswer): Promise<Step> {
  const kept = await keepThere(node, deps, answer)
  if (kept.is === 'away') return 'away'
  if (kept.is !== 'past') {
    of.why = kept.is === 'refused' ? kept.why : null
    return 'settled'
  }
  const step = await passedBy(node, of, answer, kept.at)
  // The same audience, by a higher number: the log lost an answer, or has yet to send one of another computer's.
  if (step === 'changed')
    await node.enqueue(() => {
      const roster = linked(node)
      if (roster?.audience.digest !== answer.audience) return
      const [held, opens] = [answerIn(node, roster), opensOf(node, roster)]
      if (opens !== null && (held === null || held.sig === answer.sig)) sayAnswer(node, roster, opens, of.over)
    })
  return step
}

/**
 * The first answer under an audience that has none. A link that closed, or was reset, stops opening the node at the
 * instance before the room is given a new key: the answer that opens nothing goes there as soon as it is signed,
 * since the relay holds its audience already.
 */
async function firstAnswer(node: LiveNode, deps: LinkDeps, roster: Linked, of: Comparing): Promise<Step> {
  const closes = roster.audience.audience !== 'link-edit' || (await opensByAnother(node, roster, deps))
  const answer = await node.run(() => {
    const now = linked(node)
    if (now?.audience.digest !== roster.audience.digest || answerIn(node, now) !== null || answerWaits(node)) return Promise.resolve(null)
    if (closes) return Promise.resolve(sayAnswer(node, now, { opens: 'nothing' }))
    sayMissing(node, now)
    return Promise.resolve(null)
  })
  return answer === null ? 'waiting' : keep(node, deps, of, answer)
}

/** One comparison of the log, this computer's keys and the instance, with the first thing it finds missing added. */
async function step(node: LiveNode, deps: LinkDeps, of: Comparing): Promise<Step> {
  const roster = linked(node)
  if (roster === null || answerWaits(node)) return 'waiting'
  if (roster.audience.audience === 'link-view') return viewStep(node, deps, roster, of)
  const held = answerIn(node, roster)
  if (held === null) return firstAnswer(node, deps, roster, of)
  const said = await node.run(() => {
    const now = linked(node)
    return Promise.resolve(now === null || sayMissing(node, now))
  })
  if (said !== false) return 'waiting'
  if (held.sig === of.settled) return 'settled'
  const kept = await keep(node, deps, of, held)
  if (kept === 'settled') of.settled = held.sig
  return kept
}

/** Compares until the instance stands where the log does, or until what was added is on its way. */
async function compare(node: LiveNode, deps: LinkDeps, of: Comparing): Promise<void> {
  for (let steps = 0; steps < MOST_STEPS; steps++) {
    of.again = false
    const now = await step(node, deps, of)
    of.away = now === 'away'
    if (of.away) break
    // `again` is set by a call made while the step ran, which the compiler can't see from here.
    if (now !== 'changed' && !(of as { again: boolean }).again) return
  }
  if (!node.closed) of.cancel = node.host.wait(AGAIN_MS, () => void settleLink(node, deps))
}

function comparingOf(node: LiveNode): Comparing {
  const of = comparing.get(node) ?? { running: false, again: false, settled: null, cancel: null, away: false, wanted: false, refused: null, why: null, over: 0 }
  comparing.set(node, of)
  return of
}

/** Brings what `node`'s link opens in step with the room's log, where this computer may speak for the owner. Each call while one runs has it look once more. */
export async function settleLink(node: LiveNode, deps: LinkDeps): Promise<void> {
  const of = comparingOf(node)
  of.again = true
  if (of.running || linked(node) === null) return
  of.cancel?.()
  of.cancel = null
  of.running = true
  try {
    await compare(node, deps, of)
  } catch (error) {
    // why: the next document or the next line compares them again; the note names the error's kind alone.
    node.host.note('link', error instanceof Error ? error.name : 'failed')
  } finally {
    of.running = false
    // The Share window says what the link waits for.
    if (!node.closed) node.host.emit({ kind: 'changed' })
    followBehind(node, deps)
  }
}

/** The owner releases the node's changes to whoever has the link that views: a new release, under a key of its own, takes the last one's place. */
export function releaseAgain(node: LiveNode, deps: LinkDeps): Promise<void> {
  comparingOf(node).wanted = true
  return settleLink(node, deps)
}

/** Where the release the owner asked for stands: still being made, made or refused (`linkStands` says which), or asked of an instance that is away. */
export function releaseStands(node: LiveNode): 'making' | 'done' | 'away' {
  const of = comparing.get(node)
  if (of?.wanted !== true) return of?.running === true ? 'making' : 'done'
  return of.away && !of.running ? 'away' : 'making'
}

/** The owner is told that their release didn't go out, so no later look makes it unasked. */
export function forgetRelease(node: LiveNode): void {
  const of = comparing.get(node)
  if (of !== undefined) of.wanted = false
}

/** The line came up: what the instance was found to hold is asked again, since it may have been put back to an older copy. */
export function forgetLink(node: LiveNode): void {
  const of = comparing.get(node)
  if (of === undefined) return
  of.settled = null
  of.refused = null
}

/**
 * What keeps the node's link from standing as the owner last said: the relay, which has yet to take their word, or the
 * instance, which has yet to open or close the link, holds no release because it is too long, or refused. Null where
 * both stand, and for a node whose link was never opened.
 */
export function linkStands(node: LiveNode): LinkWait | null {
  const said = node.said()
  if ((said?.audience?.last_link ?? 0) === 0) return null
  const roster = linked(node)
  if (roster === null || answerWaits(node)) return 'relay'
  const of = comparing.get(node)
  if (of?.running !== false) return 'instance'
  const refused = of.refused === roster.audience.digest
  const held = answerIn(node, roster)
  if (!refused && held?.sig !== of.settled) return 'instance'
  return of.why
}
