// What the room's log says of a shared node's private link, and what this computer adds to it, for the two that keep
// the link in step: `link.ts`, and `link-release.ts` for a link that views.

import { linkAnswerOf, makeLinkAnswer, type LinkOpensInput } from '@aleph/identity'
import type { LinkAnswer, LinkStanding, LinkWait, NodeAudienceDoc, Roster, RoomControl } from '@aleph/shared'
import { sayAgain } from './audience.js'
import { say, signedNext } from './owner-word.js'
import type { LiveNode } from './node.js'

const isAudience = (control: RoomControl): control is NodeAudienceDoc => 'purpose' in control && control.purpose === 'node-audience'
const isAnswer = (control: RoomControl): control is LinkAnswer => 'purpose' in control && control.purpose === 'link-answer'

/** A roster whose room was ever said to open by a link. */
export type Linked = Roster & { audience: NonNullable<Roster['audience']> }

/** What keeps one node's link in step remembers between two looks. Nothing here outlives the run: a start looks again. */
export interface Comparing {
  running: boolean
  again: boolean
  /** The signature of the answer the instance was last found to stand at, on the line that stands. */
  settled: string | null
  cancel: (() => void) | null
  /** The last look ended at an instance, or a workspace, that can't be reached now. */
  away: boolean
  /** The owner asked for a new release, which the next look makes. */
  wanted: boolean
  /** The audience no release could be made for, which is tried again on the next line: another try now would end the same. */
  refused: string | null
  /** Why the instance holds no release, or refused what it was last sent, under the audience `refused` or `settled` names. */
  why: Extract<LinkWait, 'too-long' | 'refused'> | null
  /** The highest number the instance was found to hold, which a release is numbered above. */
  over: number
}

/** What a step found: the instance stands where the log does, another look is due at once, one is due once the relay or the person did their part, or the instance is away. */
export type Step = 'settled' | 'changed' | 'waiting' | 'away'

const controlsOf = (node: LiveNode): RoomControl[] => node.log.map(({ control }) => control)

/** The room's roster, where a link of the node's was ever said and this computer may speak for the owner now: null otherwise. */
export function linked(node: LiveNode): Linked | null {
  const { keys, state } = node
  if (node.closed || keys.node === null || !node.caughtUp || state.stage !== 'open' || state.mending !== undefined) return null
  const roster = node.roster()
  return roster?.audience === undefined || roster.audience.last_link === 0 || state.pending.some(isAudience) ? null : { ...roster, audience: roster.audience }
}

/** The answer that holds in the room's log, with `heard` beside what it holds. */
export const answerIn = (node: LiveNode, roster: Roster, ...heard: LinkAnswer[]): LinkAnswer | null => linkAnswerOf(roster, [...controlsOf(node), ...heard])

/** Whether an answer of this computer's waits for the relay. */
export const answerWaits = (node: LiveNode): boolean => node.state.pending.some(isAnswer)

/** What the link opens under the audience that holds, signed above every number this computer knows and `over`. Null without the node's key. */
export function signAnswer(node: LiveNode, { audience }: Linked, opens: LinkOpensInput, over = 0): LinkAnswer | null {
  if (node.keys.node === null) return null
  const { seq, at } = signedNext(node)
  return makeLinkAnswer(node.keys.node, { to: audience, opens, seq: Math.max(seq, over + 1), at })
}

/** The same, queued for the log. */
export function sayAnswer(node: LiveNode, roster: Linked, opens: LinkOpensInput, over = 0): LinkAnswer | null {
  const answer = signAnswer(node, roster, opens, over)
  if (answer !== null) say(node, answer)
  return answer
}

/** The highest number a release of the node's has in the log, 0 for none. */
export const lastReleaseIn = (node: LiveNode): number =>
  Math.max(0, ...controlsOf(node).map((control) => (isAnswer(control) && control.opens === 'release' ? control.release : 0)))

/**
 * Whether the audience that holds lets people view by a link, and the one before it did too: a reset, or the owner's
 * word said again. Neither opens the node anew, so the release it had stays the one people read.
 */
export function staysInView(node: LiveNode, { audience }: Linked): boolean {
  if (audience.audience !== 'link-view') return false
  const audiences = controlsOf(node).filter(isAudience)
  const before = audiences.filter(({ turn }) => turn === audience.turn).map(({ after }) => after)
  const earlier = audiences.filter(({ turn }) => before.includes(turn))
  return earlier.length > 0 && earlier.every((one) => one.audience === 'link-view')
}

/**
 * The instance stands past `answer` at `at`. Within the audience it is for, what is signed next is numbered above it.
 * At another audience the log lost the one it took, so the owner's word is said again in a turn above it.
 */
export async function passedBy(node: LiveNode, of: Comparing, answer: LinkAnswer, at: LinkStanding): Promise<Step> {
  if (at.turn === answer.turn && at.audience === answer.audience) {
    of.over = Math.max(of.over, at.seq)
    return 'changed'
  }
  await node.enqueue(() => {
    if (linked(node)?.audience.digest === answer.audience) sayAgain(node, at.turn)
  })
  return 'waiting'
}
