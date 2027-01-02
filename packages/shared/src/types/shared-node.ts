import type { RelayApart } from '../relay-protocol.js'
import type { PublicKeyHex, SignatureHex, SignerProof, Statement } from './identity.js'
import type { ChangeRefusal, DigestHex, SignedProfile } from './published.js'
import type { TagColorName } from './tag-color.js'

// A shared node (docs/plans/shared-node.md): a node and everything under it,
// in the outlines of the people it is shared with, merged by one Loro
// document that a relay carries in sealed records. A node's **key** is a key
// pair of its own, made when it is first shared; its public half is the
// **room**'s name (D22). The **owner** is the person who shared it, and only
// the owner's Aleph holds the node's key, so only the owner invites and
// removes (D23). The key reaches the owner's other computers, and comes back
// with the recovery sheet, in owner wraps, which a relay keeps beside the
// room's control log and hands to the owner's devices alone. The room's
// documents below are what the relay numbers and every member checks (D24 to
// D29).

/** The purpose of the room's first document, which the node's key signs. */
export const ROOM_OPEN_PURPOSE = 'room-open'
/** The purpose of the statement in which the node's key makes a person a member. */
export const MEMBER_GRANT_PURPOSE = 'member-grant'
/** The purpose of the statement in which the node's key takes a membership back. */
export const MEMBER_REMOVAL_PURPOSE = 'member-removal'
/** The purpose a member's device signs under to leave a room. */
export const MEMBER_LEAVE_PURPOSE = 'member-leave'
/** The purpose a member's device signs under to say its person took the node they were named in. */
export const MEMBER_ACCEPT_PURPOSE = 'member-accept'
/** The purpose of the statement in which the node's key starts a new content key. */
export const EPOCH_PURPOSE = 'epoch'
/** The purpose of the statement in which the node's key says who can open the node beside its members. */
export const NODE_AUDIENCE_PURPOSE = 'node-audience'
/** The purpose a device signs a wrap of the content key under. */
export const WRAP_PURPOSE = 'wrap'
/** The purpose a device signs a request to join under. */
export const JOIN_REQUEST_PURPOSE = 'join-request'
/** The purpose of the statement in which the node's key turns away a request its invitation can't take. */
export const JOIN_ANSWER_PURPOSE = 'join-answer'

/** The purpose of the statement in which the node's key wraps itself for its owner's person key or one of the owner's computers. */
export const OWNER_WRAP_PURPOSE = 'owner-wrap'

/** What a member may do: change the node (`edit`), or follow it and read it (`view`). */
export type MemberRole = 'edit' | 'view'

/**
 * What every statement of the node's key in a room's log carries beside a
 * statement's fields: `seq`, the number the node's key gave it
 * (docs/formats/shared-node.md, The numbers of the node's key). The room's
 * open is 0 and every later statement takes a number above those its signer
 * knows. Of two statements about one person the higher number holds, so
 * `issued_at` orders nothing.
 */
export interface Numbered {
  seq: number
}

/**
 * The first document in a room. The node's key (`issuer`, the room's name)
 * signs it, so a room proves itself. It names the node's block and its owner,
 * who is a member with `edit` from it on. The content key's first epoch is 0,
 * and its number is 0.
 */
export interface RoomOpen extends Statement<'room-open'>, Numbered {
  /** The shared node's block id. */
  node: string
}

/**
 * The node's key (`issuer`) makes the person `subject` a member who may `role`. A grant that changes what a member may
 * do names the grant it replaces in `changes`, a number below its own `seq`; one that adds someone carries none. A
 * leave of a grant gives up every grant that names it through `changes`, at any depth (`rosterOf`).
 */
export interface MemberGrant extends Statement<'member-grant'>, Numbered {
  role: MemberRole
  changes?: number
}

/**
 * The node's key (`issuer`) takes the membership of the person `subject` back.
 * Of a grant and a removal for one person, the higher `seq` holds, and at one
 * number the removal does (D24).
 */
export type MemberRemoval = Statement<'member-removal'> & Numbered

