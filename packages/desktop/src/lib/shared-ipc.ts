// The window's way to the sharing service (docs/plans/shared-node.md, step
// 7): thin wrappers over the preload bridge's sharing calls, for the
// window's copies of shared nodes (`services/shared-replica.ts`). Where
// sharing is off, the main process answers each call with nothing and the
// sends go nowhere; outside Electron (a browser page, most tests) there is
// no bridge, and every call answers the same.

import type {
  MemberRole,
  SharedInvitation,
  SharedJoin,
  SharedNodeDetails,
  SharedNodePresence,
  SharedNodeUpdate,
  SharingProfile,
  SharingResult,
} from '@aleph/shared'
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

/** Who hears this window's sends: the "not yet sent" mark counts them (`hooks/useSharedNode.ts`). */
const sendHearers = new Set<(node: string) => void>()

/** Hear each update this window sends, by its node; returns the way to stop. */
function hearSharedSends(callback: (node: string) => void): () => void {
  sendHearers.add(callback)
  return () => {
    sendHearers.delete(callback)
  }
}

/** What the rows' marks of shared nodes read (`hooks/useSharedNode.ts`): each node's members and relay, and when that changes. */
export interface SharedDetailsSource {
  /** The shared nodes this computer holds a document of, with their members, their roles and whether the relay answers. */
  nodes(): Promise<SharedNodeDetails[]>
  /** The answer of `nodes` changed: a node shared, joined or let go, a member added, the relay reached or lost. Returns the way to stop. */
  onChanged(callback: () => void): () => void
  /** Each update this window sends, by its node. Returns the way to stop. */
  onSent(callback: (node: string) => void): () => void
}

/** The preload bridge's answers about the shared nodes, for the rows' marks. */
export const sharedDetailsIpc: SharedDetailsSource = {
  nodes: async () => (await bridgeOrNone()?.sharingNodes()) ?? [],
  onChanged: (callback) => bridgeOrNone()?.onSharingChanged(callback) ?? none,
  onSent: hearSharedSends,
}

/** The preload bridge's sharing calls. */
export const sharedIpc: SharedBridge = {
  nodes: async () => ((await bridgeOrNone()?.sharingNodes()) ?? []).map((details) => details.node),
  open: async (node) => (await bridgeOrNone()?.sharingOpen(node)) ?? null,
  close: (node) => {
    void bridgeOrNone()?.sharingClose(node)
  },
  send: (node, update) => {
    void bridgeOrNone()?.sharingUpdate(node, update)
    for (const hear of sendHearers) hear(node)
  },
  presence: (node, bytes) => {
    void bridgeOrNone()?.sharingPresence(node, bytes)
  },
  onUpdate: (callback) => bridgeOrNone()?.onSharingUpdate(callback) ?? none,
  onPresence: (callback) => bridgeOrNone()?.onSharingPresence(callback) ?? none,
  onChanged: (callback) => bridgeOrNone()?.onSharingChanged(callback) ?? none,
}

/** What the Share and Join windows and Settings › Sharing ask of the sharing service. */
export interface ShareBridge {
  /** This person as sharing sees them, and the relay new nodes go through. */
  profile(): Promise<SharingProfile>
  setName(name: string): Promise<SharingResult>
  /** Sets the relay new nodes go through; '' goes back to the environment's. */
  setRelay(url: string): Promise<SharingResult>
  /** Every shared node this computer holds, with its members and invitations. */
  details(): Promise<SharedNodeDetails[]>
  /** Whether the relay new nodes go through answers now, asked before a node is first shared; `changed` follows when that changes. */
  reach(): Promise<SharingResult<{ online: boolean }>>
  /** The window no longer asks whether the relay answers. */
  unreach(): void
  share(node: string): Promise<SharingResult>
  /** A new invitation link: the answer is the one place the link is. */
  invite(node: string): Promise<SharingResult<{ link: string; invitation: SharedInvitation }>>
  cancelInvite(node: string, invitation: string): Promise<SharingResult>
  join(link: string): Promise<SharingResult>
  /** The requests to join that wait for their owners. */
  joins(): Promise<SharedJoin[]>
  dismissJoin(room: string): Promise<void>
  onChanged(callback: () => void): () => void
  /** An aleph://join link opened outside the app. */
  onJoinLink(callback: (link: string) => void): () => void
}

const OFF: SharingResult<never> = { ok: false, reason: 'off' }

/** The preload bridge's calls for the Share and Join windows. Outside Electron each answers as sharing off does. */
export const shareIpc: ShareBridge = {
  profile: async () => (await bridgeOrNone()?.sharingProfile()) ?? { ready: false, name: null, relay: null },
  setName: async (name) => (await bridgeOrNone()?.sharingSetName(name)) ?? OFF,
  setRelay: async (url) => (await bridgeOrNone()?.sharingSetRelay(url)) ?? OFF,
  details: async () => (await bridgeOrNone()?.sharingNodes()) ?? [],
  reach: async () => (await bridgeOrNone()?.sharingReach()) ?? OFF,
  unreach: () => {
    void bridgeOrNone()?.sharingUnreach()
  },
  share: async (node) => (await bridgeOrNone()?.sharingShare(node)) ?? OFF,
  invite: async (node) => (await bridgeOrNone()?.sharingInvite(node)) ?? OFF,
  cancelInvite: async (node, invitation) => (await bridgeOrNone()?.sharingCancelInvite(node, invitation)) ?? OFF,
  join: async (link) => (await bridgeOrNone()?.sharingJoin(link)) ?? OFF,
  joins: async () => (await bridgeOrNone()?.sharingJoins()) ?? [],
  dismissJoin: async (room) => {
    await bridgeOrNone()?.sharingDismissJoin(room)
  },
  onChanged: (callback) => bridgeOrNone()?.onSharingChanged(callback) ?? none,
  onJoinLink: (callback) => bridgeOrNone()?.onJoinLink(callback) ?? none,
}
