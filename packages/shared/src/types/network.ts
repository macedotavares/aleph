// The network as the window sees it (docs/plans/network.md): the people a
// person shares with, the nodes that wait in Requests, and the one call the
// Share window and Network make of the main process.

import type { PublicKeyHex } from './identity.js'

/** What a member may do: change the node (`edit`), or follow it and read it (`view`). */
export type MemberRole = 'edit' | 'view'

/** Someone on an instance: their key, and what they are called there. `known`: this person shared with them or accepted a node of theirs before. */
export interface NetworkPerson {
  person: PublicKeyHex
  name: string | null
  handle: string | null
  domain: string | null
  known: boolean
  following: boolean
  /** Nothing they share arrives, and they aren't told. */
  blocked: boolean
}

/** A node someone new shared with this person, which waits for their word. */
export interface NetworkRequest {
  room: PublicKeyHex
  node: string
  title: string
  role: MemberRole
  from: NetworkPerson
}

/** Who gets in beside the people named: nobody, whoever has the link, or everyone. */
export type NodeAudience = 'people' | 'link-view' | 'link-edit' | 'everyone'

/** What a window asks of the network. */
export type NetworkAction =
  | { do: 'find'; typed: string }
  | { do: 'share'; node: string; person: PublicKeyHex; role: MemberRole }
  | { do: 'role'; node: string; person: PublicKeyHex; role: MemberRole }
  | { do: 'remove'; node: string; person: PublicKeyHex; reset: boolean }
  | { do: 'stop'; node: string }
  | { do: 'link'; node: string }
  /** Whoever reads by the link gets the node as it reads now. */
  | { do: 'release'; node: string }
  | { do: 'audience'; node: string; audience: NodeAudience; keep: boolean }
  | { do: 'follow'; person: PublicKeyHex; on: boolean }
  | { do: 'public'; person: PublicKeyHex }
  | { do: 'seen'; person: PublicKeyHex; node: string; at: string }
  | { do: 'accept'; room: PublicKeyHex }
  | { do: 'decline'; room: PublicKeyHex }
  | { do: 'block'; room: PublicKeyHex }
  | { do: 'unblock'; person: PublicKeyHex }
  | { do: 'leave'; node: string }
  | { do: 'forget'; node: string }
  /** At `position` among the rows of `under`, or else last. */
  | { do: 'place'; node: string; under: string; position?: string }
  | { do: 'copy'; node: string; under: string }
  /** The nodes inside it that don't go with it: a row that lives elsewhere, as one with a tag does. */
  | { do: 'apart'; node: string }

export type NetworkFailure = 'bad-handle' | 'nobody' | 'yourself' | 'unreachable' | 'off' | 'no-account' | 'not-found' | 'not-owner' | 'failed'

/** The nodes in a shared node that some of its people don't have: how many, and the names of the ones this computer holds. */
export interface NodesApart {
  count: number
  labels: string[]
}

/** The answer of a call: the person a handle names, or that it was done. */
export type NetworkAnswer =
  | { ok: true; person?: NetworkPerson; node?: string; link?: string; nodes?: PublicNode[]; apart?: NodesApart }
  | { ok: false; reason: NetworkFailure }

/** A node someone made public, as Following lists it: when readers last got something of it, and what this person makes of that. */
export interface PublicNode {
  reference: { domain: string; author: PublicKeyHex; id: string }
  at: string
  mark: 'new' | 'updated' | null
}