/**
 * The node's key starts epoch `epoch`, with a new content key that its owner's
 * Aleph wraps for everyone who remains (D27). A record sealed under an older
 * epoch that the relay numbers after this document is refused by every member.
 */
export interface EpochDoc {
  v: 1
  purpose: 'epoch'
  /** The node's key: the room's name. */
  issuer: PublicKeyHex
  /** The number the node's key gave this statement, from 1. */
  seq: number
  /** From 1: the room's open is epoch 0. */
  epoch: number
  issued_at: string // '2026-12-23T10:15:00Z'
  sig: SignatureHex // by the node's key
}

/**
 * Who can open a node beside its members, narrowest first: nobody, whoever has the link, to read its last release or
 * to edit it live, or everyone, who read its public page.
 */
export const NODE_AUDIENCES = ['people', 'link-view', 'link-edit', 'everyone'] as const
export type NodeAudience = (typeof NODE_AUDIENCES)[number]

/** A node's private link as the room's documents name it: its number, from 1 and raised by each reset, and the public half of the key pair its secret gives. */
export interface NodeLink {
  number: number
  public: PublicKeyHex
}

/**
 * The node's key says who can open the node beside its members (docs/plans/network.md, rule 4), so that everyone in
 * it knows. Audiences stand in one line: each takes a `turn` above the one it comes `after`, 0 for the first, and the
 * relay takes the next one alone, so a computer that was behind can't undo what another said. The highest turn holds.
 * Each begins an opening, named by its turn, and ends the one before.
 */
export interface NodeAudienceDoc {
  v: 1
  purpose: 'node-audience'
  /** The node's key: the room's name. */
  issuer: PublicKeyHex
  /** The number the node's key gave this statement, from 1. */
  seq: number
  turn: number
  /** The turn of the audience that held when this one was signed, 0 for none. */
  after: number
  audience: NodeAudience
  /** The people who came by a link of an earlier opening and stay, in the order of their keys. */
  keeps: PublicKeyHex[]
  /**
   * The instance that serves the public page, there exactly when `audience` is `everyone`. The handle the page's
   * address carries is left out: the log is kept for good, and a relay reads no handle in it after the page was taken down.
   */
  domain?: string
  /** There exactly when `audience` is `link-view` or `link-edit`. */
  link?: NodeLink
  issued_at: string // '2026-12-23T10:15:00Z'
  sig: SignatureHex // by the node's key
}

/** The purpose of the statement in which the node's key says what its link opens now. */
export const LINK_ANSWER_PURPOSE = 'link-answer'
/** The purpose a link's own key signs a join under, which shows that whoever joins has the link. */
export const LINK_JOIN_KEY_PURPOSE = 'link-join-key'
/** The purpose a link's own key signs a request to read the room's log under. */
export const LINK_READ_PURPOSE = 'link-read'
/** The purpose a device signs its person's join by a link under. */
export const LINK_JOIN_PURPOSE = 'link-join'

/** What a link opens: nothing, the live node, or its last release. */
export const LINK_OPENS = ['nothing', 'live', 'release'] as const

interface LinkAnswerCommon {
  v: 1
  purpose: 'link-answer'
  issuer: PublicKeyHex
  seq: number
  /** The turn of the audience this answers for. */
  turn: number
  /** The SHA-256 of that audience's canonical JSON, its signature with it. */
  audience: DigestHex
  issued_at: string
  sig: SignatureHex
}
/**
 * What the node's link opens, for whoever has it: the instance holds it at the link's address and the log holds it
 * too. It counts only for the audience it names, so it changes who can open nothing, and it names nobody who came by
 * the link, since anyone with the address reads it. `box` is a key of 32 bytes sealed for the link (60 bytes, as base64).
 */
export type LinkAnswer =
  | (LinkAnswerCommon & { opens: 'nothing' })
  /** `box` holds the content key of `epoch`, and `relay` is the address of the relay that carries the room. */
  | (LinkAnswerCommon & { opens: 'live'; link: NodeLink; relay: string; epoch: number; box: string })
  /** `box` holds the key of the node's release number `release`, whose sealed bytes have the SHA-256 `digest`. */
  | (LinkAnswerCommon & { opens: 'release'; link: NodeLink; release: number; digest: DigestHex; box: string })

