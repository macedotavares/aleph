// The copy a page reads through a link that lets people edit (docs/formats/shared-node.md, The reading copy). A
// browser can't read the live document, so the Aleph of someone who can edit leaves the node as it stood, sealed for
// the room as a record is, and the relay hands it to whoever has the link.

import type { DeviceRemoval, PublicKeyHex, SignatureHex } from './identity.js'
import type { PublishedBlock, SignedChange, SignedProfile } from './published.js'
import type { RoomControl } from './shared-node.js'

/** A reading copy as it is sealed. Its blocks are the bodies a public release would sign, by its maker's key, and carry no signature. */
export interface LinkReading {
  v: 1
  made_at: string // '2027-01-02T14:05:00Z'
  /** The card of the person whose Aleph made it, since the log holds keys and no names. Absent for someone who gave no name. */
  card?: SignedProfile
  /** The node first, and then every block under it, each once. */
  blocks: PublishedBlock[]
}

/** A reading copy as it travels: its envelope, a change whose `kind` is `reading`, and its sealed bytes as base64. */
export interface SealedReading {
  envelope: SignedChange
  bytes: string
}

/** The path a page asks a relay at, after the relay's own. */
export const LINK_READ_PATH = '/reading'
/** How far from the relay's time a request to read may be signed, either way. */
export const LINK_READ_WITHIN_MS = 5 * 60 * 1000
/** The most bytes a request to read holds. */
export const LINK_READ_BYTES = 4096

/** The body a link's key signs to read a room's log and its reading copy. */
export interface LinkReadBody {
  v: 1
  room: PublicKeyHex
  /** The relay asked, so a request made for one is of no use on another. */
  relay: string
  asked_at: string // '2027-01-02T14:06:10Z'
}
/** The request as it travels. */
export interface LinkRead {
  read: LinkReadBody
  sig: SignatureHex // by the link's key, purpose 'link-read'
}

/**
 * What the relay answers: the room's control log in its order, without the wraps, which say nothing of who is in it, the
 * removals of devices it knows, and the reading copy, null where it holds none.
 */
export interface LinkReadAnswer {
  controls: RoomControl[]
  removals: DeviceRemoval[]
  reading: SealedReading | null
}
