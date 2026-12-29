// Another person's published node as the reader's app holds and shows it
// (docs/plans/n5-remote-nodes.md). Every text of the author's has been cut to
// the limits of `remote-limits.ts` by the time it is in one of these shapes.

import type { PublicKeyHex } from './identity.js'

/** A node of another person's: the instance to ask first, the author's key and the node's id (D1). */
export interface RemoteReference {
  domain: string
  author: PublicKeyHex
  id: string
}

/** What a reference's node is at this moment. Only `shown` draws the node as it is now. */
export type RemoteState =
  | 'reading'
  | 'shown'
  | 'unreachable'
  | 'unpublished'
  | 'withheld'
  | 'left'
  | 'unchecked'
  | 'removed'
  | 'newer'
  | 'missing'
  | 'not-instance'
  | 'not-allowed'
  | 'too-large'
  | 'too-many-signers'

export interface RemoteAuthor {
  handle: string | null
  name: string | null
  domain: string
  /** The domain the author left for `domain`. */
  movedFrom?: string
}

/** One node as a row draws it. */
export interface RemoteRow {
  id: string
  content: string
  /** Set when `content` was cut to its limit. */
  cut?: true
  note: string | null
  /** Set when `note` was cut to its limit. */
  noteCut?: true
  task: 'todo' | 'done' | null
  tags: string[]
  /** The tags past those in `tags`. */
  moreTags: number
  icon: string | null
  /** The nodes under this one, and its properties. */
  rows: number
  fields: number
  /** Set on a row that can't be shown, such as one over the size a block may have. */
  state?: RemoteState
}

/** What a row that is a node knows about it. */
export interface RemoteHead {
  reference: RemoteReference
  state: RemoteState
  row: RemoteRow | null
  /** The node's current name, cleaned and cut. */
  name: string | null
  author: RemoteAuthor | null
  readAt: number | null
  /** When its author released the copy shown, as they signed it. */
  released?: string
  /** The date of an unpublishing or of a leaving. */
  since?: string
}

export interface RemoteField {
  name: string
  /** Each value is Org inline text. */
  values: string[]
}

/** What "Check for changes" found (`remote:check`). */
export interface RemoteCheck {
  /** What the row shows after the check. */
  head: RemoteHead
  /** `again` when the node was read a moment before, and `failed` when the row now draws a line saying why. */
  outcome: 'changed' | 'same' | 'again' | 'failed'
}

/** The properties of a node and the rows under it, as one ask answers them. */
export interface RemoteUnder {
  fields: RemoteField[]
  rows: RemoteRow[]
  total: number
  /** `answer` when the instance's answer was cut, and `kept` when the cache stopped keeping. */
  over: 'none' | 'answer' | 'kept'
}

/** Why a text didn't become a reference. */
export type RemoteFailure =
  | 'not-an-address'
  | 'unreachable'
  | 'not-instance'
  | 'no-name'
  | 'missing'
  | 'unpublished'
  | 'withheld'
  | 'left'
  | 'unchecked'
  | 'removed'
  | 'newer'
  | 'too-large'

export type RemoteResolved =
  /** `own` is the reader's block id when the node is one of their own that is live here (D21). */
  | { ok: true; reference: RemoteReference; name: string; own: string | null }
  | { ok: false; failure: RemoteFailure; domain: string | null; handle: string | null }

/** Whether reading is on, and each instance's yes or no. */
export interface RemoteView {
  on: boolean
  instances: Record<string, boolean>
}
