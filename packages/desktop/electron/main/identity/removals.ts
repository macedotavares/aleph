// The removals a check of a signature takes on this computer
// (docs/plans/n1-review2-fixes.md, section 4.2 and DF9). A removal this
// computer has not learned yet may sit behind any number of names someone
// planted in the folder, and a listing can be held back by them. A lookup by
// path can't, so a check asks for its signer's own removal by its path each
// time, beside the removals the computer already knows. Whoever checks a
// signature on the desktop takes its removals from here.
//
// An instance carries removals too (docs/plans/n4-publish.md, D19): what one
// holds reaches `known.json` through `learnRemovals`, once each verifies as
// the person's, as the tick takes the folder's in. The next tick writes them
// to the folder.

import type { DeviceRemoval, SignerProof } from '@aleph/shared'
import { isPublicKey } from '@aleph/identity'
import { readLocal, type Context } from './context.js'
import { removalOf } from './documents.js'
import { writeKnown } from './store.js'

/** The signer's issuer and device, when a proof that arrived from outside holds two keys there. */
function keysOf(signer: unknown): { issuer: string; device: string } | null {
  if (typeof signer !== 'object' || signer === null || !('device' in signer) || !('statement' in signer)) return null
  const { device, statement } = signer
  if (typeof statement !== 'object' || statement === null || !('issuer' in statement)) return null
  const { issuer } = statement
  return isPublicKey(issuer) && isPublicKey(device) ? { issuer, device } : null
}

/** The removals this computer knows, each the person's and verified: none with no identity here. */
export function knownRemovals(ctx: Context): DeviceRemoval[] {
  const local = readLocal(ctx.dir)
  return local.kind === 'identity' ? local.known.removals : []
}

/**
 * The removals a check of `signer`'s signature takes on this computer: the ones it knows, and
 * the one the open workspace's folder holds at the signer's own path, looked up now.
 */
export function removalsFor(ctx: Context, signer: SignerProof): DeviceRemoval[] {
  const known = knownRemovals(ctx)
  const keys = keysOf(signer)
  if (keys === null) return known
  const found = ctx.carrier()?.removal(keys.issuer, keys.device) ?? null
  if (found === null || known.some((removal) => removal.issuer === found.issuer && removal.subject === found.subject)) return known
  return [...known, found]
}

/** The device a removal that arrived from outside names, when it names one by a key. */
function subjectOf(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('subject' in value)) return null
  const { subject } = value
  return isPublicKey(subject) ? subject : null
}

/**
 * Merges into `known.json` each of `removals` that is the person's and
 * verifies, and that this computer doesn't know yet. One signed by anyone
 * else is dropped. Answers how many it learned: none with no identity here.
 */
export function learnRemovals(ctx: Context, removals: readonly unknown[]): number {
  const local = readLocal(ctx.dir)
  if (local.kind !== 'identity') return 0
  const { person } = local.state
  const known = new Set(local.known.removals.map((removal) => removal.subject))
  const learned: DeviceRemoval[] = []
  for (const value of removals) {
    const device = subjectOf(value)
    const removal = device === null || known.has(device) ? null : removalOf(value, person, device)
    if (removal === null) continue
    known.add(removal.subject)
    learned.push(removal)
  }
  if (learned.length > 0) writeKnown(ctx.dir, { ...local.known, removals: [...local.known.removals, ...learned] })
  return learned.length
}
