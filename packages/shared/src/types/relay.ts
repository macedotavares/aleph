import type { DeviceStatement, PublicKeyHex, SignatureHex, SignerProof } from './identity.js'
import type { RelayProtocols } from '../relay-protocol.js'
import type { ChangeRefusal, SignedChange } from './published.js'
import type { JoinAnswer, JoinRequest, KeyWrap, OwnerWrap, RoomControl, RoomOpen } from './shared-node.js'

// What a member's Aleph and a relay say to each other (docs/plans/shared-node.md,
// D35 to D40): JSON messages over one WebSocket, which carries every room the
// device follows. Bytes travel as base64. The relay stores numbered, sealed
// records and the room's control documents, passes presence on, and decides
// nothing about what is true: every member checks every record again (D29).
// The shape of each message is checked by `relay-format.ts`. No frame holds
// more than 256 KiB: a longer message goes as parts (`relay-parts.ts`).

/** The purpose a device signs its hello to a relay under. */
export const RELAY_HELLO_PURPOSE = 'relay-hello'

/** What a relay holds each room and each owner to, as its operator sets them. Sizes are in bytes. */
export interface RelayLimits {
  /** The sealed bytes of one record (1 MiB unless set). */
  record: number
  /** The sealed bytes of one checkpoint (16 MiB). */
  checkpoint: number
  /** All one room holds: its checkpoint, the records after it, its control documents, its wraps, its owner wraps and its reading copy (64 MiB). */
  room: number
  /** The people its owner named in one room, the owner among them (64). */
  members: number
  /** The people who ever joined by a link in one opening of it, those who left since among them (500). */
  joined: number
  /** The requests to join one room that wait for an answer (16). */
  knocks: number
  /** One request to join (4 KiB). */
  knock: number
  /** The rooms one owner opens on the relay (100). */
  rooms: number
}

/**
 * The body a device signs to say hello: the relay's challenge, and the
 * address the device reached the relay at, so the signature opens no other
 * relay.
 */
export interface RelayHelloBody {
  v: 1
  /** The challenge, as the relay sent it. */
  challenge: string
  relay: string
}
/** A device's hello, with the proof that a person vouches for it. */
export interface RelayHello {
  hello: RelayHelloBody
  sig: SignatureHex // purpose 'relay-hello'
  signer: SignerProof
}

/** Why a device's hello to a relay was refused: its shape, another challenge or relay, or N1's reasons. */
export type HelloRefusal = 'malformed' | 'bad-hello' | 'bad-statement' | 'wrong-device' | 'bad-signature' | 'removed'
/** The answer of a hello's check: the person who vouches for the device, and the device. */
export type HelloCheck = { ok: true; person: PublicKeyHex; device: PublicKeyHex } | { ok: false; reason: HelloRefusal }

/** Why a relay refused: the change check's own reasons under their names, then the relay's. */
export type RelayErrorCode =
  | ChangeRefusal
  /** A message before the hello was accepted. */
  | 'no-hello'
  /** A hello whose challenge, address or signature fails. */
  | 'bad-hello'
  /** A hello in a version of the messages this relay doesn't speak. */
  | 'bad-protocol'
  | 'unknown-room'
  | 'room-exists'
  /** The device may not open a room here, or isn't a member's. */
  | 'not-allowed'
  /** A record from a member who can view. */
  | 'not-editor'
  /** A control document whose signature or grant fails. */
  | 'bad-document'
  /** A record sealed under an epoch older than the room's. */
  | 'stale-epoch'
  /** A record sealed under an epoch newer than the room's, which no epoch document has started. */
  | 'unknown-epoch'
  /** A checkpoint that covers a record the room hasn't stored, or another record than the one of that number, or doesn't cover the room's checkpoint. */
  | 'bad-covers'
  | 'record-too-large'
  | 'checkpoint-too-large'
  | 'knock-too-large'
  | 'room-full'
  | 'too-many-members'
  /** A join past the number one opening of a link takes. */
  | 'too-many-joined'
  /** A grant that names no stay, for someone who is in by the link, or a join of someone who is a member. */
  | 'already-member'
  /** An audience that doesn't follow the one that holds, or a join or a link's answer for another. */
  | 'stale-turn'
  /** An audience signed before its computer heard of everyone who joined. */
  | 'more-joined'
  | 'too-many-knocks'
  | 'too-many-rooms'
  /** A turn-away for a person with no request waiting in the room. */
  | 'no-knock'
  | 'internal'