/** The body of a join by a link: `person` comes into `room` by the opening `turn`. */
export interface LinkJoinBody {
  v: 1
  room: PublicKeyHex
  turn: number
  person: PublicKeyHex
  joined_at: string // '2026-12-23T10:15:00Z'
}
/**
 * A join by a link as it travels, with two signatures of one body. The link's key shows that the person has the link,
 * and their device that they want in: without the second, anyone with the link could bring someone else in.
 */
export interface LinkJoin {
  join: LinkJoinBody
  link_sig: SignatureHex // by the link's key, purpose 'link-join-key'
  sig: SignatureHex // by a device of join.person, purpose 'link-join'
  signer: SignerProof
}

/**
 * The body a member's device signs to leave `room` on its person's behalf.
 * `grant` is the number of the statement that makes the person a member as
 * they leave, which the leave gives up: a device can't take a number of the
 * node's key, so it names one. A grant with a higher number makes the person
 * a member again.
 */
export interface MemberLeaveBody {
  v: 1
  room: PublicKeyHex
  person: PublicKeyHex
  grant: number
  left_at: string // '2026-12-23T10:15:00Z'
}
/** A member's leave as it travels: it ends the membership as a removal does (D24). */
export interface MemberLeave {
  leave: MemberLeaveBody
  sig: SignatureHex // by a device of leave.person, purpose 'member-leave'
  signer: SignerProof
}

/**
 * The body a member's device signs to say its person took the node (docs/formats/shared-node.md,
 * Accepting). `grant` is the number of the grant that holds for them as they accept. The
 * room's log keeps it, so every computer of the owner's reads the same answer. It counts
 * until a removal or a leave of theirs with that number or a higher one: a change of role
 * asks for no new one. Declining and blocking write nothing.
 */
export interface MemberAcceptBody {
  v: 1
  room: PublicKeyHex
  person: PublicKeyHex
  grant: number
  accepted_at: string // '2026-12-23T10:15:00Z'
}
/** A member's accept as it travels. */
export interface MemberAccept {
  accept: MemberAcceptBody
  sig: SignatureHex // by a device of accept.person, purpose 'member-accept'
  signer: SignerProof
}

/**
 * The body of a wrap: the content key of `epoch`, sealed for one key (D25).
 * `box` is a sealed box, as base64: a one-time X25519 key, HKDF and
 * AES-256-GCM, opened by the X25519 key that `to`'s ed25519 key converts to.
 */
export interface KeyWrapBody {
  v: 1
  room: PublicKeyHex
  to: PublicKeyHex
  kind: 'person' | 'device'
  epoch: number
  box: string
}
/** A wrap as it travels, signed by the device that made it: the owner's, or any member's that holds the key (D26). */
export interface KeyWrap {
  wrap: KeyWrapBody
  sig: SignatureHex // purpose 'wrap'
  signer: SignerProof
}

/**
 * The body of a request to join by an invitation (D32). `proof` is an
 * HMAC-SHA256 made with the invitation's secret, as 64 lowercase hex
 * characters, so only someone who holds the link can make it. `card` is the
 * person's signed profile card, sealed under a key derived from that secret,
 * as base64, so the relay never reads a name (D30).
 */
export interface JoinRequestBody {
  v: 1
  room: PublicKeyHex
  invite: string
  person: PublicKeyHex
  proof: string
  card: string
  requested_at: string // '2026-12-23T10:15:00Z'
}
/** A request to join as it travels, signed by a device of the person asking. The relay keeps it as a knock. */
export interface JoinRequest {
  request: JoinRequestBody
  sig: SignatureHex // by a device of request.person, purpose 'join-request'
  signer: SignerProof
}

/**
 * Why an invitation can't take a request: it answered someone else's or was
 * cancelled (`used`), or its seven days passed before the request (`ended`).
 */
