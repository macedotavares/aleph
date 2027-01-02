import type { LinkStanding } from './link-keep.js'
import type { DeviceRemoval, DeviceStatement, PublicKeyHex, SignatureHex, SignerProof } from './identity.js'
import type { ActsForRefusal, DigestHex, PublishGrant, SignedBlock, SignedProfile } from './published.js'

// What an instance and its callers say to each other. An **author** is the key blocks are
// published under, a person's own key or a shared node's. A **person** is a key that vouches
// for devices. For someone's own blocks the two are one key.

/** The version of the instance's protocol, which `/v1/instance` answers. */
export const INSTANCE_PROTOCOL = 1
/** The purpose a device's signature of a request to unpublish is made for. */
export const UNPUBLISH_PURPOSE = 'unpublish'
/** The purpose a device's signature of a claim of a name is made for. */
export const HANDLE_PURPOSE = 'handle'
/** The purpose a device's signature of a request to leave an instance is made for. */
export const RELEASE_PURPOSE = 'handle-release'
/** The purpose a device's signature of a node's release record is made for. */
export const NODE_RELEASE_PURPOSE = 'node-release'
/** The most names one author holds on an instance, former and released ones among them. */
export const MAX_NAMES_PER_AUTHOR = 5
/** The most blocks and requests to unpublish that one write carries. */
export const MAX_ITEMS_PER_WRITE = 1000
/** The most removals of devices one person holds on an instance. */
export const MAX_REMOVALS_PER_PERSON = 100

/** The body a request to unpublish signs: from `unpublished_at` on, this address holds nothing. */
export interface TombstoneBody {
  v: 1
  id: string
  author: PublicKeyHex
  unpublished_at: string // '2026-12-23T10:15:00Z'
}
/** A request to unpublish (a tombstone) as it travels, with the same proof a block carries. */
export interface SignedTombstone {
  tombstone: TombstoneBody
  sig: SignatureHex // by the signer's device, purpose 'unpublish'
  signer: SignerProof
  grant?: PublishGrant // present when the signer's person is not tombstone.author
}

/**
 * The body a release record signs: at `released_at`, the author gave readers of the node `id` and of the blocks under it
 * a new version. `number` is 1 for a node's first release and rises with each one until the node is unpublished.
 */
export interface NodeReleaseBody {
  v: 1
  id: string
  author: PublicKeyHex
  number: number
  /**
   * When the node was last released and announced to the people who follow its author: `released_at` for an announced
   * release, the time of the one before for a release made quietly, and absent while none was announced.
   */
  announced_at?: string
  released_at: string // '2026-12-23T10:15:00Z'
}
/** A release record as it travels, with the same proof a block carries. */
export interface SignedNodeRelease {
  record: NodeReleaseBody
  sig: SignatureHex // by the signer's device, purpose 'node-release'
  signer: SignerProof
  grant?: PublishGrant // present when the signer's person is not record.author
}

/** The body a claim of a name signs: `author` goes by `name` on the instance at `domain`. */
export interface HandleClaimBody {
  v: 1
  name: string
  domain: string
  author: PublicKeyHex
  claimed_at: string // '2026-12-23T10:15:00Z'
}
/** A claim of a name as it travels, with the same proof a block carries. */
export interface SignedHandleClaim {
  claim: HandleClaimBody
  sig: SignatureHex // by the signer's device, purpose 'handle'
  signer: SignerProof
  grant?: PublishGrant // present when the signer's person is not claim.author
}

/** The body a request to leave signs: `author` has left the instance at `domain`, and `moved_to` says where it went. */
export interface HandleReleaseBody {
  v: 1
  domain: string
  author: PublicKeyHex
  released_at: string // '2026-12-23T10:15:00Z'
  moved_to?: string
}
/** A request to leave as it travels. It carries no grant, because only a device of the author's own key may sign it. */
export interface SignedHandleRelease {
  release: HandleReleaseBody
  sig: SignatureHex // by a device of release.author, purpose 'handle-release'
  signer: SignerProof
}

/** Why the check of one of the instance's four signed documents refused. */
export type DocumentRefusal = 'malformed' | 'unknown-version' | ActsForRefusal | 'wrong-author'
/** The answer of such a check. `signer` is the person whose device signed, and `fingerprint` is the SHA-256 of the body's canonical JSON. */
export type DocumentCheck =
  | { ok: true; author: PublicKeyHex; signer: PublicKeyHex; device: PublicKeyHex; fingerprint: DigestHex }
  | { ok: false; reason: DocumentRefusal }

/** Every reason an instance refuses a request: the check's own under their names, then the instance's. */
export type InstanceErrorCode =
  | DocumentRefusal
  | 'address-mismatch'
  | 'wrong-domain'
  | 'ahead-of-clock'
  | 'not-registered'
  | 'registration-closed'
  | 'over-quota'
  | 'name-reserved'
  | 'too-many-names'
  | 'stale'
  | 'conflict'
  | 'name-taken'
  | 'withheld'
  | 'taken-down'
  | 'unpublished'
  | 'released'
  | 'not-found'
  | 'method-not-allowed'
  | 'unsupported-media-type'
  | 'too-large'
  | 'internal'
  | 'unavailable'
  // An inbox's own (`inbox-requests.ts`).
  | 'wrong-person'
  | 'barred'
  | 'inbox-full'
  | 'replayed'
  | 'expired'
  // The operator's own (`operator.ts`).
  | 'not-operator'
  | 'wrong-code'

