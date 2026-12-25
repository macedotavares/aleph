// How a service keeps a signed document and reads it back, and the one rule every document's
// time is held to.

import { canonicalJson, timeOf } from '@aleph/identity'
import { CLOCK_SKEW_MS } from '@aleph/shared'

/** The bytes a document is stored as and served as: the canonical JSON of the whole value, as it was verified. */
export const bytesOf = (document: unknown): Uint8Array => new TextEncoder().encode(canonicalJson(document))

/** The document `bytesOf` wrote, which the caller knows by the table it came from. */
export const documentIn = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder().decode(bytes))

/** Whether `stamp` is more than the allowed skew after `at`, the clock's time in milliseconds. A text that is no time counts as ahead. */
export const aheadOfClock = (stamp: string, at: number): boolean => (timeOf(stamp) ?? Number.POSITIVE_INFINITY) > at + CLOCK_SKEW_MS