export type JoinAnswerReason = 'used' | 'ended'

/**
 * The owner's answer to a request its invitation can't take. The node's key
 * (`issuer`) signs it, so neither the relay nor anyone else can make one;
 * `subject` is the person who asked, and `invite` the invitation the request
 * named. `card` is the owner's signed profile card, sealed for the device
 * that asked (a sealed box, as base64, as a wrap's is), so the joiner learns
 * who to ask for a new link and the relay never reads a name (D30). It is
 * absent when the owner has no card. It travels apart from the control log:
 * the relay keeps it in place of the knock it answers, for the asker alone.
 */
export interface JoinAnswer extends Statement<'join-answer'> {
  invite: string
  answer: JoinAnswerReason
  card?: string
}

/** Why a join answer was refused: its shape, another room than the one asked about, or its signature. */
export type JoinAnswerRefusal = 'malformed' | 'wrong-room' | 'bad-signature'
/** The answer of a join answer's check: the person it answers, the invitation and why. */
export type JoinAnswerCheck = { ok: true; person: PublicKeyHex; invite: string; answer: JoinAnswerReason } | { ok: false; reason: JoinAnswerRefusal }

/**
 * The node's key, wrapped for its owner (D23). The node's key (`issuer`)
 * signs it, so only a computer that holds the key makes one. `subject` is the
 * key it is for: the owner's person key (`kind` `person`), which every
 * computer that holds that key opens and the recovery sheet brings back, or
 * the key of one of the owner's computers (`device`). `box` is a sealed box
 * of the node key's 32-byte seed, as base64, as a wrap's is, under a key
 * derived for owner wraps alone. It travels apart from the control log: the
 * relay keeps one for each `subject` and hands them to the owner's devices
 * alone, so no member receives one.
 */
export interface OwnerWrap extends Statement<'owner-wrap'> {
  kind: 'person' | 'device'
  box: string
}

/** Why an owner wrap was refused: its shape, another room than the one asked about, or its signature. */
export type OwnerWrapRefusal = 'malformed' | 'wrong-room' | 'bad-signature'
/** The answer of an owner wrap's check: the key it is for, and whether that is a person's or a device's. */
export type OwnerWrapCheck = { ok: true; to: PublicKeyHex; kind: 'person' | 'device' } | { ok: false; reason: OwnerWrapRefusal }

/** The documents a room's control log holds, which the relay numbers and every member checks. A request to join travels apart, as a knock. */
export type RoomControl = RoomOpen | MemberGrant | MemberRemoval | MemberLeave | MemberAccept | EpochDoc | NodeAudienceDoc | LinkAnswer | LinkJoin | KeyWrap

/** A member as a room's control documents leave them. */
export interface RosterMember {
  person: PublicKeyHex
  role: MemberRole
  /**
   * The number of the grant that stands, which a leave of theirs names; 0, the room's open, for the owner, and for
   * someone who came by the link the number of the audience they came by.
   */
  seq: number
  /** When the grant that stands was issued, or they joined by the link; the room's open for the owner. */
  since: string
  /**
   * Whether they took the node: an accept of theirs names a grant of theirs in the log, above every removal and
   * every leave of theirs. Always true for the owner, who needs none.
   */
  accepted: boolean
  /** They came by the link, and the owner hasn't named them. */
  by_link?: true
  /** The owner named them with `view`, and everyone with the link may edit now, so they may too. */
  raised?: true
}
/** Who can open a room's node beside its members, as the audience that holds says. */
export interface RosterAudience {
  turn: number
  seq: number
  /** What holds: `people` for an audience whose link a reset has ended, whatever it says. */
  audience: NodeAudience
  /** The SHA-256 of the audience's canonical JSON, which a link's answer names. */
  digest: DigestHex
  keeps: PublicKeyHex[]
  link?: NodeLink
  /** The highest link number in the log, 0 for none: a reset takes the next. */
  last_link: number
}
/** Who a room's members are, read from its control documents (D24): the owner first, then by the number of the grant that stands. */
export interface Roster {
  room: PublicKeyHex
  /** The shared node's block id. */
  node: string
  owner: PublicKeyHex
  /** The epoch the latest epoch document started, 0 for none. */
  epoch: number
  /** The highest number among the statements of the node's key that passed their check: the owner's next statement is numbered above it. */
  seq: number
  members: RosterMember[]
  /** The instance that serves the node's public page, where the owner's last word is that everyone can view it; absent where only its people can open it. */
  everyone?: { domain: string }
  /** Who can open the node beside its members, absent while the log says nothing of it. */
  audience?: RosterAudience
}

