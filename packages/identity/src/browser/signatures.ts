// Signatures checked with the browser's own ed25519, by the rules `shapes.ts` and `statements.ts` hold in the app.

import { statementProblems, type DeviceRemoval, type PublicKeyHex, type SignerProof } from '@aleph/shared'
import { bodyOf, DEVICE_PURPOSE, isRecord, REMOVAL_PURPOSE, signingBytes } from '../signing-bytes.js'
import { fromHex } from './bytes.js'

/** Whether `key` signed `body` for `purpose`. The key and the signature are hex, as a shape check found them. */
export async function verifies(key: PublicKeyHex, purpose: string, body: unknown, sig: string): Promise<boolean> {
  try {
    const held = await crypto.subtle.importKey('raw', fromHex(key), 'Ed25519', false, ['verify'])
    return await crypto.subtle.verify('Ed25519', held, fromHex(sig), new Uint8Array(signingBytes(purpose, body)))
  } catch {
    // why: a key that is no point of the curve, or a body with no canonical form, which no signature covers.
    return false
  }
}

/** Whether the key a document names as its issuer signed all of it. */
export const signedByIssuer = (doc: { purpose: string; issuer: PublicKeyHex; sig: string }): Promise<boolean> =>
  verifies(doc.issuer, doc.purpose, bodyOf(doc, 'sig'), doc.sig)

/** The devices that removals take the word of no more, each with the person who removed it. */
export type Removed = ReadonlySet<string>
const removedAs = (person: PublicKeyHex, device: PublicKeyHex): string => `${person} ${device}`

/** The devices removed by those of `given` that are removals their person signed. */
export async function removedBy(given: readonly unknown[]): Promise<Removed> {
  const removed = await Promise.all(
    given.map(async (value) => {
      if (!isRecord(value) || value['purpose'] !== REMOVAL_PURPOSE || statementProblems(value).length > 0) return []
      const removal = value as object as DeviceRemoval
      if (!(await signedByIssuer(removal))) return []
      return [removedAs(removal.issuer, removal.subject)]
    }),
  )
  return new Set(removed.flat())
}

/** What a device signed, with its proof. Each passed its shape check. */
export interface SignedByDevice {
  purpose: string
  body: unknown
  sig: string
  signer: SignerProof
}

/** The person whose device signed it, or null: the statement isn't theirs or names another device, a signature fails, or they removed the device. */
export async function personWhoSigned({ purpose, body, sig, signer }: SignedByDevice, removed: Removed): Promise<PublicKeyHex | null> {
  const { device, statement } = signer
  // The purpose as it arrived: the type says what it should be.
  const vouching: string = statement.purpose
  if (vouching !== DEVICE_PURPOSE || statement.subject !== device || removed.has(removedAs(statement.issuer, device))) return null
  const [vouched, signed] = await Promise.all([signedByIssuer(statement), verifies(device, purpose, body, sig)])
  return vouched && signed ? statement.issuer : null
}
