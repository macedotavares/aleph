// Publishing from the desktop (N4, docs/plans/n4-publish.md §4.2): what the
// main process and the window say to each other about an account on an
// instance, the nodes published there, and what a call would send.

import type { PublicKeyHex } from './identity.js'
import type { InstanceErrorCode, InstanceLimits } from './instance.js'

/** The instance the set-up fills in, unless `ALEPH_INSTANCE` names another (D16). */
export const DEFAULT_INSTANCE = 'pub.alephweb.org'
/** How long, in milliseconds, one unit of reading or signing works before it gives its turn back. */
export const PUBLISH_UNIT_MS = 20
/** The rows of Settings' list of published nodes read at a time. */
export const PUBLISHED_PAGE = 20

/** Why a publishing call failed: the app's own reasons, then every reason an instance gives. */
export type PublishFailure =
  | 'off'
  | 'no-workspace'
  | 'no-identity'
  | 'locked'
  | 'sheet-unconfirmed'
  | 'removed-here'
  | 'no-account'
  | 'not-publishable'
  | 'not-published'
  | 'busy'
  | 'cancelled'
  | 'changed-while-reading'
  | 'bad-address'
  | 'not-an-instance'
  | 'newer-protocol'
  | 'unreachable'
  | 'bad-answer'
  | InstanceErrorCode

/**
 * The answer of every publishing channel. A refusal is a result with a reason and never a
 * thrown error, with the instance's domain, the node's title and the limit where the window's
 * words name them. `partial` marks a publish of several writes that stopped after the instance
 * stored part of it, which couldn't be taken back: the window then says so in place of
 * "Nothing was published".
 */
export type PublishingResult<T = null> =
  | { ok: true; value: T }
  | { ok: false; reason: PublishFailure; domain?: string; title?: string; limit?: number; partial?: true }

/** A handle this person holds on an instance. */
export interface PublishAccount {
  domain: string
  handle: string
  author: PublicKeyHex
  registration: 'open' | 'listed'
}
/** Whether a published node's public copy matches the notes. `unknown` is a node not read yet, and `taken-down` one the instance's operator took down, which nobody can open there. */
export type RootState = 'in-step' | 'changed' | 'unknown' | 'taken-down'
/** What an instance's operator took down of this person's, as its author is told. */
export interface TakenDown {
  domain: string
  /** In Unix milliseconds. */
  at: number | null
  reason: string
}
/** Why a node that is still public is no longer marked in the notes (D14). */
export type LeftState = 'in-trash' | 'gone' | 'unmarked'
/** How far a publishing call has got, for the dialog's bar. */
export interface PublishProgress {
  root: string
  phase: 'reading' | 'signing' | 'sending'
  done: number
  total: number
}

/** What the window knows about publishing, as the main process last said it. */
export interface PublishedView {
  /** Whether this build has publishing (D16). */
  on: boolean
  defaultInstance: string
  /** One in N4's set-up. It is a list, so that a second instance needs no new shape. */
  accounts: PublishAccount[]
  /** The display name on the latest card. */
  name: string | null
  /** The published nodes whose notes differ from the public copy. */
  changed: string[]
  /** The published nodes the instance's operator took down. */
  takenDown: string[]
  /** How many nodes are still public although their mark is gone (D14). */
  left: number
  progress: PublishProgress | null
  /** The instances this person looks after, by their domains (docs/plans/operator.md). */
  operates: string[]
}

/** What an instance answered when the set-up looked at it: `held` is the handle this person already has there. */
export interface InstanceLook {
  domain: string
  registration: 'open' | 'listed'
  held: string | null
  limits: InstanceLimits
}

/** What the Publish dialog shows before anything goes public. */
export interface PublishPlan {
  root: string
  title: string
  state: 'new' | RootState
  /** The takedown that covers the node, public here or not; null with none. */
  takenDown: TakenDown | null
  account: PublishAccount | null
  /** `https://pub.alephweb.org/@ana/<id>`, once there is an account. */
  address: string | null
  /** The node and every node under it. */
  nodes: number
  /** Those not public yet. */
  fresh: number
  /** Those public in another version. */
  changed: number
  /** Those public and no longer under the node. */
  gone: number
  /**
   * How many of `changed` differ only because a node they mention went public since, or stopped being public, and
   * those nodes: how many, and the first three names, each cut at 24 characters.
   */
  byMention: { rows: number; opened: { count: number; labels: string[] }; closed: { count: number; labels: string[] } }
  /** The links and values that travel as text: the first three labels, each cut at 24 characters. */
  mentions: { count: number; labels: string[] }
  /** The links to files that travel as their labels, the files staying on the computer: the first three labels, each cut at 24 characters. */
  files: { count: number; labels: string[] }
  /** The shared nodes under it, which stay with the people they're shared with: the first three names, each cut at 24 characters. */
  apart: { count: number; labels: string[] }
  /** A published node this one sits under. */
  within: { root: string; title: string } | null
  publishedAt: number | null
  /** Whether the instance answered. */
  reachable: boolean
}

/** What unpublishing a node would take down, and how many of its nodes another published node keeps public. */
export interface UnpublishPlan {
  root: string
  title: string
  nodes: number
  kept: number
  keptBy: string | null
  /** The instance whose operator took the node down already, or null. */
  takenDownBy: string | null
}
/** One row of Settings' list of published nodes. */
export interface PublishedEntry {
  root: string
  title: string
  domain: string
  address: string | null
  state: RootState | LeftState
  /** Whether the instance's operator took it down, which a node that left the notes can be too. */
  takenDown: boolean
  publishedAt: number | null
}
/** A page of Settings' list, with how many rows the whole list has. */
export interface PublishedList {
  entries: PublishedEntry[]
  total: number
}

/** What removing a computer would do to what that computer published (§4.9). */
export interface ResignPlan {
  device: PublicKeyHex
  /** What that computer signed, on every instance the person uses. */
  signed: number
  /** Those equal to the workspace, which this computer signs again. */
  matching: number
  /** Those that differ from the workspace, with the first three titles. */
  changed: { count: number; titles: string[] }
  /** Those that aren't in this workspace. */
  elsewhere: number
  /** Whether that computer signed the display name's card. */
  card: boolean
  /** The domains that didn't answer. */
  unreachable: string[]
}
/** What the person chose for the blocks that can't be signed again as they stand. */
export interface ResignChoice {
  changed: 'publish-mine' | 'unpublish'
  elsewhere: 'leave' | 'unpublish'
}
/** How many blocks a removal signed again, published, unpublished and left. */
export interface ResignOutcome {
  resigned: number
  published: number
  unpublished: number
  left: number
}