/**
 * A part of a message longer than a frame, sent either way: part `n` of `of`,
 * from 0, in order and with no other message's part between. `data` is a
 * stretch of the message's text.
 */
export interface RelayPart {
  type: 'part'
  n: number
  of: number
  data: string
}

/**
 * A number of a room's log or of its records, with the mark the relay drew when it stored what the number names:
 * 16 random bytes as 32 lowercase hex characters. Equal marks at a number mean the same store gave it, so everything up
 * to it is the same on both sides, and another mark there means the relay was put back to an older copy. Null for the
 * number 0, which names nothing.
 */
export interface RelayPlace {
  n: number
  mark: string | null
}
/** The marks a device holds of the last control document and the last record it heard, null for one it holds none of. */
export interface RelayMarks {
  control: string | null
  record: string | null
}
/** The most control documents one `put-back` carries. */
export const PUT_BACK_MOST = 200

/**
 * What a member's Aleph sends. `id` is the sender's own number for a request,
 * which the relay's `ack` or `error` answers with.
 */
export type RelayClientMessage =
  /** `protocol` is the version of the messages this line goes on in, from the range the challenge named. */
  | { type: 'hello'; protocol: number; hello: RelayHello }
  /** Opens a room with its first document, which the node's key signed. */
  | { type: 'open'; id: number; room: PublicKeyHex; control: RoomOpen }
  /** Follows a room from the last control document and the last record this device holds, 0 for none, with their marks. */
  | { type: 'follow'; room: PublicKeyHex; control: number; record: number; marks: RelayMarks }
  /**
   * `joins`, with an audience, is how many joins of the room's log the computer that signed it had heard. `wraps` is there
   * exactly with an epoch: the wraps of its content key, stored in the same write, so that no epoch ever stands in a room
   * with a key nobody was given.
   */
  | { type: 'put-control'; id: number; room: PublicKeyHex; control: RoomControl; joins?: number; wraps?: KeyWrap[] }
  /**
   * Control documents this device heard that the relay lost, at most 200, whoever signed them: the signature says who
   * decided, so any member may bring one back. The relay takes each that counts and passes over the rest.
   */
  | { type: 'put-back'; id: number; room: PublicKeyHex; controls: RoomControl[] }
  /**
   * A record: an envelope (D20) and its sealed bytes. A checkpoint says the
   * number of the last record it `covers`, and the relay drops those (D28). `covers_mark` is that record's mark, null where
   * it covers none or the device holds no mark of it: one cut before the relay was put back to an older copy names another.
   * It goes to each device that hasn't heard it, whatever else that one heard: after the relay was put back to an older
   * copy, it may hold what no record of the room does.
   */
  | { type: 'put-record'; id: number; room: PublicKeyHex; envelope: SignedChange; bytes: string; covers?: number; covers_mark?: string | null }
  /** The copy a page reads through a link that lets people edit, which the relay keeps in place of the one before and passes on to nobody in the room. */
  | { type: 'put-reading'; id: number; room: PublicKeyHex; envelope: SignedChange; bytes: string }
  /** Presence, sealed under the room's content key for `epoch`, which the relay passes on and never keeps (D18). */
  | { type: 'presence'; room: PublicKeyHex; epoch: number; bytes: string }
  /** A request to join, which a device that isn't a member's may send once. */
  | { type: 'knock'; id: number; room: PublicKeyHex; request: JoinRequest }
  /** The owner's answer to a knock its invitation can't take, which the relay keeps in the knock's place for the person who asked. */
  | { type: 'turn-away'; id: number; room: PublicKeyHex; answer: JoinAnswer }
  /** The node's key wrapped for its owner's person key or one of the owner's computers (D23), which the relay keeps beside the control log, one for each key it is for. */
  | { type: 'put-owner-wrap'; id: number; room: PublicKeyHex; wrap: OwnerWrap }
  /** Asks whether the line is alive, after a while with nothing received. The relay answers `pong` at once. */
  | { type: 'ping' }
  | RelayPart

