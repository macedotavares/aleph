// This computer's device key as publishing borrows it (the N4 plan's §4.5 and
// §4.8): N1's `withDeviceKey`, which wipes the seed once its callback settles,
// with its refusals told as publishing's reasons.

import type { IdentityFailure, PublishFailure, PublishingResult, SignerProof } from '@aleph/shared'
import type { IdentityService } from '../identity/service.js'

/** What publishing needs of the identity service: the device key, lent to a callback. */
export type DeviceKeyHolder = Pick<IdentityService, 'withDeviceKey'>

/**
 * Publishing's reason for a refusal of the device key. A removal is this
 * computer's own (`removed-here`), a key that isn't there or can't be read is
 * no identity here, and a store that can't be opened now reads as locked,
 * which the window answers with N1's passphrase dialog.
 */
function keyFailure(reason: IdentityFailure): PublishFailure {
  if (reason === 'removed') return 'removed-here'
  if (reason === 'no-identity' || reason === 'key-store') return 'no-identity'
  return 'locked'
}

/** What `use` answers with this computer's device seed and its proof, or why the key didn't open. */
export async function withKey<T>(identity: DeviceKeyHolder, use: (seed: Uint8Array, signer: SignerProof) => T | Promise<T>): Promise<PublishingResult<T>> {
  const used = await identity.withDeviceKey(use)
  return used.ok ? { ok: true, value: used.value } : { ok: false, reason: keyFailure(used.reason) }
}
