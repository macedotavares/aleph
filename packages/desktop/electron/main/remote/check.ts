// The check every block of another person's passes before any part of it is
// kept as shown or sent to the window (the N5 plan's §4.2 and D11): the format's
// own `checkSignedBlock`, with the removals of its signer looked up first, and
// then the two things the format can't know, that the block is by the
// reference's author and is the block asked for. An instance can then never put
// another author's words, or another block, under a reference.

import { checkSignedBlock, checkSignedHandleClaim, checkSignedHandleRelease, checkSignedProfile, checkSignedTombstone } from '@aleph/identity'
import type {
  DeviceRemoval,
  DigestHex,
  HandleReleaseBody,
  PublicKeyHex,
  RemoteState,
  SignedHandleClaim,
  SignedBlock,
  SignedHandleRelease,
  SignedProfile,
  SignedTombstone,
} from '@aleph/shared'
import type { Signer } from './client.js'

/** What the check says of a block: it may be shown, or the state its row shows in its place. */
export type Checked = { ok: true; fingerprint: DigestHex } | { ok: false; state: Extract<RemoteState, 'newer' | 'removed' | 'unchecked'> }

/**
 * Whether `signed`, a block as an instance answered it, may be shown under the
 * reference of `author` as the block `id`. A later version of the format reads
 * as `newer`, a signing computer its person removed as `removed`, and every other
 * refusal, a block by another author and a block with another id as `unchecked`.
 * Never throws, since the value arrives from anyone.
 */
export function checked(signed: unknown, { author, id, removals }: { author: PublicKeyHex; id: string; removals: readonly DeviceRemoval[] }): Checked {
  const check = checkSignedBlock(signed, { removals })
  if (!check.ok) {
    if (check.reason === 'unknown-version') return { ok: false, state: 'newer' }
    return { ok: false, state: check.reason === 'removed' ? 'removed' : 'unchecked' }
  }
  // The check passed, so the value has a block's shape.
  const block = (signed as { block: { id: string } }).block
  if (check.author !== author || block.id !== id) return { ok: false, state: 'unchecked' }
  return { ok: true, fingerprint: check.fingerprint }
}

/** The computer that signed `signed`, as its proof names it: the removal looked up for it is this one's. */
export function signerOf(signed: SignedBlock): Signer {
  return { person: signed.signer.statement.issuer, device: signed.signer.device }
}

// The documents beside a block, each believed only when it passes its check and
// names what it must: an instance can't make a node look unpublished, an author
// look gone or moved, or put a name to a key, with a document of its own making.

/** The release by which `author`, or anyone when it is left out, left the instance of `domain`, when it passes its check; else null. */
export function releaseHolds(
  release: SignedHandleRelease | undefined,
  { domain, author }: { domain: string; author?: PublicKeyHex },
): HandleReleaseBody | null {
  if (release === undefined || !checkSignedHandleRelease(release, { removals: [] }).ok) return null
  const body = release.release
  return body.domain === domain && (author === undefined || body.author === author) ? body : null
}

/** The time `author` unpublished the block `id`, when the request to unpublish passes its check; else null. */
export function unpublishedAt(tombstone: SignedTombstone | undefined, { author, id }: { author: PublicKeyHex; id: string }): string | null {
  if (tombstone === undefined || !checkSignedTombstone(tombstone, { removals: [] }).ok) return null
  const body = tombstone.tombstone
  return body.author === author && body.id === id ? body.unpublished_at : null
}

/** The name `author` claims on the instance of `domain`, when the claim passes its check; else null. */
export function claimedName(
  claim: SignedHandleClaim | undefined,
  { domain, author, removals }: { domain: string; author: PublicKeyHex; removals: readonly DeviceRemoval[] },
): string | null {
  if (claim === undefined || !checkSignedHandleClaim(claim, { removals }).ok) return null
  return claim.claim.author === author && claim.claim.domain === domain ? claim.claim.name : null
}

/** The name on `author`'s card, when the card passes its check and names one; else null. */
export function cardName(card: SignedProfile | undefined, { author, removals }: { author: PublicKeyHex; removals: readonly DeviceRemoval[] }): string | null {
  if (card === undefined || !checkSignedProfile(card, { removals }).ok || card.profile.author !== author) return null
  return card.profile.name === undefined || card.profile.name === '' ? null : card.profile.name
}
