// How far whoever reads a shared node by its link is behind its owner's notes (docs/plans/network-2-links.md, 2b, What
// step 5 does). The link opens the version last released, so each of the owner's computers compares the blocks a
// release made now would hold with those the last one held.
//
//   the release was made here       its blocks' digests are in `released.json`, in the node's folder
//   another computer made it        it is read at the instance once, and its digests are kept the same way
//   a write names a block of it     the node is read again once writing pauses for two seconds
//   the public set moved, a reload  every node with a link that views is read again, since a mention may read otherwise
//
// With no link that views open, a write costs one comparison of a number with zero. Times are left out of a digest: a
// release stamps its blocks with its own, and an edit taken back leaves nothing to release.

import { createHash } from 'node:crypto'
import { canonicalJson, linkKeysOf, linkSecretOf, openLinkRelease, type ReleaseAnswer } from '@aleph/identity'
import type { ChangeSet, LinkBehind, PublishedBlock, RoomControl, RoomOpen } from '@aleph/shared'
import { namedIn } from '../published/named-in.js'
import { eachInUnits } from '../published/units.js'
import { isRelease, releaseThere, type LinkDeps } from './link-instance.js'
import { answerIn, linked } from './link-log.js'
import { readReleased, writeReleased } from './node-store.js'
import type { LiveNode } from './node.js'

/** How long writing pauses before a node is read. */
const PAUSE_MS = 2_000

/** How long after a release couldn't be read at the instance it is asked for again. */
const AGAIN_MS = 60_000

/** What this computer knows of one node's readers. Nothing here outlives the run: `released.json` does. */
interface Following {
  deps: LinkDeps
  /** The release's blocks, each by its digest, and the digest of the sealed release they are of. */
  released: { of: string; blocks: ReadonlyMap<string, string> } | null
  behind: LinkBehind | null
  cancel: (() => void) | null
  running: boolean
  again: boolean
}

const following = new Map<LiveNode, Following>()

const digestOf = (block: PublishedBlock): string =>
  createHash('sha256')
    .update(canonicalJson({ ...block, published_at: '', updated_at: '' }))
    .digest('base64')

