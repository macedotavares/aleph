// Loro's WASM build, as the main process loads it (EA13,
// docs/plans/ea13-devices-in-sync.md). Its Node build reads its WASM from
// beside it, so it's required, as EA7's measure did.
//
// A container's handle holds its whole document in WASM until it goes, and
// a finalizer lets it go only once the event loop turns; WASM's memory
// grows and never shrinks. Every handle here is let go as soon as it is
// used (EA7, Found on the way).

import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type * as Loro from 'loro-crdt'

const require = createRequire(import.meta.url)

export const loro = require('loro-crdt') as typeof Loro

export type { Loro }

/** A container's handle let go when the value read is one (EA7: a handle keeps its document alive). */
export function release(v: unknown): void {
  if (v !== null && typeof v === 'object' && 'free' in v && typeof v.free === 'function') (v as { free(): void }).free()
}

/** WASM's linear memory, in bytes: it grows and never shrinks, up to 4 GB. */
export function wasmBytes(): number {
  const glue = require(join(dirname(require.resolve('loro-crdt')), 'loro_wasm.js')) as { __wasm: { memory: { buffer: ArrayBuffer } } }
  return glue.__wasm.memory.buffer.byteLength
}

/** The version an update or a snapshot reaches: each peer's operations it goes up to. */
export function versionIn(bytes: Uint8Array): Map<Loro.PeerID, number> {
  const meta = loro.decodeImportBlobMeta(bytes, false)
  const version = meta.partialEndVersionVector.toJSON()
  meta.partialStartVersionVector.free()
  meta.partialEndVersionVector.free()
  return version
}

/** Whether a version reaches every operation up to `to`. */
export function reaches(version: ReadonlyMap<Loro.PeerID, number>, to: ReadonlyMap<Loro.PeerID, number>): boolean {
  return [...to].every(([peer, end]) => (version.get(peer) ?? 0) >= end)
}
