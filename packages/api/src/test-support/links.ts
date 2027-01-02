// Ana's node with a private link, as the tests of the link routes write it: the audiences the node's
// key says, the answers for them, and the writes Ana's computers sign. Every name is invented.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import {
  canonicalJson,
  linkKeysOf,
  linkSecretOf,
  makeLinkAnswer,
  makeNodeAudience,
  makeRoomOpen,
  nodeLinkOf,
  sealForLink,
  signAs,
  signLinkKeep,
  type LinkOpensInput,
} from '@aleph/identity'
import { LINK_KEEP_PURPOSE, type LinkAnswer, type LinkKeep, type NodeAudienceDoc } from '@aleph/shared'
import { day, DOMAIN } from './instance.js'
import { ana, anaDesktop, bookshops, type Device, type Party } from './parties.js'

export const NODE_ID = '019b4f2a-7c00-7000-8000-000000000001'
export const linkPath = { person: ana.key, node: NODE_ID }
const RELAY = 'wss://relay.example/v1/relay'

const digestOf = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')

interface Saying {
  /** The turn of the audience the answer is for. */
  turn?: number
  seq?: number
  /** The number of the link, which a reset raises. */
  number?: number
  /** The node's own key, and who its room names as the owner. */
  room?: Party
  owner?: Party
  at?: number
}

/** The audience at `turn`, as the log holds it. */
const audienceAt = (room: Party, opens: NodeAudienceDoc['audience'], turn: number, number: number) => {
  const link = nodeLinkOf(room.seed, number)
  const said = opens === 'link-view' || opens === 'link-edit' ? { audience: opens, link } : { audience: 'people' as const }
  return makeNodeAudience(room.seed, { opens: said, turn, after: turn - 1, keeps: [], seq: turn, at: day(10) })
}

/** An answer at `turn`, the live node's under `contentKey`, a release's whose sealed bytes are `release`, or the one that closes the link. */
export function answerOf(
  what: { live: Uint8Array } | { release: Uint8Array; key: Uint8Array } | 'nothing',
  { turn = 1, seq = turn * 10, number = 1, room = bookshops, at = day(10) }: Saying = {},
): LinkAnswer {
  const keys = linkKeysOf(linkSecretOf(room.seed, number), room.key)
  const link = nodeLinkOf(room.seed, number)
  const audience = what === 'nothing' ? 'people' : 'live' in what ? 'link-edit' : 'link-view'
  const opens: LinkOpensInput =
    what === 'nothing'
      ? { opens: 'nothing' }
      : 'live' in what
        ? { opens: 'live', link, relay: RELAY, epoch: turn, box: sealForLink(keys.live, what.live) }
        : { opens: 'release', link, release: turn, digest: digestOf(what.release), box: sealForLink(keys.release, what.key) }
  const digest = digestOf(canonicalJson(audienceAt(room, audience, turn, number)))
  return makeLinkAnswer(room.seed, { to: { turn, digest }, opens, seq, at })
}

interface Keeping extends Pick<Saying, 'room' | 'owner'> {
  by?: Device
  domain?: string
  sealed?: Uint8Array
  /** Members that replace the signed body's own. */
  over?: object
}

/** The open of the room whose key is `room`, which names `owner` and Ana's node. */
const openOf = ({ room = bookshops, owner = ana, node = NODE_ID }: Pick<Saying, 'room' | 'owner'> & { node?: string } = {}) =>
  makeRoomOpen(room.seed, { owner: owner.key, node, at: day(9) })

/** Ana's write of `answer`, by their desktop unless said. With `over` it is signed as it stands, with no check, for one the instance has to refuse. */
export function keepOf(answer: LinkAnswer, { room, owner, by = anaDesktop, domain = DOMAIN, sealed, over }: Keeping = {}): LinkKeep {
  const open = openOf({ ...(room === undefined ? {} : { room }), ...(owner === undefined ? {} : { owner }) })
  const input = { domain, open, answer, ...(sealed === undefined ? {} : { sealed }) }
  if (over === undefined) return signLinkKeep(input, by.seed, by.proof)
  const made = signLinkKeep(input, anaDesktop.seed, anaDesktop.proof)
  const keep = { ...made.keep, ...over }
  return { ...made, keep, sig: signAs(LINK_KEEP_PURPOSE, keep, by.seed), signer: by.proof }
}

/** A key of 32 bytes. */
export const freshKey = (): Uint8Array => new Uint8Array(randomBytes(32))

/** `bytes` sealed under `key` with AES-256-GCM, as docs/formats/shared-node.md writes a seal: a nonce, the text and a tag. */
function sealWithKey(key: Uint8Array, bytes: Uint8Array): Uint8Array {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  return new Uint8Array(Buffer.concat([nonce, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]))
}

/** The rows a seal holds, opened with the browser's own steps; null where `key` doesn't open it. */
export function rowsIn(key: Uint8Array, sealed: Uint8Array): string[] | null {
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12))
  decipher.setAuthTag(sealed.subarray(-16))
  try {
    return JSON.parse(Buffer.concat([decipher.update(sealed.subarray(12, -16)), decipher.final()]).toString('utf8')) as string[]
  } catch {
    // why: a seal that another key made is what some tests ask about.
    return null
  }
}

/** Rows sealed under `key` as a release's bytes are. */
export const sealedRows = (key: Uint8Array, rows: number, what: string): Uint8Array =>
  sealWithKey(key, Buffer.from(JSON.stringify(Array.from({ length: rows }, (_, at) => `${what} ${at + 1}: book the ferry and pack the maps`)), 'utf8'))
