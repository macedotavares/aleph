import {
  BLOCK_VERSION,
  CHANGE_PURPOSE,
  signedChangeProblems,
  type ChangeBody,
  type ChangeCheck,
  type DeviceRemoval,
  type PublicKeyHex,
  type SignatureHex,
  type SignedChange,
  type SignerProof,
} from '@aleph/shared'
import { canonicalJson } from './canonical-json.js'
import { digestOf, isRecord, recordFieldProblems } from './shapes.js'
import { checkSigned, signAs } from './statements.js'

// A change's envelope (docs/formats/signed-block.md): whose the bytes are that a member's
// app sends to a shared node's room. A device signs a small body that holds the bytes'
// digest, so megabytes of them never go through the canonical JSON.

/** What a change's body says beside its bytes: N2's room and author, and a shared node's record's three fields when given (D20). */
export interface ChangeInput {
  room: string
  author: PublicKeyHex
  bytes: Uint8Array
  epoch?: number
  kind?: 'update' | 'checkpoint' | 'reading'
  peer?: string
}

/**
 * A device's signature of one change to `room` by `author`, with the device's proof. The body
 * holds the SHA-256 of `bytes` and none of the bytes, then `epoch`, `kind` and `peer` where the
 * input gives them, in that order. Throws an `Error` that lists the shape
 * check's problems when the result has any. The result is then checked as a reader would
 * check it, with no removals, and the function throws when the check refuses it, so a seed
 * that doesn't match its proof, or an `author` who isn't the proof's person, is caught on
 * the author's side, as `signBlock` catches it for a block.
 */
export function signChange(input: ChangeInput, deviceSeed: Uint8Array, signer: SignerProof): SignedChange {
  const change: ChangeBody = { v: BLOCK_VERSION, room: input.room, author: input.author, digest: digestOf(input.bytes) }
  if (input.epoch !== undefined) change.epoch = input.epoch
  if (input.kind !== undefined) change.kind = input.kind
  if (input.peer !== undefined) change.peer = input.peer
  const signed: SignedChange = { change, sig: signAs(CHANGE_PURPOSE, change, deviceSeed), signer }
  const problems = [...signedChangeProblems(signed), ...recordFieldProblems({ ...change })]
  if (problems.length > 0) throw new Error(`signChange: ${problems.join('; ')}.`)
  const check = checkSignedChange(signed, input.bytes, { removals: [] })
  if (!check.ok) throw new Error(`signChange: a reader would refuse the signed change (${check.reason}).`)
  return signed
}

/**
 * Whether `value` is the envelope of `bytes`, signed by a device of the person it names as
 * `author`. The checks run in this order, and the first that fails gives the answer:
 * 1. `value` is an object whose `change` is an object with an integer `v` (`malformed`);
 * 2. `change.v` is 1 (`unknown-version`);
 * 3. the shape check finds no problem, `epoch`, `kind` and `peer` are of their forms where
 *    they are given, and the body has a canonical form (`malformed`);
 * 4. N1's `checkSigned` passes for the purpose `change`, with `known.removals`, and its reason
 *    comes back as it is (`bad-statement`, `wrong-device`, `bad-signature`, `removed`);
 * 5. the person who vouches for the device is `change.author` (`wrong-author`);
 * 6. the SHA-256 of `bytes` is `change.digest` (`bad-digest`).
 * Whether that person may write to that room is not asked here: `checkRecord`
 * (sealed-change.ts) asks it of a shared node's record, with the room's roster. Never throws
 * for any `value`, because it arrives from anyone.
 */
export function checkSignedChange(value: unknown, bytes: Uint8Array, known: { removals: readonly DeviceRemoval[] }): ChangeCheck {
  if (!isRecord(value) || !isRecord(value.change) || !Number.isInteger(value.change.v)) return { ok: false, reason: 'malformed' }
  const { change, sig, signer } = value
  if (change.v !== BLOCK_VERSION) return { ok: false, reason: 'unknown-version' }
  if (signedChangeProblems(value).length > 0 || recordFieldProblems(change).length > 0) return { ok: false, reason: 'malformed' }
  try {
    canonicalJson(change)
  } catch {
    // why: a body with no canonical form (a lone surrogate, an undefined member) has no bytes to sign.
    return { ok: false, reason: 'malformed' }
  }
  // The shape check has held `sig` and `signer` to their forms; `checkSigned` reads them as unknown again.
  const signed = checkSigned({ purpose: CHANGE_PURPOSE, body: change, sig: sig as SignatureHex, signer: signer as SignerProof }, known.removals)
  if (!signed.ok) return { ok: false, reason: signed.reason }
  if (signed.person !== change.author) return { ok: false, reason: 'wrong-author' }
  if (digestOf(bytes) !== change.digest) return { ok: false, reason: 'bad-digest' }
  return { ok: true, author: signed.person, device: (signer as SignerProof).device }
}
