// What the person who runs an instance and the instance say to each other
// (docs/plans/operator.md; docs/formats/instance-api.md, The operator): the claim that makes
// someone the operator, the orders they give, and what an order answers. Both documents are
// requests, as those about an inbox are: an instance answers each once and keeps neither.

import type { PublicKeyHex, SignatureHex, SignerProof } from './identity.js'

/** The purpose a device signs a claim of an instance under. */
export const OPERATOR_CLAIM_PURPOSE = 'operator-claim'
/** The purpose a device signs an order to an instance under. */
export const OPERATOR_ORDER_PURPOSE = 'operator-order'

/** Who may do a thing on an instance: the keys its operator listed, or anyone. */
export type Admission = 'listed' | 'open'

/** What the operator sets while the instance runs. */
export interface InstanceRules {
  /** Who may take a first handle. */
  handles: Admission
  /** Who may open a room on the relay, which is what sharing a node takes. Whoever holds a handle may under `listed` too. */
  rooms: Admission
  /** How many addresses one author's published nodes may use. */
  blocks_per_author: number
  /** How many bytes the instance stores for one author. */
  bytes_per_author: number
  /** How many nodes one person may share through the relay. */
  rooms_per_person: number
}
export type RuleName = keyof InstanceRules

/** The lists of keys the operator keeps: who may take a handle, who may open rooms, and who may leave no invitation here. */
export type KeyList = 'handles' | 'rooms' | 'barred'

/** One order. Each changes one thing, so that two of the operator's computers can't undo each other's work. */
export type OperatorOrder =
  | { do: 'read' }
  | { do: 'set'; rule: RuleName; value: Admission | number }
  | { do: 'list' | 'unlist'; list: KeyList; subject: PublicKeyHex }
  /** Lets go of a handle whose holder has nothing published, so that someone else may take it. */
  | { do: 'free-name'; name: string }

/** The body a claim of an instance signs: `person` runs the instance at `domain`, whose log printed `code`. */
export interface OperatorClaimBody {
  v: 1
  domain: string
  person: PublicKeyHex
  /** 32 lowercase hex characters. */
  code: string
  asked_at: string // '2027-01-02T10:15:00Z'
  nonce: string
}
/** A claim of an instance as it travels. Only a device of `operator_claim.person` may sign it. */
export interface OperatorClaimRequest {
  operator_claim: OperatorClaimBody
  sig: SignatureHex // by a device of operator_claim.person, purpose 'operator-claim'
  signer: SignerProof
}

/** The body an order signs: `person`, who runs the instance at `domain`, orders `order`. */
export interface OperatorOrderBody {
  v: 1
  domain: string
  person: PublicKeyHex
  order: OperatorOrder
  asked_at: string
  nonce: string
}
/** An order as it travels. Only a device of `operator_order.person` may sign it. */
export interface OperatorOrderRequest {
  operator_order: OperatorOrderBody
  sig: SignatureHex // by a device of operator_order.person, purpose 'operator-order'
  signer: SignerProof
}

/** A key on one of the operator's lists, with the handle it holds here, if any. */
export interface ListedKey {
  subject: PublicKeyHex
  added_at: string
  name?: string
}

/** What a claim and every order answer: the rules and the lists as they now stand. */
export interface OperatorAnswer {
  rules: InstanceRules
  lists: Record<KeyList, ListedKey[]>
}
