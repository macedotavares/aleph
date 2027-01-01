// The window's way to the sharing service (docs/plans/shared-node.md, step
// 7): thin wrappers over the preload bridge's sharing calls, for the
// window's copies of shared nodes (`services/shared-replica.ts`). Where
// sharing is off, the main process answers each call with nothing and the
// sends go nowhere; outside Electron (a browser page, most tests) there is
// no bridge, and every call answers the same.
//
// Which nodes are shared, with their members, and the requests to join, the
// window never asks: the main process sends the whole state at each change,
// and the window's store keeps it (`services/shared-nodes.ts`).

import type {
  MemberRole,
  NetworkAction,
  NetworkAnswer,
  SharedInvitation,
  SharedNodePresence,
  SharedNodeUpdate,
  RelayReach,
  SharingProfile,
  SharingResult,
  SharingState,
} from '@aleph/shared'
import { bridgeOrNone } from './bridge-or-none.js'

/** What the window's copies of shared nodes talk to: the main process, or a test's stand-in. */
export interface SharedBridge {
  /** The shared nodes this computer holds a document of, by block id, each with what this person may do in it. */
  nodes(): Promise<ReadonlyMap<string, MemberRole>>
  /** The node's document to start a copy from, and what this person may do; null for a node with none. The window hears its updates from this call on. */
  open(node: string): Promise<{ snapshot: Uint8Array; role: MemberRole } | null>
  /** The window stopped showing the node. */
  close(node: string): void
  /** An edit this window made to the node's document, as Loro exports it. */
  send(node: string, update: Uint8Array): void
  /** This window's caret in the node, as its presence encodes it (D18). */
  presence(node: string, bytes: Uint8Array): void
  /** The people besides this one who changed one of `rows` since the copy's version `since` (D45), by key; '' for one nobody can name. */
  later(node: string, since: Uint8Array, rows: readonly string[]): Promise<string[]>
  /** Another window's or another member's edit; returns the way to stop listening. */
  onUpdate(callback: (update: SharedNodeUpdate) => void): () => void
  /** Another member's caret; returns the way to stop listening. */
  onPresence(callback: (presence: SharedNodePresence) => void): () => void
  /** The shared nodes changed: one was shared, joined or let go, or what this person may do in one. Returns the way to stop listening. */
  onChanged(callback: () => void): () => void
}

const none = (): void => undefined

/** What the main process tells a window of sharing, which the window's store keeps (`services/shared-nodes.ts`). */
export interface SharingSource {
  /** Each state the main process sends, whole: at every change, and at the window's load where it shows anything. Returns the way to stop. */
  onChanged(callback: (state: SharingState) => void): () => void
}

/** The preload bridge's word on sharing. Outside Electron nothing is sent. */
export const sharingIpc: SharingSource = {
  onChanged: (callback) => bridgeOrNone()?.onSharingChanged(callback) ?? none,
}

/** The preload bridge's sharing calls for the window's copies; which nodes are shared comes from the window's store. */
export const sharedIpc: Omit<SharedBridge, 'nodes' | 'onChanged'> = {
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
  later: async (node, since, rows) => (await bridgeOrNone()?.sharingLater(node, since, [...rows])) ?? [],
  onUpdate: (callback) => bridgeOrNone()?.onSharingUpdate(callback) ?? none,
  onPresence: (callback) => bridgeOrNone()?.onSharingPresence(callback) ?? none,
}

/** What the Share and Join windows and Settings › Sharing ask of the sharing service. The shared nodes and the requests to join they read from the window's store. */
export interface ShareBridge {
  /** This person as sharing sees them, and the relay new nodes go through. */
  profile(): Promise<SharingProfile>
  setName(name: string): Promise<SharingResult>
  /** Sets the relay new nodes go through; '' goes back to the environment's. */
  setRelay(url: string): Promise<SharingResult>
  /** The shared nodes another of the person's computers shared or joined, whose rows this computer is still getting from the relay. */
  awaited(): Promise<string[]>
  /** Whether the relay new nodes go through answers now, asked before a node is first shared; a new state follows when that changes. */
  reach(): Promise<SharingResult<RelayReach>>
  /** The window no longer asks whether the relay answers. */
  unreach(): void
  share(node: string): Promise<SharingResult>
  /** A new invitation link: the answer is the one place the link is. */
  invite(node: string): Promise<SharingResult<{ link: string; invitation: SharedInvitation }>>
  cancelInvite(node: string, invitation: string): Promise<SharingResult>
  join(link: string): Promise<SharingResult>
  dismissJoin(room: string): Promise<void>
  /** A handle looked up, someone named in a node, or a request answered. */
  network(action: NetworkAction): Promise<NetworkAnswer>
  /** An aleph://join link opened outside the app. */
  onJoinLink(callback: (link: string) => void): () => void
}

/** Quick capture's paste of an invitation link (#2414): the main window's Join window opens with it. False where it doesn't: sharing is off, or this is another window. */
export const joinFromCapture = async (link: string): Promise<boolean> => (await bridgeOrNone()?.captureJoin(link)) ?? false

const OFF: SharingResult<never> = { ok: false, reason: 'off' }

/** The preload bridge's calls for the Share and Join windows. Outside Electron each answers as sharing off does. */
export const shareIpc: ShareBridge = {
  profile: async () => (await bridgeOrNone()?.sharingProfile()) ?? { ready: false, name: null, relay: null },
  setName: async (name) => (await bridgeOrNone()?.sharingSetName(name)) ?? OFF,
  setRelay: async (url) => (await bridgeOrNone()?.sharingSetRelay(url)) ?? OFF,
  awaited: async () => (await bridgeOrNone()?.sharingAwaited()) ?? [],
  reach: async () => (await bridgeOrNone()?.sharingReach()) ?? OFF,
  unreach: () => {
    void bridgeOrNone()?.sharingUnreach()
  },
  share: async (node) => (await bridgeOrNone()?.sharingShare(node)) ?? OFF,
  invite: async (node) => (await bridgeOrNone()?.sharingInvite(node)) ?? OFF,
  cancelInvite: async (node, invitation) => (await bridgeOrNone()?.sharingCancelInvite(node, invitation)) ?? OFF,
  join: async (link) => (await bridgeOrNone()?.sharingJoin(link)) ?? OFF,
  dismissJoin: async (room) => {
    await bridgeOrNone()?.sharingDismissJoin(room)
  },
  network: async (action) => (await bridgeOrNone()?.sharingNetwork(action)) ?? { ok: false, reason: 'off' },
  onJoinLink: (callback) => bridgeOrNone()?.onJoinLink(callback) ?? none,
}
