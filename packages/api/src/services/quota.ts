// How much of an instance one key takes up. Everything the instance stores for a key counts:
// its blocks and requests to unpublish, its card, its claims and its release, its removals
// and the statements of its devices.

import type { InstanceLimits, PublicKeyHex } from '@aleph/shared'
import type { Store } from '../db/store.js'

/**
 * Whether one of `keys` has more bytes here than an author may hold, once each is counted
 * again. A write, a claim, a release and a removal ask inside their transaction, after they
 * have written, so that refusing undoes what they wrote.
 */
export function overQuota(store: Store, limits: InstanceLimits, keys: Iterable<PublicKeyHex>): boolean {
  return [...new Set(keys)].some((key) => store.countHeld(key).bytes > limits.bytes_per_author)
}
