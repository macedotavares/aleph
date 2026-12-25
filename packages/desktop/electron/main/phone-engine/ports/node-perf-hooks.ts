// `node:perf_hooks` on the phone (M6, docs/plans/m6-phone-peer.md, step 4):
// `performance.now` is the host's monotonic clock, through the global that
// `globals.ts` installs. The event loop's delay is the audit's measure, which
// runs only under `ALEPH_AUDIT`, so it throws.

import { notOnThePhone } from './host.js'

export const performance = {
  now: (): number => globalThis.performance.now(),
}

export function monitorEventLoopDelay(): never {
  return notOnThePhone('perf_hooks.monitorEventLoopDelay')
}
