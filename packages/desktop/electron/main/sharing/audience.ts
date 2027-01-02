// The owner's word on who can open a shared node beside its people (docs/plans/network.md, rule 4): everyone in a
// node everyone can view sees that they can, from the room's log, without asking the instance.
//
// The node's key signs it (`makeNodeAudience`), so only a computer of the owner's that holds the key says it, and a
// member's Aleph takes nobody else's word. What is said follows what the instance holds: once its page is public, and
// again once it is taken down. What is owed is compared each time the publishing view changes and each time this
// computer reads the room's log to its end, so a stop between the two calls is made good at the next start.
//
// Two of the owner's computers each keep their own notes of what the instance holds, and one may not have heard yet of
// what the other did. So a difference is never said from the notes: the instance's list is read again first, and
// nothing is said while it can't be read.

import { makeNodeAudience, nextTurn, type AudienceInput } from '@aleph/identity'
import type { NodeAudienceDoc, PublicKeyHex, PublishedBlock, PublishingResult, Roster } from '@aleph/shared'
import { say, signedNext } from './owner-word.js'
import type { LiveNode } from './node.js'

/** What the publishing service knows of this person's public nodes (`../published/service.ts`). */
export interface PublicNodes {
  /** The instance `node` is public on by this computer's notes, null for none, undefined with no notes to read. */
  on: (node: string) => string | null | undefined
  /** The same, once the instances this person uses were read again. `said` is the one the log names. Undefined where one can't be read, or `said` is none this computer knows. */
  read: (node: string, said: string | null) => Promise<string | null | undefined>
  /** The blocks a release of `node` made now holds, the node's first: what its link for viewing opens (`link-release.ts`). */
  release: (node: string) => Promise<PublishingResult<PublishedBlock[]>>
}

/** How long after an instance couldn't be read a node asks again. */
const AGAIN_MS = 60_000

/** Each node whose audience is being read, and when one whose instance was away may be read again. */
const reading = new WeakSet<LiveNode>()
const notBefore = new WeakMap<LiveNode, number>()

/** What the owner said last, the statements that wait for the relay included. */
function saidOf(node: LiveNode): string | null {
  return node.said()?.everyone?.domain ?? null
}

/** What an audience carries beside whom it lets in: its place after the one that holds, and everyone who came by a link, whom it keeps. */
const following = (roster: Roster | null) => ({
  ...nextTurn(roster),
  keeps: (roster?.members ?? []).filter((member) => member.by_link === true).map(({ person }) => person),
})

/**
 * Queues who can open `node` beside its people, in the next turn or above `over`, with everyone who came by a link
 * kept. How many joins this computer had heard goes with it, so that nobody who joined since is dropped unseen.
 */
function sayAudience(node: LiveNode, seed: Uint8Array, opens: AudienceInput, over = 0): void {
  const next = following(node.said())
  sayOpens(node, seed, opens, { ...next, turn: Math.max(next.turn, over + 1) })
}

/** The same with its place among the audiences and the people it keeps given: what the owner chose in the Share window (`link-open.ts`). */
export function sayOpens(node: LiveNode, seed: Uint8Array, opens: AudienceInput, next: { turn: number; after: number; keeps: PublicKeyHex[] }): void {
  const doc = makeNodeAudience(seed, { opens, ...next, ...signedNext(node) })
  node.state.joins_heard = { ...node.state.joins_heard, [doc.sig]: joinsHeard(node) }
  say(node, doc)
}

/** How many joins by a link the log heard here holds. */
const joinsHeard = (node: LiveNode): number => node.log.filter(({ control }) => 'join' in control).length

/** What the audience that holds says, as it is said again. */
function opensOf(roster: Roster | null): AudienceInput | null {
  const { audience, everyone } = roster ?? {}
  if (audience === undefined) return null
  if (audience.audience === 'everyone') return everyone === undefined ? null : { audience: 'everyone', domain: everyone.domain }
  if (audience.audience === 'people') return { audience: 'people' }
  return audience.link === undefined ? null : { audience: audience.audience, link: audience.link }
}

/** Says the audience that holds once more above the turn `over`, which the instance holds while the log lost it. */
export function sayAgain(node: LiveNode, over: number): void {
  const opens = opensOf(node.roster())
  if (node.keys.node !== null && opens !== null) sayAudience(node, node.keys.node, opens, over)
}

/**
 * The relay refused the audience `doc` of this computer's because someone joined by the link since it was signed: it
 * is signed again with them among those it keeps, and with no count, so that nobody holds it up by joining over and over.
 */
export function keepJoined(node: LiveNode, doc: NodeAudienceDoc, heard: number): void {
  const roster = node.roster()
  if (node.keys.node === null || roster?.audience?.turn !== doc.after) return
  const since = node.log
    .flatMap(({ control }) => ('join' in control ? [control.join.person] : []))
    .slice(heard)
    .filter((person) => roster.members.some((member) => member.person === person && member.by_link === true))
  const { turn, after, audience, link, domain } = doc
  const opens =
    audience === 'everyone'
      ? { audience, domain: domain ?? '' }
      : audience === 'people' || link === undefined
        ? { audience: 'people' as const }
        : { audience, link }
  say(node, makeNodeAudience(node.keys.node, { opens, turn, after, keeps: [...doc.keeps, ...since], ...signedNext(node) }))
}

/** Whether this computer may speak for the owner now: it holds the node's key, and has read the log to its end. */
const speaks = (node: LiveNode): boolean => !node.closed && node.keys.node !== null && node.caughtUp && node.state.stage === 'open'

/** Says who can open `node` beside its people, where the log says otherwise. Asks an instance only then, so nothing waits for it. */
export async function settleAudience(node: LiveNode, nodes: PublicNodes | undefined): Promise<void> {
  if (nodes === undefined || !speaks(node) || reading.has(node)) return
  const noted = nodes.on(node.id)
  if (noted === undefined || noted === saidOf(node) || node.host.clock() < (notBefore.get(node) ?? 0)) return
  reading.add(node)
  try {
    const now = await nodes.read(node.id, saidOf(node))
    if (now === undefined) {
      notBefore.set(node, node.host.clock() + AGAIN_MS)
      return
    }
    await node.enqueue(() => {
      const seed = node.keys.node
      if (!speaks(node) || seed === null || now === saidOf(node)) return
      const opens: AudienceInput = now === null ? { audience: 'people' } : { audience: 'everyone', domain: now }
      sayAudience(node, seed, opens)
    })
  } catch (error) {
    // why: the next change or the next line compares them again; the note names the error's kind alone.
    node.host.note('audience', error instanceof Error ? error.name : 'failed')
  } finally {
    reading.delete(node)
  }
}