/** The purposes of a room's control documents: six the node's key signs, four a device signs. */
export type ControlPurpose =
  | 'room-open'
  | 'member-grant'
  | 'member-removal'
  | 'epoch'
  | 'node-audience'
  | 'link-answer'
  | 'member-leave'
  | 'member-accept'
  | 'link-join'
  | 'wrap'

/**
 * Why a control document was refused: its shape (`malformed`), another room
 * than the one asked about (`wrong-room`), its signature, its device's proof
 * (N1's reasons), or a leave, an accept or a join by a link signed for another person (`wrong-person`).
 */
export type ControlRefusal = 'malformed' | 'wrong-room' | 'bad-statement' | 'wrong-device' | 'bad-signature' | 'removed' | 'wrong-person'
/**
 * The answer of a control document's check. `person` and `device` name who
 * signed a leave, an accept, a join by a link or a wrap, and are null for what the node's key signs.
 */
export type ControlCheck =
  | { ok: true; purpose: ControlPurpose; person: PublicKeyHex | null; device: PublicKeyHex | null }
  | { ok: false; reason: ControlRefusal }

/**
 * Why a request to join was refused: its shape, another room or invitation
 * than the one it is checked against, its signature and its device's proof,
 * a request signed for another person, a proof the invitation's secret didn't
 * make, or a name card that doesn't open or isn't the person's.
 */
export type JoinRefusal =
  | 'malformed'
  | 'wrong-room'
  | 'wrong-invite'
  | 'bad-statement'
  | 'wrong-device'
  | 'bad-signature'
  | 'removed'
  | 'wrong-person'
  | 'bad-proof'
  | 'bad-card'
/** The answer of a request's check: the person asking, their device and their opened card. */
export type JoinCheck = { ok: true; person: PublicKeyHex; device: PublicKeyHex; card: SignedProfile } | { ok: false; reason: JoinRefusal }

/**
 * Why a record was refused (D29): the change check's own reasons, then a
 * record for another room, an author who isn't a member or can only view, an
 * epoch older or newer than the room's at the record's place, and sealed bytes
 * that don't open under the epoch's key.
 */
export type RecordRefusal = ChangeRefusal | 'wrong-room' | 'not-member' | 'not-editor' | 'stale-epoch' | 'unknown-epoch' | 'bad-seal'
/** What a record that passes says of itself. */
export interface RecordFacts {
  author: PublicKeyHex
  device: PublicKeyHex
  epoch: number
  kind: 'update' | 'checkpoint'
  /** The Loro peer, as a decimal string. */
  peer: string
}
/** The answer of a record's check, which needs no key: what the relay asks. */
export type RecordCheck = ({ ok: true } & RecordFacts) | { ok: false; reason: RecordRefusal }
/** The answer of a record's opening: every check of `RecordCheck`, then the bytes the seal held. */
export type OpenedRecord = ({ ok: true; bytes: Uint8Array } & RecordFacts) | { ok: false; reason: RecordRefusal }

/**
 * `.aleph/shared/<the node's block id>.json` (D9): what a load can't rebuild
 * and isn't secret. `node` is the node's key, the public half. `stay` is the
 * number of the grant that began this person's membership of the node, and 0
 * for a node they share (docs/plans/accepted-stay.md).
 */
export interface SharedNodeManifest {
  v: 1
  node: PublicKeyHex
  /** The relay's address, `wss://…`, or `ws://…` on this computer or the local network (D40). */
  relay: string
  opened_at: string // '2026-12-23T10:15:00Z'
  stay: number
}

