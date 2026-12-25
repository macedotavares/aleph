// The globals the phone's host installs before it runs the engine's bundle
// (M6, docs/plans/m6-phone-peer.md, step 3), as `host-interface.ts` declares
// them: `__sqlite` (the system's SQLite), `__fs` (the folder and the phone's
// data), `__host` (the clocks, random bytes, digests and the log), and
// `__loro` (Loro, step 5). A port finds its global here when it first calls
// it, so a port can be imported where no host runs (Node, the tests) and
// fails only when it is used there.

import type { HostGlobals } from './host-interface.js'

/** The host's global `name`, or an error naming it. */
export function hostGlobal<N extends keyof HostGlobals>(name: N): HostGlobals[N] {
  const found = (globalThis as Partial<HostGlobals>)[name]
  if (found === undefined) throw new Error(`the phone's host gives no ${name}`)
  return found
}

/** The error a port throws for a call the phone can't make: a Mac's tool, a probe, a thread. */
export function notOnThePhone(call: string): never {
  throw new Error(`not on the phone: ${call}`)
}