/** What an instance says when it refuses, with the document that lets a reader verify why. */
export interface InstanceError {
  code: InstanceErrorCode
  /** One English sentence for a developer. An app shows its own words, chosen by `code`. */
  message: string
  /** Which document of a write of several was refused. */
  item?: { list: 'publish' | 'unpublish' | 'releases'; index: number } | { list: 'profile' }
  /** With `withheld`: the removal of the device that signed. */
  removal?: DeviceRemoval
  /** With `taken-down`: the takedown that covers the block. */
  takedown?: Takedown
  /** With `unpublished`: the request that unpublished the block. */
  tombstone?: SignedTombstone
  /** With `released`: the request by which the author left. */
  release?: SignedHandleRelease
  /** With `stale`, for a write of a link: where the instance stands in its room's answers. */
  link?: LinkStanding
}
/**
 * A node the instance's operator took down, and every node under it with it: nobody is served
 * them, and no later version of them is taken until the operator lets the node back.
 */
export interface Takedown {
  /** The id of the node that was taken down, which a node under it is refused with too. */
  node: string
  taken_down_at: string
  /** What the operator wrote to the author. Anyone can read it. */
  reason: string
}
/** What an operator took down of one author's, by the node's id. */
export interface TakedownListAnswer {
  takedowns: Takedown[]
}

/** The body of every answer that isn't a success. */
export interface ErrorAnswer {
  error: InstanceError
}

/** The limits an instance holds its callers to, which its operator sets. */
export interface InstanceLimits {
  block_bytes: number
  request_bytes: number
  blocks_per_author: number
  bytes_per_author: number
  names_per_author: number
  items_per_write: number
  removals_per_person: number
  /**
   * An inbox's three: the bytes of one invitation, and how many an inbox and a sender's key hold. An instance that has an
   * inbox tells all three. One from before the inbox tells none, and a client reads their absence as "no inbox here".
   */
  invitation_bytes?: number
  invitations_per_inbox?: number
  invitations_per_sender?: number
}
/** What `/v1/instance` answers: the protocol, the instance's domain, who may take a name, its limits and where its source is. */
export interface InstanceInfo {
  protocol: 1
  domain: string
  registration: 'open' | 'listed'
  limits: InstanceLimits
  source: string
}

/** A write: the blocks to publish, the requests to unpublish, the release records and the author's card, stored together or not at all. */
export interface WriteBlocksBody {
  publish?: SignedBlock[]
  unpublish?: SignedTombstone[]
  releases?: SignedNodeRelease[]
  profile?: SignedProfile
}
/** What became of one published block: stored as new, its proof replaced by another device's, or already held. */
export type PublishResult = 'stored' | 'resigned' | 'unchanged'
/** What became of one request to unpublish. */
export type UnpublishResult = 'unpublished' | 'unchanged'
/** What became of a release record, in a published block's words. */
export type NodeReleaseResult = PublishResult
/** What became of the card. */
export type ProfileResult = 'stored' | 'resigned' | 'unchanged'
/** The answer of a write, with one result for each item in the request's order. */
export interface WriteBlocksAnswer {
  published: PublishResult[]
  unpublished: UnpublishResult[]
  /** Present when the write carried release records. */
  released?: NodeReleaseResult[]
  profile?: ProfileResult
}

/** One published block in an author's list, without its body. */
export interface BlockSummary {
  id: string
  fingerprint: DigestHex
  published_at: string
  /** The held body's own edited time, so a client can rebuild that body without fetching it. */
  updated_at: string
  signer: PublicKeyHex
  device: PublicKeyHex
  /** Present when the device that signed was removed, so the block isn't served. */
  withheld?: true
  /** Present when the operator took the block down, so it isn't served: the id of the node it went with. */
  taken_down?: string
}
/** A page of an author's blocks, in the order of their ids. `more` is the last id when there are more. */
export interface BlockListAnswer {
  blocks: BlockSummary[]
  more?: string
}
/** The latest release of one node in an author's list: its record's body, without its version and author, and who signed it. */
export interface NodeReleaseSummary {
  id: string
  number: number
  announced_at?: string
  released_at: string
  fingerprint: DigestHex
  signer: PublicKeyHex
  device: PublicKeyHex
  /** Present when the device that signed was removed, so the record isn't served. */
  withheld?: true
}
/** A page of the latest release of each of an author's nodes, in the order of their ids. `more` is the last id when there are more. */
export interface NodeReleaseListAnswer {
  releases: NodeReleaseSummary[]
  more?: string
}
/** A block and the published blocks under it. `truncated` says that the limit cut the answer short. */
export interface TreeAnswer {
  blocks: SignedBlock[]
  truncated: boolean
}

/** The answer of a claim of a name. */
export interface ClaimAnswer {
  result: 'claimed' | 'renamed' | 'unchanged'
  name: string
  author: PublicKeyHex
}
/** Who a name resolves to. `current` is the author's name today, which differs from `name` when `name` is a former one. */
export interface HandleAnswer {
  name: string
  domain: string
  author: PublicKeyHex
  current: string
  claim: SignedHandleClaim
  profile?: SignedProfile
}
/** What an instance holds about one author. */
export interface AuthorAnswer {
  author: PublicKeyHex
  blocks: number
  name?: string
  former_names?: string[]
  claim?: SignedHandleClaim
  release?: SignedHandleRelease
  profile?: SignedProfile
}
/** The answer of a request to leave. */
export interface ReleaseAnswer {
  result: 'released' | 'unchanged'
  blocks_removed: number
}
/** The device statements an instance has seen for a person, and the removals it holds. */
export interface DevicesAnswer {
  person: PublicKeyHex
  statements: DeviceStatement[]
  removals: DeviceRemoval[]
}
/** The answer of an uploaded removal. */
export interface RemovalAnswer {
  result: 'stored' | 'unchanged'
}
/** What `/.well-known/aleph.json` answers: the key of the name asked for, or no name. */
export interface WellKnownAnswer {
  names: Record<string, PublicKeyHex>
}