/** An invitation by link (D32), which works once and for seven days (D33). `node` is the node's key. */
export interface InviteLink {
  relay: string
  node: PublicKeyHex
  /** The invitation's id, 32 lowercase hex characters. */
  invite: string
  /** The invitation's secret, 64 lowercase hex characters. It is sent as a key is sent. */
  secret: string
}

/** A member as a window shows them: beside a caret, and in the initials on the node's bullet. */
export interface SharedMember {
  person: PublicKeyHex
  /** The name on the member's card, as they wrote it. */
  name: string
  initials: string
  colour: TagColorName
  /** One of the member's devices has the node open now. */
  here: boolean
  /** The member is the person using this Aleph. */
  you: boolean
  role: MemberRole
}

/** Whether this computer's changes to a node have reached the relay, and how many wait when they haven't. */
export type SharedSendState = { state: 'sent' } | { state: 'waiting'; count: number }

/**
 * What changes a shared block takes: `text`, changes to its text and to the
 * rows in it, and none of what SN3 brings (D41, SN2 step 4; the name is
 * SN1's); `none`, no change at all (a member who can view).
 */
export type SharedLock = 'text' | 'none'

/**
 * What a gesture a shared block refuses says to someone who can edit it (D41,
 * SN2 step 4): a tag, a property, a note, a checkbox, a kind, an icon, a
 * cover, a second place or pasted lines. The main process's refusal, and the
 * toast the window shows for it.
 */
export const SHARED_NOT_YET = 'A shared node can’t take this change yet. You can write, and add, move or delete nodes in it.'
/** What any change says to a member who can only view. */
export const SHARED_VIEW_ONLY = 'You can view this node. Its owner can let you edit it.'
/**
 * What a delete of a shared node itself says where it can't go
 * (docs/plans/network.md, rule 20; backlog #2229). The owner's delete of the
 * node on its own stops sharing it, after a question in the window
 * (`NetworkAction`, `stop`), so the owner reads this for a selection that
 * holds the node among other rows. A member's delete would take their last
 * place of it away, which waits for a node no file holds
 * (docs/plans/network-1-people.md, section 5): they leave the node.
 */
export const SHARED_NODE_STAYS =
  'A shared node can’t be deleted here. Its owner deletes it on its own, which stops sharing it. Someone it’s shared with leaves it: Share… in its menu, then Leave….'
/**
 * What a change says in a node that is no longer shared with this person, in the moment while their Aleph makes it
 * their own copy (docs/plans/kept-copy.md): its owner took them out or stopped sharing it, or they left it.
 */
export const SHARED_ENDED = 'This node is no longer shared with you. Aleph is making your copy.'
/** Every refusal a shared node gives, in the words its toast shows. */
export const SHARED_REFUSALS: readonly string[] = [SHARED_NOT_YET, SHARED_VIEW_ONLY, SHARED_NODE_STAYS, SHARED_ENDED]

/**
 * A node that is no longer shared with this person, told once on each of their computers and held until they answer
 * it (docs/plans/kept-copy.md, decision 14).
 */
export interface SharedEnding {
  /** The node's block id. */
  node: string
  /**
   * The root of the copy they keep, an ordinary node of their own; null while this computer holds none, because they
   * keep none or because the copy their other computer made hasn't arrived.
   */
  copy: string | null
  /** The node's name as plain text, '' for an unnamed one. */
  title: string
  /** Who shared it, null where the index never learned. */
  owner: PublicKeyHex | null
  /** Their name as their card in the node gave it when the sharing ended; absent where it gave none. */
  ownerName?: string
}

/** What a window shows of one shared node. */
export interface SharedNodeView {
  /** The shared node's block id. */
  node: string
  role: MemberRole
  owner: boolean
  lock: SharedLock
  send: SharedSendState
  members: SharedMember[]
}

/**
 * Where a member's caret is in a shared node, as its presence holds it
 * (D18): the row, and two of Loro's cursors, encoded. `anchor` is where a
 * selection started and `head` where it ends; for a caret the two are one.
 */
