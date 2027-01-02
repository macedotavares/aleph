// The network as a window sees it (docs/plans/network.md): the people a person
// shares with, the nodes that wait for their word, and the one call the Share
// window and Network make of the main process for them (`sharing:network`).

import type { BlockKind } from './block.js'
import type { PublicKeyHex } from './identity.js'
import type { LinkSetting, MemberRole, SharedEnding, SharedJoin, SharedNodeDetails, SharingFailure } from './shared-node.js'

/** Someone this person shares with: their key, and what they are called on their instance. */
export interface NetworkPerson {
  person: PublicKeyHex
  /** The name on their profile card, null for someone who gave none. */
  name: string | null
  /** Their handle on `domain`, null while no instance answered for their key. Both are null, or neither is. */
  handle: string | null
  domain: string | null
  /** This person shared with them, or accepted a node of theirs. */
  known: boolean
  /** Nothing they share arrives, and they aren't told. */
  blocked: boolean
}

/**
 * A node someone shared with this person that isn't open here yet, as the invitation in their
 * inbox says it (`inbox.ts`). One from someone they don't know waits in Requests for their word.
 * One from someone they know (`from.known`) needs none, and is listed with what is shared with them.
 */
export interface NetworkRequest {
  /** The node's key: the room. */
  room: PublicKeyHex
  /** The node's block id. */
  node: string
  /** The node's name as plain text, '' for an unnamed one. */
  title: string
  /** The sender sealed a longer title, and `title` is its first 200 characters. */
  cut?: true
  role: MemberRole
  from: NetworkPerson
}

/** A node placed inside another that lives elsewhere, so it isn't shared with the one it stands in (docs/plans/network.md, rule 9). */
export interface NodeInside {
  id: string
  content: string
  kind: BlockKind | null
  /** The shared node that holds it: itself where it is shared on its own, null where it isn't shared. */
  sharedNode: string | null
  /** The person could share it on its own: false for a tag or a property. */
  shareable: boolean
}

/** What a window asks of the network. */
export type NetworkAction =
  /** Who the exact handle `typed` names: `@bob` on this person's instance, or `@bob@domain` on any other. */
  | { do: 'find'; typed: string }
  /** Shares `node` with someone `find` answered, and first shares the node itself when it isn't yet. */
  | { do: 'share'; node: string; person: PublicKeyHex; role: MemberRole }
  /** Changes what someone in `node` may do, for its owner. */
  | { do: 'role'; node: string; person: PublicKeyHex; role: MemberRole }
  /** Takes someone out of `node`, for its owner. They keep a copy of their own, and later changes stop reaching them. With `reset`, the node's link is reset too, so the one they may have kept opens nothing. */
  | { do: 'remove'; node: string; person: PublicKeyHex; reset?: true }
  /**
   * Who can open `node` by its link, for its owner, who first shares it where it isn't yet. `keep` names those who came
   * by the link and stay in the node; everyone else who came by it leaves. With `reset` the node gets a new link, and
   * the one before opens nothing.
   */
  | { do: 'link'; node: string; to: LinkSetting; keep: PublicKeyHex[]; reset?: true }
  /** Gives whoever reads `node` by its link the node as it is now, for its owner. */
  | { do: 'release'; node: string }
  /** The link of `node`, for its owner: it is in the answer and nowhere else. */
  | { do: 'copy-link'; node: string }
  /**
   * Opens the node that `link`, a private link, is for: goes to one that is here, joins one its link lets people edit,
   * and answers why for any other. With `here` only a node that is here already is answered, and nobody is asked.
   */
  | { do: 'open-link'; link: string; here?: true }
  /** Leaves `node`, for a member who isn't its owner. They keep a copy of their own where they placed it or wrote in it. */
  | { do: 'leave'; node: string }
  /** The notice that `node` is no longer shared with this person was answered: it is told no more. */
  | { do: 'told'; node: string }
  /**
   * Stops sharing `node`, for its owner: everyone else keeps a copy of their own, and the node is the owner's alone
   * again. With `trash`, the node goes to the Trash in the same write: the owner's delete of a node they share
   * (docs/plans/network.md, rule 20). With `hold`, the window shows its Undo notice: the others are told only once
   * the window says the notice closed (`release-stop`), or the notice's time is long past, and an Undo meanwhile takes
   * the stop back (`take-back-stop`).
   */
  | { do: 'stop'; node: string; trash?: true; hold?: true }
  /** The Undo notice of a held stop of `node` closed: the stop goes to the others now. */
  | { do: 'release-stop'; node: string }
  /** Undo inside the notice of a held stop of `node`: nobody was told, and the node is shared again in its own room. */
  | { do: 'take-back-stop'; node: string }
  /** The word on a node that waits, by its room and who shared it. The sender hears nothing of a no. */
  | { do: 'accept' | 'decline' | 'block'; room: PublicKeyHex; from: PublicKeyHex }
  | { do: 'unblock'; person: PublicKeyHex }
  /** A window opened Network: this person's inbox is read now, where the last read is older than a moment. */
  | { do: 'look' }

