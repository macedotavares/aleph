// The phone's engine bundle starts here (M6, docs/plans/m6-phone-peer.md):
// `pnpm phone:engine` bundles this file for JavaScriptCore, with the ports
// in `ports/` in place of better-sqlite3, loro-crdt and Node's built-ins.
// The host evaluates the bundle once, then calls `alephEngine.call`. The
// globals go first, so the engine's files find them as they load.

import { turn } from './ports/globals.js'
import { REACHABLE, call } from './calls.js'

declare global {
  var alephEngine: { call: (name: string, json: string) => string } | undefined
}

globalThis.alephEngine = {
  // The answer is made, then the loop's one turn runs (`ports/globals.ts`): what the call put off runs before it answers.
  call: (name, json) => {
    try {
      return call(name, json)
    } finally {
      turn()
    }
  },
}

// The pieces later calls drive, kept by the bundle until a call uses them (`calls.ts`).
Object.defineProperty(globalThis, '__reachable', { value: REACHABLE })