export interface PresenceEntry {
  row: string
  anchor: Uint8Array
  head: Uint8Array
}

/** What a window is handed when it opens a shared node: the node's block id, and the document to start its copy from. */
export interface SharedNodeOpen {
  node: string
  snapshot: Uint8Array
}

/**
 * Why the sharing service refused a call. `off`: this run has no sharing.
 * `no-identity`: this computer has no identity ready (none, locked or
 * removed). `sheet-unconfirmed`: the recovery sheet isn't checked yet, and a
 * node's key is recovered through it (D23). `no-name`: the person has given
 * no name for others to see. `no-workspace`: no workspace is open.
 * `no-relay`: no relay's address is set, or it isn't one the app connects to
 * (D40). `unreachable`: the relay didn't welcome this computer in time, so
 * the node was left unshared. `aleph-older`, `relay-older`: the two share no
 * version of their messages, and this side has to be updated. `not-found`, `not-shareable`, `already-shared`,
 * `not-shared` and `not-owner` are about the node named. `bad-link`: the text
 * is no invitation link. `already-member`: this person is in that node
 * already, or asked to be.
 */
export type SharingFailure =
  | 'off'
  | 'no-identity'
  | 'sheet-unconfirmed'
  | 'no-name'
  | 'no-workspace'
  | 'no-relay'
  | 'unreachable'
  | RelayApart
  | 'not-found'
  | 'not-shareable'
  | 'already-shared'
  | 'not-shared'
  | 'not-owner'
  // The owner asked to leave their own node: an owner stops sharing it.
  | 'is-owner'
  | 'bad-link'
  | 'already-member'
  // A share of many nodes stopped before it ended, by its status line's Cancel or a quit: nothing changed.
  | 'cancelled'
  | 'failed'

/** The answer of a call of the sharing service: what it gives, or why it was refused. */
export type SharingResult<T = object> = ({ ok: true } & T) | { ok: false; reason: SharingFailure }

/** An invitation the owner made that nobody has used, as the Share window lists it. Its secret is in the link alone. */
export interface SharedInvitation {
  /** The invitation's id, 32 lowercase hex characters. */
  id: string
  made_at: string // '2026-12-23T10:15:00Z'
  /** Seven days after it was made (D33). */
  ends_at: string
}

/** A member of a shared node, as the main process tells the windows of them. */
export interface NodeMember {
  person: PublicKeyHex
  role: MemberRole
  name?: string
  handle?: string
  domain?: string
  /** The owner named them and hasn't heard that they accepted, which is all the owner is told of a no as well. On the owner's computers alone. */
  waiting?: true
  /** They came by the node's link, and the owner hasn't named them. `role` is then what the link gives. */
  byLink?: true
  /** The owner named them to view, and may edit while anyone with the link may. `role` is what they were named with. */
  raised?: true
}

/** Whom a node's private link lets in, as its owner chooses it: no one beside the people in the node, or anyone with the link. */
export type LinkSetting = Exclude<NodeAudience, 'everyone'>

/**
 * What keeps a private link from standing as the owner last said: the relay or their instance, which are told as soon as
 * they answer, a release too long for the instance (`too-long`), or a refusal the instance would repeat.
 */
export type LinkWait = 'relay' | 'instance' | 'too-long' | 'refused'

/** What whoever reads a node by its link doesn't have yet: the nodes new, changed and gone since its owner last released it. All zero where they have the latest. */
export interface LinkBehind {
  fresh: number
  changed: number
  gone: number
}

/** Whether the relay new nodes go through answers, and the side that is behind where the two share no version of their messages. */
export interface RelayReach {
  online: boolean
  apart: RelayApart | null
}