/** What a relay sends. Records and control documents carry the number the relay gave them in their room. */
export type RelayServerMessage =
  /** The first message of a connection: 32 random bytes as 64 lowercase hex characters, which the hello signs, and the versions of the messages the relay speaks. */
  | { type: 'challenge'; protocol: RelayProtocols; challenge: string }
  | { type: 'welcome'; person: PublicKeyHex; device: PublicKeyHex; limits: RelayLimits }
  /** A control document, with the number of the room's last record when it was stored (D27). */
  | { type: 'control'; room: PublicKeyHex; n: number; mark: string; records: number; control: RoomControl }
  /**
   * Sent once for each follow the relay allows, after the last control document that follow replays and before the
   * first record, and alone when the device held them all. Before it a device holds a part of the room's log, in the
   * order it was stored, so someone removed and named again has met the removal alone: a member judges their place
   * in the roster only after it. `control` and `record` are the last of each the room holds, so a device knows when it
   * has heard everything. It is the relay's word and carries no signature.
   */
  | { type: 'caught-up'; room: PublicKeyHex; control: RelayPlace; record: RelayPlace }
  /** The device is ahead of this relay, which was put back to an older copy: the room is sent from its start after this. */
  | { type: 'went-back'; room: PublicKeyHex }
  | { type: 'record'; room: PublicKeyHex; n: number; mark: string; envelope: SignedChange; bytes: string; covers?: number }
  /** `mark` is null for what takes no place in the log or the records: an owner wrap, a request to join, an answer to one and a `put-back`. */
  | { type: 'ack'; id: number; room: PublicKeyHex; n: number; mark: string | null }
  /** Presence from another device of the room, named by the relay from that device's hello. */
  | { type: 'presence'; room: PublicKeyHex; device: PublicKeyHex; epoch: number; bytes: string }
  /** A waiting request to join, sent to the owner's devices. */
  | { type: 'knock'; room: PublicKeyHex; n: number; request: JoinRequest }
  /** The owner's answer to this person's request, sent to their devices when it arrives and when they knock or follow again. */
  | { type: 'turned-away'; room: PublicKeyHex; answer: JoinAnswer }
  /** An owner wrap the room holds, sent to the owner's devices alone: when one follows the room, and when one is put. */
  | { type: 'owner-wrap'; room: PublicKeyHex; wrap: OwnerWrap }
  /** A room whose owner named this person a member, sent to their devices after the welcome and when they are named: how a share by handle reaches them on one relay. */
  | { type: 'granted'; room: PublicKeyHex; node: string; owner: PublicKeyHex }
  /** Members' devices that hold no wrap of `epoch`'s key, each by the statement its person signed (D26). */
  | { type: 'needs-wrap'; room: PublicKeyHex; epoch: number; devices: DeviceStatement[] }
  /** A refusal. `message` is one English sentence for a developer; an app shows its own words, chosen by `code`. */
  | { type: 'error'; code: RelayErrorCode; message: string; id?: number; room?: PublicKeyHex }
  | { type: 'pong' }
  | RelayPart
  /** The relay took part `n` of a message the device is sending, so the device hears the line while it sends. */
  | { type: 'part-ack'; n: number }
