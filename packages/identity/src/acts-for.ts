import {
  BLOCK_VERSION,
  GRANT_PURPOSE,
  type ActsForCheck,
  type ActsForRefusal,
  type DeviceRemoval,
  type DigestHex,
  type PublicKeyHex,
  type SignatureHex,
  type SignerProof,
} from '@aleph/shared'
import { canonicalJson } from './canonical-json.js'
import { digestOf, isRecord } from './shapes.js'
import { checkSigned, verifyStatement } from './statements.js'

// The one rule for who may sign a document published under an author's key
// (docs/formats/signed-block.md): a device of the author's own person, or a device of a
// person who holds the author's publishing grant. A block and a profile card both ask it,
// and both run the same six steps around it, which `checkAuthored` holds once.

/** A device's signature of `body` for `purpose`, its proof, the grant beside it if any, and the key the document is published under. */
interface ActsForInput {
  purpose: string
  body: unknown
  sig: SignatureHex
  signer: SignerProof
  grant?: unknown
  author: PublicKeyHex
}

/** The grant's answer, beside a document whose signer's person is not its author. */
function grantRefusal(grant: unknown, author: unknown, person: PublicKeyHex): ActsForRefusal | null {
  if (grant === undefined) return 'no-grant'
  // `verifyStatement` comes first: it proves the grant's fields are what its issuer signed.
  if (!verifyStatement(grant) || !isRecord(grant)) return 'bad-grant'
  if (grant.purpose !== GRANT_PURPOSE || grant.issuer !== author || grant.subject !== person) return 'bad-grant'
  return null
}

/**
 * Whether `input.sig` speaks for `input.author`. The checks run in this order, and the first
 * that fails gives the answer:
 * 1. N1's `checkSigned` passes for `input.purpose` with `removals`, and its reason comes back
 *    as it is (`bad-statement`, `wrong-device`, `bad-signature`, `removed`);
 * 2. when the person who vouches for the device is `author`, the signature speaks for it, and
 *    a grant beside it is not read;
 * 3. otherwise a grant must be beside it (`no-grant`), and it must be a statement its issuer
 *    signed, of purpose `publish-grant`, issued by `author` to that person (`bad-grant`).
 * No date is compared: a removal refuses every signature of its device (N1's D9). `removals`
 * holds, for this signer, what the caller found by asking each carrier in reach for the
 * removal at the proof's issuer and device, with the removals it already knew (the plan's
 * D23); on the desktop it comes from `IdentityService.removalsFor(signer)`. The caller has
 * checked the document's shape and that its body has a canonical form. Never throws: an
 * `input` that is not an object answers `bad-statement`, as `checkSigned` does.
 */
export function checkActsFor(input: ActsForInput, removals: readonly DeviceRemoval[]): ActsForCheck {
  // Typed for the caller, read as unknown, because its parts arrive from anyone.
  const given: unknown = input
  if (!isRecord(given)) return { ok: false, reason: 'bad-statement' }
  const { purpose, body, sig, signer, grant, author } = given
  const signed = checkSigned({ purpose: purpose as string, body, sig: sig as SignatureHex, signer: signer as SignerProof }, removals)
  if (!signed.ok) return { ok: false, reason: signed.reason }
  if (signed.person !== author) {
    const refusal = grantRefusal(grant, author, signed.person)
    if (refusal !== null) return { ok: false, reason: refusal }
  }
  // `checkSigned` passed, so the proof is an object whose `device` is a key.
  return { ok: true, signer: signed.person, device: (signer as SignerProof).device }
}

/** A document published under an author's key, as `checkAuthored` reads it: the member that holds its body, its purpose, and its shape check. */
export interface AuthoredKind {
  member: string
  purpose: string
  problems: (value: unknown) => string[]
}

/** The answer of `checkAuthored`, which is a block's check and a profile card's alike. */
type AuthoredCheck =
  | { ok: true; author: PublicKeyHex; signer: PublicKeyHex; device: PublicKeyHex; fingerprint: DigestHex }
  | { ok: false; reason: 'malformed' | 'unknown-version' | ActsForRefusal }

/**
 * The six steps of a document's check (the plan's section 4.5), for the document `kind`
 * names; `checkSignedBlock` and `checkSignedProfile` give their order and their reasons.
 * The fingerprint is the SHA-256 of the body's canonical JSON. Never throws.
 */
export function checkAuthored(value: unknown, kind: AuthoredKind, removals: readonly DeviceRemoval[]): AuthoredCheck {
  const body = isRecord(value) ? value[kind.member] : undefined
  if (!isRecord(value) || !isRecord(body) || !Number.isInteger(body.v)) return { ok: false, reason: 'malformed' }
  if (body.v !== BLOCK_VERSION) return { ok: false, reason: 'unknown-version' }
  if (kind.problems(value).length > 0) return { ok: false, reason: 'malformed' }
  let canonical: string
  try {
    canonical = canonicalJson(body)
  } catch {
    // why: a body with no canonical form (a lone surrogate, an undefined member, a hole) has no bytes to sign.
    return { ok: false, reason: 'malformed' }
  }
  // The shape check has held `sig`, `signer` and `author` to their forms; `checkActsFor` reads them as unknown again.
  const author = body.author as PublicKeyHex
  const { sig, signer, grant } = value
  const acts = checkActsFor({ purpose: kind.purpose, body, sig: sig as SignatureHex, signer: signer as SignerProof, grant, author }, removals)
  if (!acts.ok) return { ok: false, reason: acts.reason }
  return { ok: true, author, signer: acts.signer, device: acts.device, fingerprint: digestOf(canonical) }
}
