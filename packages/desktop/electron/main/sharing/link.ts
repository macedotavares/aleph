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
// A link that views opens a release, which is made where releases are. Until one is, its answer opens nothing.

import { answerFits, linkAnswerOf, linkKeysOf, linkSecretOf, makeLinkAnswer, openLinkBox, sealForLink, type LinkOpensInput } from '@aleph/identity'
import type { LinkAnswer, LinkStanding, Roster, RoomControl, RoomOpen } from '@aleph/shared'
import { clientFor } from '../published/client.js'
import { sayAgain } from './audience.js'
import { say, signedNext } from './network.js'
import type { LiveNode } from './node.js'

/** The owner's instance: its domain, whether the person holds a handle there, and how it is asked. */
export interface LinkInstance {
  home: () => string
  held: () => boolean
  fetch: typeof fetch
}

/** How long after an instance couldn't be reached a node asks it again. */
const AGAIN_MS = 60_000
/** The instance's refusals that another try may not meet. */
const TRY_AGAIN = new Set(['unreachable', 'bad-answer', 'internal', 'unavailable', 'ahead-of-clock'])
/** The most steps one comparison takes, so that an instance that never agrees is asked again later and not at once. */
const MOST_STEPS = 6

interface Comparing {
  running: boolean
  again: boolean
  /** The signature of the answer the instance was last found to stand at, on the line that stands. */
  settled: string | null
  cancel: (() => void) | null
}
const comparing = new WeakMap<LiveNode, Comparing>()

const isOpen = (control: RoomControl): control is RoomOpen => 'purpose' in control && control.purpose === 'room-open'
const isAudience = (control: RoomControl): boolean => 'purpose' in control && control.purpose === 'node-audience'
const isAnswer = (control: RoomControl): control is LinkAnswer => 'purpose' in control && control.purpose === 'link-answer'

/** A roster whose room was ever said to open by a link. */
type Linked = Roster & { audience: NonNullable<Roster['audience']> }

/** The room's roster, where a link of the node's was ever said and this computer may speak for the owner now: null otherwise. */
function linked(node: LiveNode): Linked | null {
  const { keys, state } = node
  if (node.closed || keys.node === null || !node.caughtUp || state.stage !== 'open' || state.mending !== undefined) return null
  const roster = node.roster()
  return roster?.audience === undefined || roster.audience.last_link === 0 || state.pending.some(isAudience) ? null : { ...roster, audience: roster.audience }
}

/** The answer that holds in the room's log. */
const answerIn = (node: LiveNode, roster: Roster): LinkAnswer | null =>
  linkAnswerOf(
    roster,
    node.log.map(({ control }) => control),
  )

/** Whether `answer` opens the live node under the content key this computer holds for the room's epoch. */
function opensNow(node: LiveNode, answer: LinkAnswer | null, key: Uint8Array): boolean {
  if (answer?.opens !== 'live' || node.keys.node === null) return false
  const keys = linkKeysOf(linkSecretOf(node.keys.node, answer.link.number), node.room)
  return Buffer.from(openLinkBox(keys.live, answer.box) ?? []).equals(Buffer.from(key))
}

