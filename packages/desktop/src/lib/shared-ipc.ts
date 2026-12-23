// The window's way to the shared node of the multiplayer spike
// (docs/plans/multiplayer-spike.md, step 5): the preload bridge's four
// methods, beside `ipc.ts`. Outside a sharing copy of Aleph Server the open
// answers null and the sends go nowhere.

import type { SharedNodeOpen } from '@aleph/shared'
import { bridgeOrNone } from './bridge-or-none.js'

/** What the window's copy of the shared node talks to: the main process, or a test's stand-in. */
export interface SharedBridge {
  /** The node's rows and its document, or null where no node is shared. The window hears updates from this call on. */
  open(): Promise<SharedNodeOpen | null>
  /** An update this window made, for the main process to keep and pass on. */
  send(update: Uint8Array): void
  /** This window stopped sharing a row (it gained formatting): the main process stops writing it. */
  release(id: string): void
  /** Updates from the other windows and the relay; returns the way to stop listening. */
  onUpdate(callback: (update: Uint8Array) => void): () => void
}

/** The preload bridge's shared-node methods. */
export const sharedIpc: SharedBridge = {
  open: async () => (await bridgeOrNone()?.sharedOpen?.()) ?? null,
  send: (update) => {
    bridgeOrNone()?.sharedSend?.(update)
  },
  release: (id) => {
    bridgeOrNone()?.sharedRelease?.(id)
  },
  onUpdate: (callback) => bridgeOrNone()?.onSharedUpdate?.(callback) ?? (() => undefined),
}
