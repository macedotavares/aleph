// The owner's instance, as the computers that keep a node's private link in step ask it (docs/formats/instance-api.md,
// The links): what it holds for the link, and a write of what it should hold.

import { answerFits, type ReleaseAnswer, type SealedLinkRelease } from '@aleph/identity'
import type { LinkAnswer, LinkKeep, LinkStanding, PublicKeyHex, Roster, RoomControl, RoomOpen } from '@aleph/shared'
import { clientFor } from '../published/client.js'
import type { PublicNodes } from './audience.js'
import type { LiveNode } from './node.js'

/** The owner's instance: its domain, whether the person holds a handle there, and how it is asked. */
interface LinkInstance {
  home: () => string
  held: () => boolean
  fetch: typeof fetch
}

/** What keeping a link in step needs beside the node. */
export interface LinkDeps {
  people: LinkInstance
  /** Reads what a release holds; absent in a test that makes none. */
  publicNodes?: Pick<PublicNodes, 'release'>
}

/** The instance's refusals that another try may not meet. */
const TRY_AGAIN = new Set(['unreachable', 'bad-answer', 'internal', 'unavailable', 'ahead-of-clock'])
/** How long a request that carries a release has: 8 MiB at 1 Mbit a second take a little over a minute. */
const RELEASE_MS = 120_000
/** What a write holds beside its sealed bytes, with room to spare: two documents, a signature and its proof. */
const BESIDE_BYTES = 16 * 1024

const isOpen = (control: RoomControl): control is RoomOpen => 'purpose' in control && control.purpose === 'room-open'
const pathOf = (node: LiveNode): { person: PublicKeyHex; node: string } => ({ person: node.host.actor.person, node: node.id })
const askedFor = ({ people }: LinkDeps, timeoutMs?: number) => clientFor(people.home(), people.fetch, timeoutMs === undefined ? {} : { timeoutMs })

/** What came of a write: it is held there, the instance stands past it, it hasn't the release's bytes, it refused, or it is away. */
export type Kept = { is: 'held' | 'lacks' | 'away' } | { is: 'refused'; why: 'too-long' | 'refused' } | { is: 'past'; at: LinkStanding }

/** Why the owner's instance can't serve a link now, null where it can: they hold no handle there, or it doesn't answer. */
export async function cantServe(deps: LinkDeps): Promise<'no-handle' | 'own-instance-away' | null> {
  if (!deps.people.held()) return 'no-handle'
  return (await askedFor(deps).instance({})).ok ? null : 'own-instance-away'
}

/** Whether the instance at the other end takes a request as long as one with `sealed` is. False too where it can't be asked. */
async function takes(deps: LinkDeps, sealed: Uint8Array): Promise<boolean | 'away'> {
  const said = await askedFor(deps).instance({})
  if (!said.ok) return 'away'
  return Math.ceil(sealed.length / 3) * 4 + BESIDE_BYTES <= said.value.limits.request_bytes
}

/** Sends the instance `answer`, whose audience the log holds, with the release's bytes where it opens one the instance may lack. */
export async function keepThere(node: LiveNode, deps: LinkDeps, answer: LinkAnswer, release?: SealedLinkRelease): Promise<Kept> {
  const open = node.log.map(({ control }) => control).find(isOpen)
  if (open === undefined || !deps.people.held()) return { is: 'away' }
  const fits = release === undefined ? true : await takes(deps, release.sealed)
  if (fits !== true) {
    if (fits === 'away') return { is: 'away' }
    node.host.note('link', 'too-large')
    return { is: 'refused', why: 'too-long' }
  }
  const sealed = release === undefined ? {} : { sealed: release.sealed }
  const body = await node.host.actor.keepLink({ domain: deps.people.home(), open, answer, ...sealed })
  const said = await askedFor(deps, release === undefined ? undefined : RELEASE_MS).keepLink({
    params: { person: body.keep.person, node: body.keep.node },
    body,
  })
  if (said.ok) return { is: 'held' }
  if (TRY_AGAIN.has(said.code)) return { is: 'away' }
  const at = said.error?.link
  if (said.code === 'stale' && at !== undefined) return { is: 'past', at }
  // A release named with no bytes beside it: `malformed` is what the instance answers where it doesn't hold them.
  if (said.code === 'malformed' && answer.opens === 'release' && release === undefined) return { is: 'lacks' }
  // A refusal that asking again won't change: it is asked once on each line.
  node.host.note('link', said.code)
  return { is: 'refused', why: 'refused' }
}

/** Sends the write `link`, signed earlier, which closes a link whose node is no longer shared. False while the instance can't be reached. */
export async function closeThere(people: Pick<LinkInstance, 'fetch'>, link: LinkKeep): Promise<boolean> {
  const { domain, person, node } = link.keep
  const said = await clientFor(domain, people.fetch).keepLink({ params: { person, node }, body: link })
  return said.ok || !TRY_AGAIN.has(said.code)
}

/** The answer of the node's own room the instance opens it by, null for none, `away` where it can't be asked. */
export async function answerThere(node: LiveNode, deps: LinkDeps): Promise<LinkAnswer | null | 'away'> {
  if (!deps.people.held()) return 'away'
  const found = await askedFor(deps).readLink({ params: pathOf(node) })
  if (!found.ok) return TRY_AGAIN.has(found.code) ? 'away' : null
  return found.value.answer.issuer === node.room ? found.value.answer : null
}

/** Whether the instance opens the node by an answer for another audience than the one that holds. */
export async function opensByAnother(node: LiveNode, roster: Roster, deps: LinkDeps): Promise<boolean> {
  const there = await answerThere(node, deps)
  return there !== null && there !== 'away' && !answerFits(there, roster)
}

/** The sealed bytes of the release `answer` opens, null where the instance serves none, `away` where it can't be asked. */
export async function releaseThere(node: LiveNode, deps: LinkDeps): Promise<Uint8Array | null | 'away'> {
  const found = await askedFor(deps, RELEASE_MS).readLinkRelease({ params: pathOf(node) })
  if (!found.ok) return TRY_AGAIN.has(found.code) ? 'away' : null
  return new Uint8Array(Buffer.from(found.value.sealed, 'base64'))
}

export const isRelease = (answer: LinkAnswer | null): answer is ReleaseAnswer => answer?.opens === 'release'