/** Signs what the link opens under the audience that holds, above every number this computer knows and `over`, and queues it. */
function sayAnswer(node: LiveNode, { audience }: Linked, opens: LinkOpensInput, over = 0): LinkAnswer | null {
  if (node.keys.node === null) return null
  const { seq, at } = signedNext(node)
  const answer = makeLinkAnswer(node.keys.node, { to: audience, opens, seq: Math.max(seq, over + 1), at })
  say(node, answer)
  return answer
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

/** The instance stands past the answer it was sent: what is said again so that the owner's word takes its place there. */
function sayOver(node: LiveNode, sent: LinkAnswer, at: LinkStanding): void {
  const roster = linked(node)
  if (roster?.audience.digest !== sent.audience) return
  const held = answerIn(node, roster)
  if (held !== null && held.sig !== sent.sig) return
  // The same audience, by a higher number: the log lost an answer, or has yet to send one of another computer's.
  if (at.turn === sent.turn && at.audience === sent.audience) {
    const opens = opensOf(node, roster)
    if (opens !== null) sayAnswer(node, roster, opens, at.seq)
  } else sayAgain(node, at.turn)
}

/** What a step found: the instance stands where the log does, another look is due at once, one is due once the relay or the person did their part, or the instance is away. */
type Step = 'settled' | 'changed' | 'waiting' | 'away'

/** Sends the instance `answer`, whose audience the log holds, and answers what came of it. */
async function keepThere(node: LiveNode, instance: LinkInstance, answer: LinkAnswer): Promise<Step> {
  const open = node.log.map(({ control }) => control).find(isOpen)
  if (open === undefined || !instance.held()) return 'waiting'
  const domain = instance.home()
  const body = await node.host.actor.keepLink({ domain, open, answer })
  const said = await clientFor(domain, instance.fetch).keepLink({ params: { person: body.keep.person, node: body.keep.node }, body })
  if (said.ok) return 'settled'
  if (TRY_AGAIN.has(said.code)) return 'away'
  const at = said.error?.link
  if (said.code !== 'stale' || at === undefined) {
    // A refusal that asking again won't change: it is asked once on each line.
    node.host.note('link', said.code)
    return 'settled'
  }
  await node.enqueue(() => {
    sayOver(node, answer, at)
  })
  return 'changed'
}

/** Whether the instance opens the node by an answer of its room for another audience than the one that holds. */
async function opensByAnother(node: LiveNode, roster: Roster, instance: LinkInstance): Promise<boolean> {
  if (!instance.held()) return false
  const client = clientFor(instance.home(), instance.fetch)
  const found = await client.readLink({ params: { person: node.host.actor.person, node: node.id } })
  return found.ok && found.value.answer.issuer === node.room && !answerFits(found.value.answer, roster)
}

/**
 * The first answer under an audience that has none. A link that closed, or was reset, stops opening the node at the
 * instance before the room is given a new key: the answer that opens nothing goes there as soon as it is signed,
 * since the relay holds its audience already.
 */
async function firstAnswer(node: LiveNode, instance: LinkInstance, roster: Linked): Promise<Step> {
  const closes = roster.audience.audience !== 'link-edit' || (await opensByAnother(node, roster, instance))
  const answer = await node.run(() => {
    const now = linked(node)
    if (now?.audience.digest !== roster.audience.digest || answerIn(node, now) !== null || node.state.pending.some(isAnswer)) return Promise.resolve(null)
    if (closes) return Promise.resolve(sayAnswer(node, now, { opens: 'nothing' }))
    sayMissing(node, now)
    return Promise.resolve(null)
  })
  return answer === null ? 'waiting' : keepThere(node, instance, answer)
}

/** One comparison of the log, this computer's keys and the instance, with the first thing it finds missing added. */
async function step(node: LiveNode, instance: LinkInstance, of: Comparing): Promise<Step> {
  const roster = linked(node)
  if (roster === null || node.state.pending.some(isAnswer)) return 'waiting'
  const held = answerIn(node, roster)
  if (held === null) return firstAnswer(node, instance, roster)
  const said = await node.run(() => {
    const now = linked(node)
    return Promise.resolve(now === null || sayMissing(node, now))
  })
  if (said !== false) return 'waiting'
  if (held.sig === of.settled) return 'settled'
  const kept = await keepThere(node, instance, held)
  if (kept === 'settled') of.settled = held.sig
  return kept
}

/** Compares until the instance stands where the log does, or until what was added is on its way. */
async function compare(node: LiveNode, instance: LinkInstance, of: Comparing): Promise<void> {
  for (let steps = 0; steps < MOST_STEPS; steps++) {
    of.again = false
    const now = await step(node, instance, of)
    if (now === 'away') break
    // `again` is set by a call made while the step ran, which the compiler can't see from here.
    if (now !== 'changed' && !(of as { again: boolean }).again) return
  }
  if (!node.closed) of.cancel = node.host.wait(AGAIN_MS, () => void settleLink(node, instance))
}

/** Brings what `node`'s link opens in step with the room's log, where this computer may speak for the owner. Each call while one runs has it look once more. */
export async function settleLink(node: LiveNode, instance: LinkInstance): Promise<void> {
  const of = comparing.get(node) ?? { running: false, again: false, settled: null, cancel: null }
  comparing.set(node, of)
  of.again = true
  if (of.running || linked(node) === null) return
  of.cancel?.()
  of.cancel = null
  of.running = true
  try {
    await compare(node, instance, of)
  } catch (error) {
    // why: the next document or the next line compares them again; the note names the error's kind alone.
    node.host.note('link', error instanceof Error ? error.name : 'failed')
  } finally {
    of.running = false
  }
}

/** The line came up: what the instance was found to hold is asked again, since it may have been put back to an older copy. */
export function forgetLink(node: LiveNode): void {
  const of = comparing.get(node)
  if (of !== undefined) of.settled = null
}