/** What the Share window shows of one shared node beside its members: the relay, whether it answers now, and the owner's open invitations. */
export interface SharedNodeDetails {
  /** The shared node's block id. */
  node: string
  /** The node's name as plain text, from its own document: '' for an unnamed one. */
  title: string
  relay: string
  /** This computer is connected to the relay now. */
  online: boolean
  /** The side that has to be updated before the relay and this Aleph understand each other, null while nothing says so. */
  apart: RelayApart | null
  /** The room is open on the relay, so a link works. False until the owner's Aleph first reaches it. */
  opened: boolean
  /** The owner's person key. */
  owner: PublicKeyHex
  /** What the person using this Aleph may do in it. */
  role: MemberRole
  /**
   * The room's members and their roles, the owner first. `name` is the one on
   * their card in the node's document, absent while the card holds none or
   * doesn't check. `handle` and `domain` are what their instance answered for
   * their key, absent while it answered nothing.
   */
  members: NodeMember[]
  /**
   * Everyone can view the node, as its owner signed it in the room's log (`NodeAudienceDoc`): `address` is the public
   * page's, null while the owner's handle on that instance isn't known here. Absent where only its people can open it.
   */
  everyone?: { address: string | null }
  /** What anyone with the node's private link may do, absent where the link lets nobody in. */
  link?: Exclude<LinkSetting, 'people'>
  /** What the link waits for to stand as the owner last said, open or closed. On the owner's computers alone. */
  linkWaits?: LinkWait
  /** Who was in the node since its link was made and isn't now, with what they are called: they may have kept the link. On the owner's computers alone. */
  linkLeft?: Array<Omit<NodeMember, 'role'>>
  /** What the link's readers don't have yet, where the link lets people view. On the owner's computers alone, and absent until one of them has read it. */
  linkBehind?: LinkBehind
  /** The person using this Aleph. */
  you: PublicKeyHex
  /**
   * This computer holds the node's key, with which the owner invites (D23).
   * False for a member who isn't the owner, and on an owner's other computer
   * until the key reaches it from one that holds it.
   */
  keyed: boolean
  /** Empty for a member who isn't the owner, and while this computer holds no key of the node. */
  invitations: SharedInvitation[]
  /**
   * This computer's changes to the node that wait for the relay to take them,
   * a window's update or another path's edits each counting as one: 0 until
   * the oldest has waited two seconds, whether the relay is out of reach or
   * slow (step 8's "not yet sent" mark).
   */
  unsent: number
}

/** A request to join that waits for the owner's Aleph to answer (D32), as the Join window lists it. */
export interface SharedJoin {
  /** The node's key: the room asked for. */
  room: PublicKeyHex
  relay: string
  requested_at: string // '2026-12-23T10:15:00Z'
  /**
   * `waiting` until the owner's Aleph answers. `used`: the owner's Aleph
   * answered that the invitation was used by someone else or cancelled.
   * `ended`: it answered that the invitation's seven days had passed, or
   * seven days passed with no answer (D33). `closed`: the relay lets this
   * person in by the private link they opened no more.
   */
  state: 'waiting' | 'used' | 'ended' | 'closed'
  /** They asked with the node's private link, which its relay answers by itself: no Aleph of the owner's has to be open. */
  byLink?: true
  /** The side that has to be updated before the request can reach its owner; absent while nothing says so. */
  apart?: RelayApart
  /**
   * The inviter's name, from the card the owner's answer carries (`JoinAnswer`).
   * Absent while the request waits: the link names nobody, so a leaked link
   * shows no name to whoever reads it. For a private link, what the owner is
   * called on the instance the link names.
   */
  inviter?: string
}

/** What the sharing service says of this person and this run, for the Share and Join windows. */
export interface SharingProfile {
  /** Sharing is on in this run, and this computer has an identity that can sign. */
  ready: boolean
  /** The name on the person's profile card, null before they gave one. */
  name: string | null
  /** The relay new nodes are shared through (D40), null with none set. */
  relay: string | null
}

/** Another window's or another member's change to a shared node's document, as a window is sent it. */
export interface SharedNodeUpdate {
  node: string
  update: Uint8Array
}

/** Another member's presence in a shared node (D18), as a window is sent it: who, from which device, and the bytes their window made. */
export interface SharedNodePresence {
  node: string
  person: PublicKeyHex
  device: PublicKeyHex
  bytes: Uint8Array
}