/** Why a call was refused, beside what sharing itself refuses for. */
export type NetworkFailure =
  /** What was typed is no handle. */
  | 'bad-handle'
  /** The instance answered, and nobody has that handle. */
  | 'nobody'
  /** The handle is this person's own. */
  | 'yourself'
  /** The handle's instance didn't answer. */
  | 'instance-away'
  /** This person's own instance, which serves their links, didn't answer. */
  | 'own-instance-away'
  /** This person holds no handle on their instance, which the address of a link names. */
  | 'no-handle'
  /** The link opens nothing: its node is for named people, or is no longer shared. An instance answers both alike. */
  | 'link-nothing'
  /** The link is for reading, which a browser does. */
  | 'link-views'
  /** The link was made new since, and this is the one before. */
  | 'link-reset'
  /** Whoever runs the instance took the node down. */
  | 'link-taken-down'
  /** The instance answered with less than this Aleph has seen of the node's link. */
  | 'link-older'
  /** What the instance answered isn't what the node's owner signed. */
  | 'link-refused'
  /** The relay lets nobody in by the link now, or not this person: they were taken out, or left, since they came by it. */
  | 'link-ended'
  /** Who can open the node changed between the instance's answer and the join. */
  | 'link-changed'
  /** The node takes no more people. */
  | 'link-full'
  /** The person goes by no handle on any instance, so they have no inbox to be told in. */
  | SharingFailure

/** This person's own instance, whose last answer held no inbox this Aleph can read: it was out of reach, or it speaks a later protocol (`newer`), which takes a newer Aleph. */
export interface InboxAway {
  domain: string
  newer: boolean
}

/**
 * A call's answer: the person a handle names, the node that was accepted, or that it was done. A leave answers with
 * `copy`, the id of the copy this person keeps, null where nothing was kept. A look answers with `inboxAway` while
 * this person's inbox can't be read. A link that was opened answers with the node, or with `joining`, the room of one
 * that is still on its way. One that wasn't says in `from` whose link it is, once their instance named them, and in
 * `invited` the room of an invitation to that node that waits for this person's word.
 */
export type NetworkAnswer =
  | { ok: true; person?: NetworkPerson; node?: string; copy?: string | null; inboxAway?: InboxAway; link?: string; joining?: PublicKeyHex }
  | { ok: false; reason: NetworkFailure; from?: NetworkPerson; invited?: PublicKeyHex }

/**
 * What the sharing service tells every window, whole, each time it changes:
 * the shared nodes this computer holds a document of, the requests to join
 * that wait for their owners, the nodes shared with this person that wait for
 * them, the people they know or blocked, and the notices of nodes no longer
 * shared with them. A window keeps the last one it was
 * sent and asks for none of it. In a workspace where all of it is empty, no
 * window is sent one.
 */
export interface SharingState {
  nodes: SharedNodeDetails[]
  joins: SharedJoin[]
  requests: NetworkRequest[]
  people: NetworkPerson[]
  /** The notices of nodes no longer shared with this person, each held until they answer it. */
  ended: SharedEnding[]
}
