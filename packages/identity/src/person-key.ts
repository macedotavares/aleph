import { WRAP_BOX, type PublicKeyHex } from '@aleph/shared'
import { openWrap, PERSON_KEY_INFO, wrapFor, wrapWith } from './box.js'
import { publicKeyOf, SEED_BYTES } from './keys.js'

// The person's key handed to a computer they approved (#2262, docs/plans/network-1-people.md,
// section 10): the person's 32-byte seed in the box of a wrap (box.ts), made for the new
// computer's device key under an info of its own, `aleph-person-key-v1`, so that it never opens
// as a content key's wrap nor one of those as it. The box carries no signature: the new computer
// takes what it opens only when those bytes are a seed whose public key is the person who
// signed its statement, so a box anyone else made opens to nothing it keeps.

/** The person's seed sealed for the device key `device`: the base64 of the 92-byte box. */
export function sealPersonKey(personSeed: Uint8Array, device: PublicKeyHex): string {
  return Buffer.from(wrapFor(device, personSeed, PERSON_KEY_INFO)).toString('base64')
}

/** `sealPersonKey` with the box's one-time secret and nonce given, for the vector. Exported from no index. */
export function sealPersonKeyWith(personSeed: Uint8Array, device: PublicKeyHex, fixed: { oneTime: Uint8Array; nonce: Uint8Array }): string {
  return Buffer.from(wrapWith(device, personSeed, fixed.oneTime, fixed.nonce, PERSON_KEY_INFO)).toString('base64')
}

/**
 * The person's seed that `box` holds, opened with the device's seed, for the caller to wipe; null
 * unless `box` is base64 of a 92-byte box, it opens with `deviceSeed` for `aleph-person-key-v1`
 * to 32 bytes, and those bytes are a seed whose public key is `person`. What it opened and
 * refused is zeroed before it answers. Never throws, because the box arrives through a folder
 * anyone may write.
 */
export function openPersonKey(box: unknown, deviceSeed: Uint8Array, person: PublicKeyHex): Uint8Array | null {
  if (typeof box !== 'string' || !WRAP_BOX.test(box)) return null
  const opened = openWrap(deviceSeed, new Uint8Array(Buffer.from(box, 'base64')), PERSON_KEY_INFO)
  if (opened === null) return null
  if (opened.length === SEED_BYTES && publicKeyOf(opened) === person) return opened
  opened.fill(0)
  return null
}
