// The window's way to the sharing service (docs/plans/shared-node.md, step
// 7): thin wrappers over the preload bridge's sharing calls, for the
// window's copies of shared nodes (`services/shared-replica.ts`). Where
// sharing is off, the main process answers each call with nothing and the
// sends go nowhere; outside Electron (a browser page, most tests) there is
// no bridge, and every call answers the same.

import type { MemberRole, SharedNodePresence, SharedNodeUpdate } from '@aleph/shared'
import { bridgeOrNone } from './bridge-or-none.js'

/** What the window's copies of shared nodes talk to: the main process, or a test's stand-in. */
export interface SharedBridge {
  /** The block ids of the shared nodes this computer holds a document of. */
  nodes(): Promise<string[]>
  /** The node's document to start a copy from, and what this person may do; null for a node with none. The window hears its updates from this call on. */
  open(node: string): Promise<{ snapshot: Uint8Array; role: MemberRole } | null>
  /** The window stopped showing the node. */
  close(node: string): void
  /** An edit this window made to the node's document, as Loro exports it. */
  send(node: string, update: Uint8Array): void
  /** This window's caret in the node, as its presence encodes it (D18). */
  presence(node: string, bytes: Uint8Array): void
  /** Another window's or another member's edit; returns the way to stop listening. */
  onUpdate(callback: (update: SharedNodeUpdate) => void): () => void
  /** Another member's caret; returns the way to stop listening. */
  onPresence(callback: (presence: SharedNodePresence) => void): () => void
  /** The shared nodes changed: one was shared, joined or let go. Returns the way to stop listening. */
  onChanged(callback: () => void): () => void
}

const none = (): void => undefined

/** The preload bridge's sharing calls. */
export const sharedIpc: SharedBridge = {
  nodes: async () => ((await bridgeOrNone()?.sharingNodes()) ?? []).map((details) => details.node),
  open: async (node) => (await bridgeOrNone()?.sharingOpen(node)) ?? null,
  close: (node) => {
    void bridgeOrNone()?.sharingClose(node)
  },
  send: (node, update) => {
    void bridgeOrNone()?.sharingUpdate(node, update)
  },
  presence: (node, bytes) => {
    void bridgeOrNone()?.sharingPresence(node, bytes)
  },
  onUpdate: (callback) => bridgeOrNone()?.onSharingUpdate(callback) ?? none,
  onPresence: (callback) => bridgeOrNone()?.onSharingPresence(callback) ?? none,
  onChanged: (callback) => bridgeOrNone()?.onSharingChanged(callback) ?? none,
}