/** Each block's digest, apart from its two times. */
export async function digestsOf(blocks: readonly PublishedBlock[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  await eachInUnits(blocks, (block) => out.set(block.id, digestOf(block)))
  return out
}

/** The release the log's answer opens, where the node's link lets people view. */
function releaseIn(node: LiveNode): ReleaseAnswer | null {
  const roster = linked(node)
  if (roster?.audience.audience !== 'link-view') return null
  const held = answerIn(node, roster)
  return isRelease(held) ? held : null
}

/** The node as it is followed from here on. */
function followingOf(node: LiveNode, deps: LinkDeps): Following {
  const one = following.get(node) ?? { deps, released: null, behind: null, cancel: null, running: false, again: false }
  following.set(node, one)
  return one
}

/** A release of the node is about to be read from the index: what is written from here on is heard. */
export function releasing(node: LiveNode, deps: LinkDeps): void {
  followingOf(node, deps)
}

/** Keeps what the release `of` holds, which this computer made, or read. */
function keepReleased(node: LiveNode, of: string, blocks: ReadonlyMap<string, string>): void {
  writeReleased(node.dir, { of, blocks: Object.fromEntries(blocks) })
  const one = following.get(node)
  if (one !== undefined) one.released = { of, blocks }
}

/** This computer made the release `of`, whose readers have everything but what was written since it was read, which waits for its own look. */
export function madeRelease(node: LiveNode, of: string, blocks: ReadonlyMap<string, string>): void {
  keepReleased(node, of, blocks)
  const one = following.get(node)
  if (one !== undefined) tell(node, one, { fresh: 0, changed: 0, gone: 0 })
}

/** The release `from`, sealed again as `to` by a reset: it holds the same blocks. */
export function carryReleased(node: LiveNode, from: string, to: string): void {
  const held = readReleased(node.dir)
  if (held?.of === from) keepReleased(node, to, new Map(Object.entries(held.blocks)))
}

/** What the release `answer` opens holds, or null where it can't be read now. */
async function releasedOf(node: LiveNode, deps: LinkDeps, answer: ReleaseAnswer): Promise<ReadonlyMap<string, string> | null> {
  const kept = readReleased(node.dir)
  if (kept?.of === answer.digest) return new Map(Object.entries(kept.blocks))
  const sealed = await releaseThere(node, deps)
  const open = node.log
    .map(({ control }) => control)
    .find((control: RoomControl): control is RoomOpen => 'purpose' in control && control.purpose === 'room-open')
  if (sealed === null || sealed === 'away' || open === undefined || node.keys.node === null) return null
  const under = linkKeysOf(linkSecretOf(node.keys.node, answer.link.number), node.room).release
  const check = await openLinkRelease({ open, answer, sealed, under })
  if (!check.ok) return null
  const blocks = await digestsOf(check.release.blocks)
  if (!node.closed) keepReleased(node, answer.digest, blocks)
  return blocks
}

function compared(now: ReadonlyMap<string, string>, released: ReadonlyMap<string, string>): LinkBehind {
  const out = { fresh: 0, changed: 0, gone: 0 }
  for (const [id, digest] of now) {
    const held = released.get(id)
    if (held === undefined) out.fresh += 1
    else if (held !== digest) out.changed += 1
  }
  for (const id of released.keys()) if (!now.has(id)) out.gone += 1
  return out
}

function tell(node: LiveNode, one: Following, behind: LinkBehind | null): void {
  const was = one.behind
  one.behind = behind
  const same = was?.fresh === behind?.fresh && was?.changed === behind?.changed && was?.gone === behind?.gone
  if (!same && !node.closed) node.host.emit({ kind: 'changed' })
}

/** One look: the node as a release would hold it now, against the last. Another is due where the node was written meanwhile. */
async function look(node: LiveNode, one: Following): Promise<void> {
  const { deps } = one
  const answer = releaseIn(node)
  if (answer === null) return
  if (one.released?.of !== answer.digest) {
    const blocks = await releasedOf(node, deps, answer)
    one.released = blocks === null ? null : { of: answer.digest, blocks }
    if (blocks === null) {
      tell(node, one, null)
      schedule(node, one, AGAIN_MS)
    }
  }
  const { released } = one
  const read = released === null ? null : await deps.publicNodes?.release(node.id)
  if (read?.ok === false && read.reason === 'changed-while-reading') one.again = true
  if (released === null || read?.ok !== true) return
  const now = await digestsOf(read.value)
  // A release made, or a link closed, while the node was read: what came of it is another look's to say.
  if (releaseIn(node)?.digest === answer.digest) tell(node, one, compared(now, released.blocks))
  else one.again = true
}

function schedule(node: LiveNode, one: Following, ms: number): void {
  one.cancel?.()
  one.cancel = node.host.wait(ms, () => {
    one.cancel = null
    void run(node, one)
  })
}

async function run(node: LiveNode, one: Following): Promise<void> {
  if (one.running) {
    one.again = true
    return
  }
  one.running = true
  one.again = false
  try {
    await look(node, one)
  } catch (error) {
    // why: the next write or the next line looks again; the note names the error's kind alone.
    node.host.note('link-behind', error instanceof Error ? error.name : 'failed')
  } finally {
    one.running = false
    // Set by a write that came while the look ran, which the compiler can't see from here.
    if ((one as { again: boolean }).again && following.get(node) === one) schedule(node, one, PAUSE_MS)
  }
}

/** Follows a node whose link opens a release, and lets go of one whose link no longer does. Called each time the link was brought in step. */
export function followBehind(node: LiveNode, deps: LinkDeps): void {
  const answer = node.closed ? null : releaseIn(node)
  const held = following.get(node)
  if (answer === null) {
    // A log still being read says nothing of the link yet, and a release on its way to the relay is followed already.
    const roster = linked(node)
    if (!node.closed && (roster === null || roster.audience.audience === 'link-view')) return
    held?.cancel?.()
    following.delete(node)
    return
  }
  if (held !== undefined && held.released?.of === answer.digest) return
  schedule(node, followingOf(node, deps), 0)
}

/** The nodes this service follows that are still live. One that stopped is let go of. */
function* mine(deps: LinkDeps): Generator<[LiveNode, Following]> {
  for (const [node, one] of following)
    if (node.closed) {
      one.cancel?.()
      following.delete(node)
    } else if (one.deps === deps) yield [node, one]
}

/** Every node followed is read again once writing pauses: the public set moved, a tag was given another colour, or the files were read anew. */
export function lookAgain(deps: LinkDeps): void {
  for (const [node, one] of mine(deps)) schedule(node, one, PAUSE_MS)
}

/** The index was written: the nodes the change set names a block of, released or in them now, are read again once writing pauses. */
export function wroteNear(set: ChangeSet | null, deps: LinkDeps): void {
  if (following.size === 0) return
  if (set === null || set.globals.includes('tag-settings')) {
    lookAgain(deps)
    return
  }
  const named = [...namedIn(set)]
  for (const [node, one] of mine(deps)) {
    const holds = (id: string): boolean => one.released === null || one.released.blocks.has(id) || node.document.has(id)
    if (named.some(holds)) schedule(node, one, PAUSE_MS)
  }
}

/** What whoever reads by the link doesn't have yet, all zero where they have the latest; null while it isn't known, and where the link opens no release. */
export const behindOf = (node: LiveNode): LinkBehind | null => (releaseIn(node) === null ? null : (following.get(node)?.behind ?? null))
