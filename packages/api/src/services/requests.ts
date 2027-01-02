// A request that is answered once (docs/formats/instance-api.md, The two requests, and The
// operator). Its fingerprint is noted until its time has passed, so a copy of one is refused
// while it is fresh and after, and nothing else of it is kept.

import { stampOf, timeOf } from '@aleph/identity'
import { CLOCK_SKEW_MS, type InboxRequestCheck, type InstanceErrorCode } from '@aleph/shared'
import type { Store } from '../db/store.js'
import { aheadOfClock } from './documents.js'
import { refuse, type ServiceResult } from './result.js'

/** What a request names beside its check's answer: the instance it was made for and when it was signed. */
interface Asked {
  domain: string
  asked_at: string
}

interface Once {
  store: Store
  domain: string
  checked: Extract<InboxRequestCheck, { ok: true }>
  asked: Asked
  /** The clock's time in milliseconds. */
  at: number
  /** Why this signer may not ask, or null. It is asked inside the transaction. */
  refusal: () => InstanceErrorCode | null
}

/**
 * Holds a request that passed its check to this instance and to now, then runs `answer` in one
 * transaction, once: `wrong-domain`, then `ahead-of-clock` and `expired` for a time more than
 * five minutes off the clock either way, then, inside the transaction, `refusal`'s code and
 * `replayed` for a request already answered. The note of a request is kept until its time passes,
 * and the notes whose time has passed go with each new one. A request that `answer` refuses is
 * noted nowhere, since its transaction is undone.
 */
export function once<T>({ store, domain, checked, asked, at, refusal }: Once, answer: () => ServiceResult<T>): ServiceResult<T> {
  if (asked.domain !== domain) return refuse('wrong-domain')
  if (aheadOfClock(asked.asked_at, at)) return refuse('ahead-of-clock')
  // The shape check held the time to the wire's form.
  const until = (timeOf(asked.asked_at) ?? 0) + CLOCK_SKEW_MS
  if (until < at) return refuse('expired')
  return store.transaction(() => {
    const refused = refusal()
    if (refused !== null) return refuse(refused)
    store.forgetRequests(stampOf(at))
    if (!store.noteRequest(checked.fingerprint, stampOf(until))) return refuse('replayed')
    return answer()
  })
}
