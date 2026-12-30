// The window's one store of what the main process says of sharing
// (docs/plans/shared-node.md, step 8): the shared nodes this computer holds a
// document of, with their members, their relays and the changes that wait,
// and the requests to join that wait for their owners. Every reader takes
// them from here: the rows' marks and the read model (`hooks/useSharedNode.ts`),
// the window's copies (`services/shared-replica.ts`), the Share and Join
// windows, the landing of a node joined and the state Share… is offered by.
//
// The window asks for none of it. The main process sends the whole state at
// each change, and a window that loads the last one it sent, unless that
// showed nothing (`electron/main/sharing-ipc.ts`). So a window in a workspace
// that shares nothing and asks to join nothing hears nothing and holds the
// empty state from its start, with no call. The window follows from its
// start (`followSharing`, called by `main.tsx` as the page's script runs),
// so the state sent once the page is parsed finds a listener, and arrives
// before the answer to anything the window asks, the workspace's status
// among them: what the window draws of the workspace holds it already.

import type { MemberRole, NetworkPerson, NetworkRequest, SharedEnding, SharedJoin, SharedNodeDetails, SharingState } from '@aleph/shared'
import { sharingIpc, type SharingSource } from '../lib/shared-ipc.js'

const NOTHING_SHARED: ReadonlyMap<string, MemberRole> = new Map()
const NOTHING: SharingState = { nodes: [], joins: [], requests: [], people: [], ended: [] }

/** `was` while it names `nodes` with their roles, else a new map of them. */
function sameOrNew(was: ReadonlyMap<string, MemberRole>, nodes: ReadonlyArray<{ node: string; role: MemberRole }>): ReadonlyMap<string, MemberRole> {
  if (nodes.length === was.size && nodes.every(({ node, role }) => was.get(node) === role)) return was
  return nodes.length === 0 ? NOTHING_SHARED : new Map(nodes.map(({ node, role }) => [node, role]))
}

/** What the main process last said of sharing in this window. */
export class SharedNodesStore {
  private details = new Map<string, SharedNodeDetails>()
  private state: SharingState = NOTHING
  private held: ReadonlyMap<string, MemberRole> = NOTHING_SHARED
  private live: ReadonlyMap<string, MemberRole> = NOTHING_SHARED
  private copies = new Map<string, SharedEnding>()
  private readonly listeners = new Set<() => void>()
  private version = 0

  /** Follows `source` from now on, from nothing held. Returns the way to stop. */
  follow(source: SharingSource): () => void {
    this.forget()
    return source.onChanged((state) => {
      this.take(state)
    })
  }

  /** The main process's word: the whole state, which replaces the one held. */
  take(state: SharingState): void {
    this.state = state
    this.details = new Map(state.nodes.map((node) => [node.node, node]))
    this.copies = new Map(state.ended.map((ended) => [ended.node, ended]))
    this.live = sameOrNew(this.live, state.nodes)
    // A copy of a node no longer shared with this person is read as one they can view: its rows take no change.
    this.held = sameOrNew(this.held, [...state.nodes, ...state.ended.map(({ node }) => ({ node, role: 'view' as const }))])
    this.emit()
  }

  private forget(): void {
    this.state = NOTHING
    this.details = new Map()
    this.copies = new Map()
    this.held = NOTHING_SHARED
    this.live = NOTHING_SHARED
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * The shared nodes by block id, each with what this person may do in it, and the copies they keep of nodes no longer
   * shared with them, which they can view: the same map until one is shared or let go, or that changes.
   */
  readonly roles = (): ReadonlyMap<string, MemberRole> => this.held

  /** The shared nodes this computer holds a document of, without the copies: what a window opens a copy of the document for. */
  readonly liveRoles = (): ReadonlyMap<string, MemberRole> => this.live

  /** The copy this person keeps of `node`, which is no longer shared with them; undefined for any other node. */
  endedOf(node: string): SharedEnding | undefined {
    return this.copies.get(node)
  }

  /** Moves with every state the main process sends. */
  readonly changes = (): number => this.version

  /** What the main process says of node `node`; undefined for a node not shared. */
  detailsOf(node: string): SharedNodeDetails | undefined {
    return this.details.get(node)
  }

  /** The shared nodes this computer holds a document of. */
  nodes(): readonly SharedNodeDetails[] {
    return this.state.nodes
  }

  /** The requests to join that wait for their owners, and those that ended unanswered. */
  joins(): readonly SharedJoin[] {
    return this.state.joins
  }

  /** The nodes shared with this person by name that they haven't opened. */
  requests(): readonly NetworkRequest[] {
    return this.state.requests
  }

  /** The people this person shares with, and those they blocked. */
  people(): readonly NetworkPerson[] {
    return this.state.people
  }

  private emit(): void {
    this.version++
    for (const listener of [...this.listeners]) listener()
  }
}

let windowStore: SharedNodesStore | null = null
let stopFollowing: (() => void) | null = null

/**
 * The window follows what the main process says of sharing, from nothing held: once, at its start, before the page's
 * load, when the main process sends the state it holds. Again where the bridge was swapped (a test's stand-in).
 */
export function followSharing(source: SharingSource = sharingIpc): SharedNodesStore {
  const store = windowStore ?? new SharedNodesStore()
  windowStore = store
  stopFollowing?.()
  stopFollowing = store.follow(source)
  return store
}

/** This window's store, which follows the main process from its first use where the window's start didn't (`followSharing`). */
export function windowSharedNodes(): SharedNodesStore {
  return windowStore ?? followSharing()
}
