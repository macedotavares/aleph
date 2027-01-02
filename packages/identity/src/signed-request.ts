// What the check of every signed request to an instance shares: those about an inbox
// (`inbox-requests.ts`) and the operator's (`operator.ts`). A request is never kept: an
// instance answers each once, which the time and the nonce in its body let it hold.

import type { DeviceRemoval, InboxRequestCheck, PublicKeyHex, SignatureHex, SignerProof } from '@aleph/shared'
import { signedBodyOf } from './acts-for.js'
import { digestOf, stampOf } from './shapes.js'
import { checkSigned } from './statements.js'
/** A kind of request, as its check reads it: the member that holds its body, its purpose, its shape check, and whose device may sign it. */
export interface RequestKind {
  member: string
  purpose: string
  problems: (value: unknown) => string[]
  /** The people whose device may sign a request with this body. */
  maySign: (body: Record<string, unknown>) => unknown[]
}

/**
 * The steps of every request's check, in the order of the instance's other documents: the three of
 * `signedBodyOf` (`malformed`, `unknown-version`, `malformed`), N1's `checkSigned` for the
 * kind's purpose, whose reason comes back as it is, and `wrong-person` when the person who
 * vouches for the device is none the kind lets sign.
 */
export function checkRequest(value: unknown, kind: RequestKind, removals: readonly DeviceRemoval[]): InboxRequestCheck {
  const read = signedBodyOf(value, kind)
  if (!read.ok) return read
  const { document, body, canonical } = read
  // The shape check has held `sig`, `signer` and the body's keys to their forms.
  const signer = document['signer'] as SignerProof
  const signed = checkSigned({ purpose: kind.purpose, body, sig: document['sig'] as SignatureHex, signer }, removals)
  if (!signed.ok) return signed
  if (!kind.maySign(body).includes(signed.person)) return { ok: false, reason: 'wrong-person' }
  return { ok: true, person: body['person'] as PublicKeyHex, signer: signed.person, device: signer.device, fingerprint: digestOf(canonical) }
}

/** What every maker takes: the instance asked, whose inbox it is or who orders, the time in Unix milliseconds, and 64 lowercase hex characters drawn at random for this request. */
export interface Asked {
  domain: string
  person: PublicKeyHex
  askedAt: number
  nonce: string
}

/** Throws for a request a reader would refuse, so a maker never hands one out: a seed that doesn't match its proof, a nonce of another form. */
export function held(maker: string, check: InboxRequestCheck): void {
  if (!check.ok) throw new Error(`${maker}: an instance would refuse the request (${check.reason}).`)
}

/** The members every request's body holds, from what its maker was given. */
export const askedIn = ({ domain, person, askedAt, nonce }: Asked) => ({ v: 1 as const, domain, person, asked_at: stampOf(askedAt), nonce })
